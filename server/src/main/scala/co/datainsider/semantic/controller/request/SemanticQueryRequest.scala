package co.datainsider.semantic.controller.request

import co.datainsider.bi.domain.query.{Condition, TableField}
import co.datainsider.caas.user_profile.controller.http.filter.LoggedInRequest
import co.datainsider.semantic.compiler.TimeRange
import com.twitter.finagle.http.Request

import javax.inject.Inject

/** @param timeGrain one of Grains.All; groups the field by day, week, month, quarter or year */
case class DimensionRequest(field: TableField, timeGrain: Option[String])

case class SemanticQueryRequest(
    metricIds: Seq[Long],
    dimensions: Seq[DimensionRequest],
    filters: Seq[Condition],
    timeRange: Option[TimeRange],
    limit: Option[Int],
    @Inject request: Request = null
) extends LoggedInRequest
