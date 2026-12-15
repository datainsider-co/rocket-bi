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
}
