package co.datainsider.semantic.scan

import co.datainsider.common.client.exception.BadRequestError
import com.twitter.conversions.DurationOps._
import com.twitter.util.{Await, Future, Promise}
import java.util.concurrent.CountDownLatch
import org.scalatest.FunSuite

class SemanticSchemaRefreshListenerTest extends FunSuite {

  private val report = ScanReport(0, 0, 0, 0, 0, 0)

  private class FakeScan(result: => Future[ScanReport]) extends MetricScanService {
    var calls: Seq[(Long, String)] = Seq.empty
    override def scan(orgId: Long, user: String): Future[ScanReport] = {
      calls = calls :+ (orgId -> user)
      result
    }
  }

  test("scans the refreshed org as the system user") {
    val scan = new FakeScan(Future.value(report))
    Await.result(new SemanticSchemaRefreshListener(scan).onRefreshed(7L))
    assert(scan.calls == Seq(7L -> "system"))
  }

  test("a scan that is already running does not fail the listener") {
    val scan = new FakeScan(Future.exception(BadRequestError("A scan is already running")))
    Await.result(new SemanticSchemaRefreshListener(scan).onRefreshed(7L))
    assert(scan.calls.size == 1)
  }

  test("any other scan failure does not fail the listener") {
    val scan = new FakeScan(Future.exception(new RuntimeException("boom")))
    Await.result(new SemanticSchemaRefreshListener(scan).onRefreshed(7L))
  }

  test("a scan that throws synchronously does not fail the listener") {
    val scan = new FakeScan(throw new IllegalStateException("boom"))
    Await.result(new SemanticSchemaRefreshListener(scan).onRefreshed(7L))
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
      val done = new SemanticSchemaRefreshListener(scan).onRefreshed(7L)
      assert(!done.isDefined)
      assert(started.await(5, java.util.concurrent.TimeUnit.SECONDS))
    } finally release.countDown()
  }

  test("a scan that never completes does not complete or block onRefreshed") {
    val scan = new FakeScan(new Promise[ScanReport])
    val done = new SemanticSchemaRefreshListener(scan).onRefreshed(7L)
    assert(!done.isDefined)
  }
}
