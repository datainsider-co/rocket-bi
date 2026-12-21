package co.datainsider.semantic.service

import co.datainsider.bi.domain.chart.{ChartSetting, NumberChartSetting, SeriesChartSetting, TableChartSetting, TableColumn}
import co.datainsider.bi.domain.query._
import co.datainsider.bi.util.Serializer
import co.datainsider.semantic.compiler.TimeRange
import org.scalatest.FunSuite

class SavableSettingBuilderTest extends FunSuite {
  private val base = ("sales", "orders")
  private val regionField = TableField("sales", "customers", "region", "String")
  private val region = TableColumn("region", GroupBy(regionField))
  private val month = TableColumn("order_date_month", GroupBy(TableField("sales", "orders", "order_date", "Date"), Some(ToMonthNum())))
  private val revenue = SavableMetric(7, "revenue", Some("created_at"))
  private val orders = SavableMetric(8, "order_count", Some("created_at"))

  private def build(
      chartType: String,
      dimensions: Seq[TableColumn],
      metrics: Seq[SavableMetric],
      filters: Seq[Condition] = Seq.empty,
      range: Option[TimeRange] = None
  ): Either[String, ChartSetting] = SavableSettingBuilder.build(chartType, dimensions, metrics, base, filters, range)

  test("a table lists the dimensions then the metrics as metric references") {
    val setting = build("table", Seq(region), Seq(revenue, orders)).right.get.asInstanceOf[TableChartSetting]

    assert(setting.columns.map(_.function).toSeq == Seq(GroupBy(regionField), MetricFunction(7, "revenue"), MetricFunction(8, "order_count")))
    assert(setting.options("class_name") == "flatten_table_setting")
    assert(setting.filters.isEmpty)
  }

  test("a number chart takes one metric and no dimension") {
    val setting = build("number", Seq.empty, Seq(revenue)).right.get.asInstanceOf[NumberChartSetting]
    assert(setting.value.function == MetricFunction(7, "revenue"))
    assert(setting.options("class_name") == "number_chart_setting")

    assert(build("number", Seq(region), Seq(revenue)) == Left("a number chart needs one metric and no dimension"))
    assert(build("number", Seq.empty, Seq(revenue, orders)) == Left("a number chart needs one metric and no dimension"))
  }

  test("a line chart puts the dimension on the x axis and every metric on the y axis") {
    val setting = build("line", Seq(month), Seq(revenue, orders)).right.get.asInstanceOf[SeriesChartSetting]

    assert(setting.xAxis == month)
    assert(setting.yAxis.map(_.function).toSeq == Seq(MetricFunction(7, "revenue"), MetricFunction(8, "order_count")))
    assert(setting.legend.isEmpty)
    assert(setting.options("class_name") == "highcharts_series_chart_setting")
    assert(setting.options("options") == Map("chart" -> Map("type" -> "line")))
  }

  test("a column chart with two dimensions and one metric breaks it down by the second dimension") {
    val setting = build("column", Seq(month, region), Seq(revenue)).right.get.asInstanceOf[SeriesChartSetting]

    assert(setting.xAxis == month)
    assert(setting.legend.contains(region))
    assert(setting.options("options") == Map("chart" -> Map("type" -> "column")))
  }

  test("a series chart of any other shape cannot be saved") {
    val reason = "a line or column chart needs one dimension, or two dimensions and one metric"
    assert(build("column", Seq(month, region), Seq(revenue, orders)) == Left(reason))
    assert(build("line", Seq.empty, Seq(revenue)) == Left(reason))
  }

  test("the time range joins the filters in one AND on the metrics' time field") {
    val north = Equal(regionField, "north")
    val setting = build("table", Seq(region), Seq(revenue, orders), Seq(north), Some(TimeRange("2026-11-01", "2026-12-01")))
      .right.get.asInstanceOf[TableChartSetting]

    val createdAt = TableField("sales", "orders", "created_at", "String")
    assert(setting.filters.length == 1)
    val And(conditions) = setting.filters.head
    assert(conditions.toSeq == Seq(north, GreaterThanOrEqual(createdAt, "2026-11-01"), LessThan(createdAt, "2026-12-01")))
  }

  test("metrics with different time fields cannot share a saved time range") {
    val shipped = SavableMetric(9, "shipped", Some("shipped_on"))
    val noField = SavableMetric(10, "ratio", None)
    val reason = "metrics with different time fields cannot share one saved time range; save them as separate widgets"
    val range = Some(TimeRange("2026-11-01", "2026-12-01"))

    assert(build("table", Seq(region), Seq(revenue, shipped), range = range) == Left(reason))
    assert(build("table", Seq(region), Seq(noField), range = range) == Left(reason))
    assert(build("table", Seq(region), Seq(revenue, shipped)).isRight, "without a range the time fields do not matter")
  }

  test("a saved line setting keeps its metric references through JSON") {
    val setting = build("line", Seq(month), Seq(revenue), range = Some(TimeRange("2026-11-01", "2026-12-01"))).right.get

    val json = Serializer.toJson(setting)
    val read = Serializer.fromJson[ChartSetting](json).asInstanceOf[SeriesChartSetting]
    assert(read.yAxis.head.function == MetricFunction(7, "revenue"))
    assert(json.contains("\"class_name\":\"metric\""))
    assert(json.contains("\"type\":\"line\""))
  }
}
