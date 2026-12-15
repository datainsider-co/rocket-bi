package co.datainsider.semantic.service

import co.datainsider.bi.domain.Dashboard
import co.datainsider.bi.repository.DashboardRepository
import co.datainsider.bi.util.Serializer
import com.fasterxml.jackson.databind.JsonNode
import com.twitter.util.Future

import scala.collection.JavaConverters._

case class MetricUsage(dashboardId: Long, dashboardName: String, widgetId: Long, widgetName: String)

trait MetricUsageFinder {

  /** Widgets (across the org's dashboards) whose setting references the metric. */
  def find(orgId: Long, metricId: Long): Future[Seq[MetricUsage]]
}

class MetricUsageFinderImpl(dashboardRepository: DashboardRepository, pageSize: Int = 100) extends MetricUsageFinder {

  override def find(orgId: Long, metricId: Long): Future[Seq[MetricUsage]] = {
    listPage(orgId, from = 0, usages = Seq.empty, metricId)
  }

  private def listPage(orgId: Long, from: Int, usages: Seq[MetricUsage], metricId: Long): Future[Seq[MetricUsage]] = {
    dashboardRepository.list(orgId, from, pageSize).flatMap { dashboards =>
      val found = usages ++ dashboards.flatMap(findInDashboard(_, metricId))
      if (dashboards.size < pageSize) Future.value(found)
      else listPage(orgId, from + pageSize, found, metricId)
    }
  }

  private def findInDashboard(dashboard: Dashboard, metricId: Long): Seq[MetricUsage] = {
    dashboard.widgets.getOrElse(Array.empty[co.datainsider.bi.domain.chart.Widget]).toSeq.filter { widget =>
      referencesMetric(Serializer.mapper.underlying.valueToTree[JsonNode](widget), metricId)
    }.map(widget => MetricUsage(dashboard.id, dashboard.name, widget.id, widget.name))
  }

  private def referencesMetric(node: JsonNode, metricId: Long): Boolean = {
    if (node.isObject) {
      val id = node.path("metric_id")
      val isMatch = node.path("class_name").asText() == "metric" && id.canConvertToLong && id.asLong() == metricId
      isMatch || node.elements().asScala.exists(referencesMetric(_, metricId))
    } else if (node.isArray) {
      node.elements().asScala.exists(referencesMetric(_, metricId))
    } else false
  }
}
