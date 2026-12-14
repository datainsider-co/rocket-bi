package co.datainsider.semantic.controller.request

import co.datainsider.caas.user_profile.controller.http.filter.LoggedInRequest
import co.datainsider.common.client.exception.BadRequestError
import co.datainsider.semantic.domain.MetricStatuses
import com.twitter.finagle.http.Request
import com.twitter.finatra.http.annotations.{QueryParam, RouteParam}

import javax.inject.Inject

case class MetricIdRequest(@RouteParam id: Long, @Inject request: Request = null) extends LoggedInRequest

case class DeleteMetricRequest(
    @RouteParam id: Long,
    @QueryParam force: Boolean = false,
    @Inject request: Request = null
) extends LoggedInRequest

case class CertifyMetricsRequest(ids: Seq[Long], @Inject request: Request = null) extends LoggedInRequest

/** @param status comma separated MetricStatuses; empty means every status */
case class ListMetricsRequest(
    @QueryParam status: Option[String] = None,
    @QueryParam keyword: Option[String] = None,
    @QueryParam from: Int = 0,
    @QueryParam size: Int = 20,
    @Inject request: Request = null
) extends LoggedInRequest {

  def statuses: Set[String] = {
    val values = status.toSeq.flatMap(_.split(",")).map(_.trim).filter(_.nonEmpty).toSet
    values.find(!MetricStatuses.All.contains(_)).foreach(v => throw BadRequestError(s"unsupported status '$v'"))
    values
  }
}
