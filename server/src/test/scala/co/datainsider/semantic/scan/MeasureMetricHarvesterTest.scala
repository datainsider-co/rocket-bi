package co.datainsider.semantic.scan

import co.datainsider.schema.domain.TableSchema
import co.datainsider.schema.domain.column.{Column, DateTimeColumn, DefaultExpression, DoubleColumn}
import co.datainsider.semantic.domain.{BinaryOp, ColumnRef, MetricSources, SimpleDefinition}
import org.scalatest.FunSuite

class MeasureMetricHarvesterTest extends FunSuite {
  private def measure(name: String, displayName: String, sql: String): Column =
    DoubleColumn(name, displayName, defaultExpression = Some(DefaultExpression("MATERIALIZED", sql)))

  private def orders(measures: Column*): TableSchema =
    TableSchema(
      "orders",
      "sales",
      1L,
      "Orders",
      Seq(DoubleColumn("amount", "Amount"), DoubleColumn("discount", "Discount"), DateTimeColumn("created_at", "Created")),
      expressionColumns = measures
    )

  private val table = orders(
    measure("revenue", "Revenue", "sum(amount - discount)"),
    measure("aov", "AOV", "sum(amount) / count(order_id)"),
    measure("p90", "P90", "quantile(0.9)(amount)")
  )

  test("simple measure becomes a candidate, ratio yields components and a ratio, unparsable is dropped") {
    val harvest = MeasureMetricHarvester.harvest(Seq(table))

    val revenue = harvest.simples.find(_.suggestedName == "revenue").get
    assert(revenue.displayName == "Revenue")
    assert(revenue.source == MetricSources.ScanMeasure)
    assert(revenue.definition == SimpleDefinition("sales", "orders", BinaryOp("-", ColumnRef("amount"), ColumnRef("discount")), "SUM", Seq.empty, Some("created_at")))
    assert(revenue.evidence.widgetCount == 0)
    assert(harvest.simples.size == 3)

    assert(harvest.ratios.map(_.suggestedName) == Seq("aov"))
    val aov = harvest.ratios.head
    assert(aov.displayName == "AOV")
    assert(harvest.simples.map(_.definition).contains(aov.numerator.definition))
    assert(harvest.simples.map(_.definition).contains(aov.denominator.definition))
    assert(aov.numerator.definition.aggregation == "SUM")
    assert(aov.denominator.definition.aggregation == "COUNT")
    assert(aov.numerator.suggestedName == MetricNames.suggest(aov.numerator.definition))
    assert(!harvest.simples.exists(_.suggestedName == "p90"))
    assert(!harvest.ratios.exists(_.suggestedName == "p90"))
  }

  test("evidence records db.tbl.column") {
    val harvest = MeasureMetricHarvester.harvest(Seq(table))
    assert(harvest.simples.find(_.suggestedName == "revenue").get.evidence.measure == Some("sales.orders.revenue"))
    assert(harvest.ratios.head.evidence.measure == Some("sales.orders.aov"))
  }

  test("names are normalized") {
    val t = orders(
      measure("Revenue 2024", "R", "sum(amount)"),
      measure("2024 rev", "R2", "sum(discount)"),
      measure("###", "R3", "max(amount)")
    )
    val names = MeasureMetricHarvester.harvest(Seq(t)).simples.map(_.suggestedName)
    assert(names.toSet == Set("revenue_2024", "m_2024_rev", "max_orders_amount"))
  }

  test("no time field when the table has several or no date columns") {
    val t = orders(measure("rev", "Rev", "sum(amount)")).copy(
      columns = Seq(DoubleColumn("amount", "Amount"), DateTimeColumn("a", "A"), DateTimeColumn("b", "B"))
    )
    assert(MeasureMetricHarvester.harvest(Seq(t)).simples.head.definition.timeField.isEmpty)
  }

  test("Vietnamese diacritics are stripped and non-ASCII names fall back") {
    val t = orders(
      measure("Doanh số", "a", "sum(amount)"),
      measure("Đơn hàng", "b", "count(amount)"),
      measure("日本", "c", "min(amount)"),
      measure("x" * 80, "d", "max(discount)"),
      measure("Tỷ lệ", "e", "sum(amount) / count(discount)"),
      measure("日本2", "f", "sum(discount) / count(amount)")
    )
    val h = MeasureMetricHarvester.harvest(Seq(t))
    val names = h.simples.map(_.suggestedName)
    assert(names.contains("doanh_so"))
    assert(names.contains("don_hang"))
    assert(names.contains("min_orders_amount"))
    assert(names.contains("x" * 63))
    assert(h.ratios.map(_.suggestedName).contains("ty_le"))
    assert(h.ratios.size == 2)
    assert(h.ratios.forall(_.suggestedName.matches("^[a-z][a-z0-9_]{0,62}$")))
  }

  test("a null defaultExpression is skipped without failing the harvest") {
    val broken = DoubleColumn("broken", "Broken", defaultExpression = null)
    val t = orders(broken, measure("rev", "Rev", "sum(amount)"))
    assert(MeasureMetricHarvester.harvest(Seq(t)).simples.map(_.suggestedName) == Seq("rev"))
  }

  test("the only date column is not the time field when the renderer cannot write its name") {
    val t = orders(measure("revenue", "Revenue", "sum(amount)"))
      .copy(columns = Seq(DoubleColumn("amount", "Amount"), DateTimeColumn("ngày tạo", "Ngày tạo")))
    val harvest = MeasureMetricHarvester.harvest(Seq(t))
    assert(harvest.simples.map(_.definition.timeField) == Seq(None))
  }
}
