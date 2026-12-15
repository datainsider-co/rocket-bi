package co.datainsider.semantic.scan

import co.datainsider.bi.domain.query.{Function, Query, TableField, TableView}
import co.datainsider.bi.domain.{FieldPair, Relationship, RelationshipInfo}
import co.datainsider.bi.engine.clickhouse.DataTable
import co.datainsider.bi.repository.FileStorage.FileType.FileType
import co.datainsider.bi.service.{QueryExecutor, RelationshipService}
import com.twitter.conversions.DurationOps._
import com.twitter.util.{Await, Future}
import org.scalatest.FunSuite

import java.util.concurrent.atomic.AtomicInteger

class CardinalityInferrerUnitTest extends FunSuite {

  private class FakeRelationships(var info: RelationshipInfo) extends RelationshipService {
    override def getGlobal(orgId: Long): Future[RelationshipInfo] = Future.value(info)
    override def createOrUpdateGlobal(orgId: Long, i: RelationshipInfo): Future[Boolean] = {
      info = i
      Future.True
    }
    override def deleteGlobal(orgId: Long): Future[Boolean] = ???
    override def get(orgId: Long, dashboardId: Long): Future[RelationshipInfo] = ???
    override def createOrUpdate(orgId: Long, dashboardId: Long, r: RelationshipInfo): Future[Boolean] = ???
    override def delete(orgId: Long, dashboardId: Long): Future[Boolean] = ???
    override def cleanup(orgId: Long): Future[Boolean] = ???
  }

  /** parseQuery echoes the query; execute counts calls and hangs for tables named in `hang`. */
  private class FakeExecutor(hang: Set[String] = Set.empty) extends QueryExecutor {
    val executed = new AtomicInteger(0)
    override def parseQuery(orgId: Long, query: Query, useAliasName: Boolean): Future[String] =
      Future.value(query.toString)
    override def execute(orgId: Long, sql: String, formatValues: Boolean): Future[DataTable] = {
      executed.incrementAndGet()
      if (hang.exists(t => sql.contains(s"""tblName = "$t"""") || sql.contains(s"""$t,"""))) Future.never
      else Future.value(DataTable(Array.empty, Array.empty, Array.empty))
    }
    override def executeQuery(o: Long, q: Query, c: Array[co.datainsider.bi.domain.chart.TableColumn], f: Boolean) = ???
    override def executeHistogramQuery(o: Long, f: Function, b: Query, n: Int) = ???
    override def exportToFile(o: Long, q: Query, f: FileType) = ???
  }

  private def rel(first: String, second: String): Relationship =
    Relationship(
      TableView("db", first),
      TableView("db", second),
      Seq(FieldPair(TableField("db", first, "k", "UInt32"), TableField("db", second, "k", "UInt32")))
    )

  private def info(rs: Relationship*) = RelationshipInfo(rs.flatMap(r => Seq(r.firstView, r.secondView)).distinct, rs)

  test("a shared key table is checked once per run") {
    val rels = new FakeRelationships(info(rel("orders", "customers"), rel("visits", "customers")))
    val executor = new FakeExecutor
    val n = Await.result(new CardinalityInfererImpl(rels, executor).infer(1L), 5.seconds)
    assert(n == 2)
    assert(executor.executed.get == 3)
  }

  test("a query that never completes is skipped after the timeout, others are filled") {
    val rels = new FakeRelationships(info(rel("slow", "customers"), rel("orders", "customers")))
    val executor = new FakeExecutor(hang = Set("slow"))
    val n = Await.result(new CardinalityInfererImpl(rels, executor, 100.millis).infer(1L), 5.seconds)
    assert(n == 1)
    assert(rels.info.relationships.map(_.cardinality) == Seq(None, Some("one_to_one")))
  }

  test("relationships changed while the run queries are kept as re-read; only still-empty ones are filled") {
    val ordersCustomers = rel("orders", "customers")
    val visitsCustomers = rel("visits", "customers")
    val rels = new FakeRelationships(info(ordersCustomers, visitsCustomers))
    val added = rel("refunds", "orders")
    val executor = new FakeExecutor {
      override def execute(orgId: Long, sql: String, formatValues: Boolean): Future[DataTable] = {
        if (executed.get == 0) {
          // an admin sets a cardinality and adds a relationship while the scan is running
          val current = rels.info
          rels.info = current.copy(
            views = current.views ++ Seq(added.firstView, added.secondView),
            relationships = current.relationships.map { r =>
              if (r == visitsCustomers) r.copy(cardinality = Some("many_to_many")) else r
            } :+ added
          )
        }
        super.execute(orgId, sql, formatValues)
      }
    }
    val n = Await.result(new CardinalityInfererImpl(rels, executor).infer(1L), 5.seconds)
    assert(n == 1)
    assert(
      rels.info.relationships.map(_.cardinality) == Seq(Some("one_to_one"), Some("many_to_many"), None)
    )
    assert(rels.info.relationships.last == added)
    assert(rels.info.views.contains(added.firstView))
  }

  test("nothing is written when every inferred relationship was set or removed meanwhile") {
    val ordersCustomers = rel("orders", "customers")
    var writes = 0
    val rels = new FakeRelationships(info(ordersCustomers)) {
      override def createOrUpdateGlobal(orgId: Long, i: RelationshipInfo): Future[Boolean] = {
        writes += 1
        super.createOrUpdateGlobal(orgId, i)
      }
    }
    val executor = new FakeExecutor {
      override def execute(orgId: Long, sql: String, formatValues: Boolean): Future[DataTable] = {
        rels.info = info()
        super.execute(orgId, sql, formatValues)
      }
    }
    assert(Await.result(new CardinalityInfererImpl(rels, executor).infer(1L), 5.seconds) == 0)
    assert(writes == 0)
  }

  test("a timed-out key is not retried by the next run within the TTL, and is retried after it") {
    val rels = new FakeRelationships(info(rel("slow", "customers"), rel("orders", "customers")))
    val executor = new FakeExecutor(hang = Set("slow"))
    var now = 1000000L
    val inferrer = new CardinalityInfererImpl(rels, executor, 100.millis, failureTtl = 24.hours, clock = () => now)
    assert(Await.result(inferrer.infer(1L), 5.seconds) == 1)
    assert(executor.executed.get == 3)

    now += 23.hours.inMillis
    assert(Await.result(inferrer.infer(1L), 5.seconds) == 0)
    assert(executor.executed.get == 3)

    now += 2.hours.inMillis
    assert(Await.result(inferrer.infer(1L), 5.seconds) == 0)
    assert(executor.executed.get == 4)
  }
}
