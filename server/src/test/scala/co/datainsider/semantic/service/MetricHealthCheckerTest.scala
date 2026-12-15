package co.datainsider.semantic.service

import co.datainsider.bi.domain.query.{Equal, TableField}
import co.datainsider.schema.domain.TableSchema
import co.datainsider.schema.domain.column.{DoubleColumn, StringColumn}
import co.datainsider.semantic.domain._
import com.twitter.util.{Await, Future}
import org.scalatest.FunSuite

class MetricHealthCheckerTest extends FunSuite {
  private val org = 1L

  private def orders(columns: String*) =
    TableSchema("orders", "sales", org, "Orders", columns.map(c => DoubleColumn(c, c)))

  private def simple(
      measure: String = "amount",
      filters: Seq[co.datainsider.bi.domain.query.Condition] = Seq.empty,
      timeField: Option[String] = None
  ) = SimpleDefinition("sales", "orders", ColumnRef(measure), "SUM", filters, timeField)

  private def fixture(tables: TableSchema*) = {
    val repo = new InMemoryMetricRepository
    (repo, new MetricHealthCheckerImpl(repo, new InMemorySchemaLookup(tables)))
  }

  private def check(c: MetricHealthChecker, d: MetricDefinition): Option[String] = Await.result(c.check(org, d))

  private def metric(repo: InMemoryMetricRepository, name: String, d: MetricDefinition, status: String, reason: Option[String] = None) =
    Await.result(
      repo.create(
        Metric(0, org, name, name, "", Seq.empty, None, "neutral", status, None, None, Some(d), Seq.empty, "manual",
          false, None, None, "u", 0L, None, reason)
      )
    )

  test("a simple metric over an existing table and columns is healthy") {
    val (_, c) = fixture(orders("amount", "status", "created_at"))
    val filter = Equal(TableField("sales", "orders", "status", "String"), "x")
    assert(check(c, simple(filters = Seq(filter), timeField = Some("created_at"))).isEmpty)
  }

  test("column names are compared case-insensitively") {
    val (_, c) = fixture(orders("Amount"))
    assert(check(c, simple()).isEmpty)
  }

  test("a missing table is reported with its full name") {
    val (_, c) = fixture()
    assert(check(c, simple()).contains("table sales.orders not found"))
  }

  test("a missing measure, filter or time column is reported by name") {
    val (_, c) = fixture(orders("amount"))
    assert(check(c, simple(measure = "discount")).exists(_.contains("discount")))
    val filter = Equal(TableField("sales", "orders", "status", "String"), "x")
    assert(check(c, simple(filters = Seq(filter))).exists(_.contains("status")))
    assert(check(c, simple(timeField = Some("created_at"))).exists(_.contains("created_at")))
    assert(check(c, simple(measure = "discount")).contains("column sales.orders.discount not found"))
  }

  test("a ratio is healthy when both components are") {
    val (repo, c) = fixture(orders("amount"))
    val a = metric(repo, "a", simple(), "draft")
    val b = metric(repo, "b", simple(), "draft")
    assert(check(c, RatioDefinition(a, b)).isEmpty)
  }

  test("a ratio with a broken denominator names the component and its reason") {
    val (repo, c) = fixture(orders("amount"))
    val a = metric(repo, "a", simple(), "draft")
    val b = metric(repo, "bad_den", simple(), "broken", Some("table sales.orders not found"))
    val reason = check(c, RatioDefinition(a, b)).get
    assert(reason.contains("component metric") && reason.contains("bad_den"))
    assert(reason.contains("table sales.orders not found"))
  }

  test("a ratio with a missing component is reported by id") {
    val (repo, c) = fixture(orders("amount"))
    val a = metric(repo, "a", simple(), "draft")
    assert(check(c, RatioDefinition(a, 77)).contains("component metric id 77 not found"))
  }

  test("a ratio whose component definition is unhealthy is unhealthy") {
    val (repo, c) = fixture(orders("amount"))
    val a = metric(repo, "a", simple(), "draft")
    val b = metric(repo, "b", simple(measure = "gone"), "draft")
    val reason = check(c, RatioDefinition(a, b)).get
    assert(reason.contains("component metric 'b'") && reason.contains("gone"))
  }
}
