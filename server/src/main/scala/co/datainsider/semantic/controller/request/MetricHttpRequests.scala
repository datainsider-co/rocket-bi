package co.datainsider.semantic.controller.request

import co.datainsider.caas.user_profile.controller.http.filter.LoggedInRequest
import co.datainsider.common.client.exception.BadRequestError
import co.datainsider.semantic.domain.{MetricSorts, MetricStatuses}
import com.twitter.finagle.http.Request
import com.twitter.finatra.http.annotations.{QueryParam, RouteParam}
import com.twitter.finatra.validation.constraints.{Max, Min}

import javax.inject.Inject

case class MetricIdRequest(@RouteParam id: Long, @Inject request: Request = null) extends LoggedInRequest

case class DeleteMetricRequest(
    @RouteParam id: Long,
    @QueryParam force: Boolean = false,
    @Inject request: Request = null
) extends LoggedInRequest

case class CertifyMetricsRequest(ids: Seq[Long], @Inject request: Request = null) extends LoggedInRequest

/**
  * @param status comma separated MetricStatuses; empty means every status
  * @param sort one of MetricSorts.All; empty means by name
  */
case class ListMetricsRequest(
    @QueryParam status: Option[String] = None,
    @QueryParam keyword: Option[String] = None,
    @QueryParam sort: Option[String] = None,
    @QueryParam @Min(0) from: Int = 0,
    @QueryParam @Min(1) @Max(1000) size: Int = 20,
    @Inject request: Request = null
) extends LoggedInRequest {

  def statuses: Set[String] = {
    val values = status.toSeq.flatMap(_.split(",")).map(_.trim).filter(_.nonEmpty).toSet
    values.find(!MetricStatuses.All.contains(_)).foreach(v => throw BadRequestError(s"unsupported status '$v'"))
    values
  }

  def sortBy: String = sort.filter(_.nonEmpty).map { v =>
    if (!MetricSorts.All.contains(v)) throw BadRequestError(s"unsupported sort '$v'")
    v
  }.getOrElse(MetricSorts.Name)
}
