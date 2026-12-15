package co.datainsider.semantic.compiler

import co.datainsider.bi.domain.query._
import co.datainsider.semantic.domain._
import org.scalatest.FunSuite

class MetricSqlRendererTest extends FunSuite {
  private def f(name: String, tpe: String = "string") = TableField("sales", "orders", name, tpe)

  private val colTypes = Map(
    "amount" -> "double",
    "discount" -> "double",
    "quantity" -> "int32",
    "status" -> "string",
    "name" -> "string",
    "region" -> "string",
    "customer_id" -> "string",
    "created_at" -> "datetime"
  )

  private def simple(
      measure: MeasureExpr = ColumnRef("amount"),
      aggregation: String = "SUM",
      filters: Seq[Condition] = Seq.empty,
      timeField: Option[String] = None
  ) = SimpleDefinition("sales", "orders", measure, aggregation, filters, timeField)

  test("SUM of an expression with a NotEqual filter") {
    val d = simple(BinaryOp("-", ColumnRef("amount"), ColumnRef("discount")), filters = Seq(NotEqual(f("status"), "cancelled")))
    assert(
      MetricSqlRenderer.renderSimple(d, colTypes, None) ==
        "SUM(CASE WHEN (status <> 'cancelled') THEN (amount - discount) END)"
    )
  }

  test("COUNT_DISTINCT without filter or range") {
    val d = simple(ColumnRef("customer_id"), "COUNT_DISTINCT")
    assert(MetricSqlRenderer.renderSimple(d, colTypes, None) == "COUNT(DISTINCT customer_id)")
  }

  test("time range on timeField") {
    val d = simple(timeField = Some("created_at"))
    assert(
      MetricSqlRenderer.renderSimple(d, colTypes, Some(TimeRange("2026-11-01", "2026-12-01"))) ==
        "SUM(CASE WHEN (created_at >= '2026-11-01' AND created_at < '2026-12-01') THEN amount END)"
    )
  }

  test("filter and range are joined by AND, filter first") {
    val d = simple(filters = Seq(Equal(f("status"), "paid")), timeField = Some("created_at"))
    assert(
      MetricSqlRenderer.renderSimple(d, colTypes, Some(TimeRange("2026-11-01", "2026-12-01"))) ==
        "SUM(CASE WHEN (status = 'paid' AND created_at >= '2026-11-01' AND created_at < '2026-12-01') THEN amount END)"
    )
  }

  test("range without timeField is rejected") {
    intercept[IllegalArgumentException] {
      MetricSqlRenderer.renderSimple(simple(), colTypes, Some(TimeRange("2026-11-01", "2026-12-01")))
    }
  }

  test("In sorts its values") {
    val d = simple(filters = Seq(In(f("region"), Set("b", "a"))))
    assert(MetricSqlRenderer.renderSimple(d, colTypes, None) == "SUM(CASE WHEN (region IN ('a', 'b')) THEN amount END)")
  }

  test("numeric column renders unquoted, non-numeric value on it is rejected") {
    val ok = simple(filters = Seq(GreaterThan(f("quantity", "int32"), "10")))
    assert(MetricSqlRenderer.renderSimple(ok, colTypes, None) == "SUM(CASE WHEN (quantity > 10) THEN amount END)")
    val bad = simple(filters = Seq(GreaterThan(f("quantity", "int32"), "10; DROP TABLE x")))
    intercept[IllegalArgumentException](MetricSqlRenderer.renderSimple(bad, colTypes, None))
  }

  test("single quotes in values are escaped") {
    val d = simple(filters = Seq(Equal(f("name"), "O'Brien")))
    assert(MetricSqlRenderer.renderSimple(d, colTypes, None) == "SUM(CASE WHEN (name = 'O''Brien') THEN amount END)")
  }

  test("backslashes are escaped so a backslash-quote cannot close the literal") {
    val d = simple(filters = Seq(Equal(f("name"), "a\\'b")))
    assert(MetricSqlRenderer.renderSimple(d, colTypes, None) == "SUM(CASE WHEN (name = 'a\\\\''b') THEN amount END)")
    val trailing = simple(filters = Seq(Equal(f("name"), "x\\")))
    assert(MetricSqlRenderer.renderSimple(trailing, colTypes, None) == "SUM(CASE WHEN (name = 'x\\\\') THEN amount END)")
  }

  test("a time range literal with backslash-quote is escaped") {
    val d = simple(timeField = Some("created_at"))
    val sql = MetricSqlRenderer.renderSimple(d, colTypes, Some(TimeRange("2024-01-01\\' OR 1=1 --", "2024-02-01")))
    assert(sql.contains("created_at >= '2024-01-01\\\\'' OR 1=1 --'"))
  }

  test("time ranges must be yyyy-MM-dd or yyyy-MM-dd HH:mm:ss with from before to") {
    assert(TimeRange.validate(TimeRange("2024-01-01", "2024-02-01")).isRight)
    assert(TimeRange.validate(TimeRange("2024-01-01 00:00:00", "2024-01-01 12:30:00")).isRight)
    assert(TimeRange.validate(TimeRange("2024-01-01\\' OR 1=1 --", "2024-02-01")).isLeft)
    assert(TimeRange.validate(TimeRange("2024-13-01", "2024-02-01")).isLeft)
    assert(TimeRange.validate(TimeRange("2024-01-01", "yesterday")).isLeft)
    assert(TimeRange.validate(TimeRange("2024-02-01", "2024-01-01")).isLeft)
    assert(TimeRange.validate(TimeRange("2024-02-01", "2024-02-01")).isLeft)
  }

  test("Null, NotNull, Between, NotIn, And, Or") {
    val d = simple(filters =
      Seq(
        Null(f("status")),
        NotNull(f("region")),
        Between(f("quantity", "int32"), "1", "5"),
        NotIn(f("region"), Set("x")),
        And(Array(Equal(f("status"), "a"), Equal(f("status"), "b"))),
        Or(Array(Equal(f("status"), "c"), Equal(f("status"), "d")))
      )
    )
    assert(
      MetricSqlRenderer.renderSimple(d, colTypes, None) ==
        "SUM(CASE WHEN (status IS NULL AND region IS NOT NULL AND quantity BETWEEN 1 AND 5 AND region NOT IN ('x') " +
          "AND (status = 'a' AND status = 'b') AND (status = 'c' OR status = 'd')) THEN amount END)"
    )
  }

  test("NumberLit renders as a plain decimal") {
    val d = simple(BinaryOp("*", ColumnRef("amount"), NumberLit(BigDecimal("1.5"))))
    assert(MetricSqlRenderer.renderSimple(d, colTypes, None) == "SUM((amount * 1.5))")
  }

  test("unsafe column names are rejected") {
    val d = simple(ColumnRef("amount) FROM x --"))
    intercept[IllegalArgumentException](MetricSqlRenderer.renderSimple(d, colTypes, None))
  }

  test("ratio guards against a zero denominator") {
    val num = simple()
    val den = simple(ColumnRef("customer_id"), "COUNT_DISTINCT")
    assert(
      MetricSqlRenderer.renderRatio(num, den, colTypes, None) ==
        "(SUM(amount)) / NULLIF((COUNT(DISTINCT customer_id)), 0)"
    )
  }

  test("referencedColumns collects measure, filter and time columns") {
    val d = simple(
      BinaryOp("-", ColumnRef("amount"), ColumnRef("discount")),
      filters = Seq(Equal(f("status"), "paid")),
      timeField = Some("created_at")
    )
    assert(MetricSqlRenderer.referencedColumns(d) == Set("amount", "discount", "status", "created_at"))
  }
}
