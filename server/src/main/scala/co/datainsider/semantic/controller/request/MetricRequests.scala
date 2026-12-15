package co.datainsider.semantic.controller.request

import co.datainsider.caas.user_profile.controller.http.filter.LoggedInRequest
import co.datainsider.semantic.domain.{MetricDefinition, MetricTarget}
import com.twitter.finagle.http.Request
import com.twitter.finatra.http.annotations.RouteParam

import javax.inject.Inject

case class CreateMetricRequest(
    name: String,
    displayName: String,
    description: String = "",
    synonyms: Seq[String] = Seq.empty,
    format: Option[String] = None,
    direction: String = "neutral",
    definition: MetricDefinition,
    targets: Seq[MetricTarget] = Seq.empty,
    source: String = "manual",
    @Inject request: Request = null
) extends LoggedInRequest

/** Only the provided fields change. */
case class UpdateMetricRequest(
    displayName: Option[String] = None,
    description: Option[String] = None,
    synonyms: Option[Seq[String]] = None,
    format: Option[String] = None,
    direction: Option[String] = None,
    definition: Option[MetricDefinition] = None,
    targets: Option[Seq[MetricTarget]] = None,
    @RouteParam id: Long = 0,
    @Inject request: Request = null
) extends LoggedInRequest

case class ParseMeasureRequest(
    dbName: String,
    tblName: String,
    expression: String,
    @Inject request: Request = null
) extends LoggedInRequest
