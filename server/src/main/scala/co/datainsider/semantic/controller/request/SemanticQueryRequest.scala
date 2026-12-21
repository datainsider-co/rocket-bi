package co.datainsider.semantic.controller.request

import co.datainsider.bi.domain.query.{Condition, TableField}
import co.datainsider.caas.user_profile.controller.http.filter.LoggedInRequest
import co.datainsider.semantic.compiler.TimeRange
import co.datainsider.semantic.domain.MetricDefinition
import com.twitter.finagle.http.Request

import javax.inject.Inject

/** @param timeGrain one of Grains.All; groups the field by day, week, month, quarter or year */
case class DimensionRequest(field: TableField, timeGrain: Option[String])

/** @param chartType one of ChartTypes.All; the chart the savable setting is built for, table when absent */
case class SemanticQueryRequest(
    metricIds: Seq[Long],
    dimensions: Seq[DimensionRequest],
    filters: Seq[Condition],
    timeRange: Option[TimeRange],
    limit: Option[Int],
    chartType: Option[String] = None,
    @Inject request: Request = null
) extends LoggedInRequest

/** Runs a definition that is not saved yet; a ratio definition references existing metrics. */
case class SemanticPreviewRequest(
    definition: MetricDefinition,
    dimensions: Seq[DimensionRequest] = Nil,
    timeRange: Option[TimeRange] = None,
    limit: Option[Int] = None,
    @Inject request: Request = null
) extends LoggedInRequest
