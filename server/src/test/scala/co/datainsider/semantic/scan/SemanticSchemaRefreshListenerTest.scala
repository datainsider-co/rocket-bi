package co.datainsider.semantic.scan

import co.datainsider.common.client.exception.BadRequestError
import com.twitter.conversions.DurationOps._
import com.twitter.util.{Await, Future, Promise}
import java.util.concurrent.CountDownLatch
import co.datainsider.schema.domain.TableSchema
import co.datainsider.schema.domain.column.{DefaultExpression, DoubleColumn}
import co.datainsider.semantic.service.InMemorySchemaLookup
import org.scalatest.FunSuite

class SemanticSchemaRefreshListenerTest extends FunSuite {

  private val report = ScanReport(0, 0, 0, 0, 0, 0)
  private val orders = TableSchema("orders", "sales", 7L, "Orders", Seq(DoubleColumn("amount", "Amount")))

  private class FakeScan(result: => Future[ScanReport]) extends MetricScanService {
    var calls: Seq[(Long, String)] = Seq.empty
    override def scan(orgId: Long, user: String): Future[ScanReport] = {
      calls = calls :+ (orgId -> user)
      result
    }
  }

  test("scans the refreshed org as the system user") {
    val scan = new FakeScan(Future.value(report))
    Await.result(new SemanticSchemaRefreshListener(scan, new InMemorySchemaLookup(Seq(orders))).onRefreshed(7L))
    assert(scan.calls == Seq(7L -> "system"))
  }

  test("a scan that is already running does not fail the listener") {
    val scan = new FakeScan(Future.exception(BadRequestError("A scan is already running")))
    Await.result(new SemanticSchemaRefreshListener(scan, new InMemorySchemaLookup(Seq(orders))).onRefreshed(7L))
    assert(scan.calls.size == 1)
  }

  test("any other scan failure does not fail the listener") {
    val scan = new FakeScan(Future.exception(new RuntimeException("boom")))
    Await.result(new SemanticSchemaRefreshListener(scan, new InMemorySchemaLookup(Seq(orders))).onRefreshed(7L))
  }

  test("a scan that throws synchronously does not fail the listener") {
    val scan = new FakeScan(throw new IllegalStateException("boom"))
    Await.result(new SemanticSchemaRefreshListener(scan, new InMemorySchemaLookup(Seq(orders))).onRefreshed(7L))
  }

  test("a scan that blocks its calling thread does not block onRefreshed") {
    val started = new CountDownLatch(1)
    val release = new CountDownLatch(1)
    val scan = new FakeScan({
      started.countDown()
      release.await()
      Future.value(report)
    })
    try {
      val done = new SemanticSchemaRefreshListener(scan, new InMemorySchemaLookup(Seq(orders))).onRefreshed(7L)
      assert(!done.isDefined)
      assert(started.await(5, java.util.concurrent.TimeUnit.SECONDS))
    } finally release.countDown()
  }

  test("a scan that never completes does not complete or block onRefreshed") {
    val scan = new FakeScan(new Promise[ScanReport])
    val done = new SemanticSchemaRefreshListener(scan, new InMemorySchemaLookup(Seq(orders))).onRefreshed(7L)
    assert(!done.isDefined)
  }

  test("a refresh that leaves the schema unchanged does not scan again; a changed schema scans") {
    val scan = new FakeScan(Future.value(report))
    val schema = new InMemorySchemaLookup(Seq(orders))
    val listener = new SemanticSchemaRefreshListener(scan, schema)
    Await.result(listener.onRefreshed(7L))
    Await.result(listener.onRefreshed(7L))
    assert(scan.calls.size == 1)

    schema.tables = Seq(orders.copy(columns = orders.columns :+ DoubleColumn("discount", "Discount")))
    Await.result(listener.onRefreshed(7L))
    assert(scan.calls.size == 2)

    // a changed measure expression is a schema change too
    val measure = DoubleColumn("net", "Net", defaultExpression = Some(DefaultExpression("MATERIALIZED", "sum(amount)")))
    schema.tables = Seq(schema.tables.head.copy(expressionColumns = Seq(measure)))
    Await.result(listener.onRefreshed(7L))
    schema.tables = Seq(schema.tables.head.copy(
      expressionColumns = Seq(measure.copy(defaultExpression = Some(DefaultExpression("MATERIALIZED", "avg(amount)"))))
    ))
    Await.result(listener.onRefreshed(7L))
    assert(scan.calls.size == 4)
    Await.result(listener.onRefreshed(7L))
    assert(scan.calls.size == 4)
  }

  test("fingerprints are kept per organization, and a new listener (a restart) scans") {
    val scan = new FakeScan(Future.value(report))
    val other = orders.copy(organizationId = 8L)
    val schema = new InMemorySchemaLookup(Seq(orders, other))
    val listener = new SemanticSchemaRefreshListener(scan, schema)
    Await.result(listener.onRefreshed(7L))
    Await.result(listener.onRefreshed(8L))
    Await.result(listener.onRefreshed(7L))
    assert(scan.calls == Seq(7L -> "system", 8L -> "system"))

    Await.result(new SemanticSchemaRefreshListener(scan, schema).onRefreshed(7L))
    assert(scan.calls.size == 3)
  }

  test("a failed scan does not record the fingerprint, so the next refresh scans again") {
    var fail = true
    val scan = new FakeScan(if (fail) Future.exception(new RuntimeException("boom")) else Future.value(report))
    val listener = new SemanticSchemaRefreshListener(scan, new InMemorySchemaLookup(Seq(orders)))
    Await.result(listener.onRefreshed(7L))
    fail = false
    Await.result(listener.onRefreshed(7L))
    Await.result(listener.onRefreshed(7L))
    assert(scan.calls.size == 2)
  }
}
