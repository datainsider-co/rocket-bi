package co.datainsider.semantic.service

import co.datainsider.bi.domain.chart._
import co.datainsider.bi.domain.query._
import co.datainsider.semantic.compiler.TimeRange
import co.datainsider.semantic.domain.ChartTypes

/** @param timeField the one time field the metric is computed from; None when it has none or more than one */
case class SavableMetric(id: Long, name: String, timeField: Option[String])

/** Builds the setting a semantic query is saved as: it references metrics, never their expanded SQL. */
object SavableSettingBuilder {
  val NumberShape = "a number chart needs one metric and no dimension"
  val SeriesShape = "a line or column chart needs one dimension, or two dimensions and one metric"
  val DifferentTimeFields =
    "metrics with different time fields cannot share one saved time range; save them as separate widgets"

  /**
    * @param base   (db, table) the metrics are computed from; the time range filters its time field
    * @param filters every one must hold
    * @param range  saved as a filter of the widget on the metrics' time field
    * @return the setting, or why the query cannot be saved as `chartType`
    */
  def build(
      chartType: String,
      dimensions: Seq[TableColumn],
      metrics: Seq[SavableMetric],
      base: (String, String),
      filters: Seq[Condition],
      range: Option[TimeRange]
  ): Either[String, ChartSetting] = {
    for {
      rangeFilters <- rangeConditions(metrics, base, range)
      conditions = and(filters ++ rangeFilters)
      values = metrics.map(m => TableColumn(m.name, MetricFunction(m.id, m.name)))
      setting <- shape(chartType, dimensions, values, conditions)
    } yield setting
  }

  private def shape(
      chartType: String,
      dimensions: Seq[TableColumn],
      values: Seq[TableColumn],
      filters: Array[Condition]
  ): Either[String, ChartSetting] = chartType match {
    case ChartTypes.Table =>
      Right(TableChartSetting(columns = (dimensions ++ values).toArray, filters = filters, options = viz("flatten_table_setting")))
    case ChartTypes.Number =>
      if (dimensions.isEmpty && values.size == 1)
        Right(NumberChartSetting(value = values.head, filters = filters, options = viz("number_chart_setting")))
      else Left(NumberShape)
    case ChartTypes.Line | ChartTypes.Column =>
      val options = viz("highcharts_series_chart_setting", Map("chart" -> Map("type" -> chartType)))
      (dimensions, values) match {
        case (Seq(x), ys) if ys.nonEmpty =>
          Right(SeriesChartSetting(xAxis = x, yAxis = ys.toArray, filters = filters, options = options))
        case (Seq(x, legend), Seq(y)) =>
          Right(SeriesChartSetting(xAxis = x, yAxis = Array(y), legend = Some(legend), filters = filters, options = options))
        case _ => Left(SeriesShape)
      }
  }

  /**
    * `options.class_name` is the visualization web-v2 draws the setting with; `options.options` holds its display
    * options (Highcharts-like, snake_case), which web-v2 completes with its defaults.
    */
  private def viz(className: String, display: Map[String, Any] = Map.empty): Map[String, Any] =
    Map("class_name" -> className, "options" -> display)

  private def rangeConditions(
      metrics: Seq[SavableMetric],
      base: (String, String),
      range: Option[TimeRange]
  ): Either[String, Seq[Condition]] = range match {
    case None => Right(Seq.empty)
    case Some(r) =>
      metrics.map(_.timeField).distinct match {
        case Seq(Some(timeField)) =>
          val field = TableField(base._1, base._2, timeField, "String")
          Right(Seq(GreaterThanOrEqual(field, r.from), LessThan(field, r.to)))
        case _ => Left(DifferentTimeFields)
      }
  }

  /** Settings OR their filters; every condition must hold. */
  private def and(conditions: Seq[Condition]): Array[Condition] =
    if (conditions.isEmpty) Array.empty else Array(And(conditions.toArray))
}
