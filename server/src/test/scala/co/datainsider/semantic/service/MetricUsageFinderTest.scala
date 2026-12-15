package co.datainsider.semantic.service

import co.datainsider.bi.domain.chart.{Chart, TableChartSetting, TableColumn, Widget}
import co.datainsider.bi.domain.query.{Function, MetricFunction}
import co.datainsider.bi.domain.Dashboard
import co.datainsider.bi.repository.DashboardRepository
import co.datainsider.bi.util.Serializer
import com.twitter.util.{Await, Future}
import org.scalatest.FunSuite

class MetricUsageFinderTest extends FunSuite {
  private val orgId = 1L

  private def chart(id: Long, name: String, function: Function): Widget =
    Chart(id, name, "", TableChartSetting(columns = Array(TableColumn(name, function))))

  private def dashboard(id: Long, name: String, widgets: Widget*): Dashboard =
    Dashboard(orgId, id, name, "u", "u", widgets = Some(widgets.toArray))

  /** Fake that serves a fixed list of dashboards, paged like the real repository. */
  private class FakeDashboardRepository(dashboards: Seq[Dashboard]) extends DashboardRepository {
    override def list(orgId: Long, from: Int, size: Int, useAsTemplate: Option[Boolean]): Future[Seq[Dashboard]] =
      Future.value(dashboards.filter(_.orgId == orgId).slice(from, from + size))
    override def count(orgId: Long, useAsTemplate: Option[Boolean]): Future[Long] = ???
    override def create(orgId: Long, dashboard: Dashboard): Future[Long] = ???
    override def get(orgId: Long, id: Long): Future[Option[Dashboard]] = ???
    override def rename(orgId: Long, id: Long, toName: String): Future[Boolean] = ???
    override def updateMainDateFilter(orgId: Long, id: Long, f: Option[co.datainsider.bi.domain.MainDateFilter]) = ???
    override def updateWidgets(orgId: Long, id: Long, widgets: Option[Array[Widget]], positions: Option[Map[Long, co.datainsider.bi.domain.Position]]) = ???
    override def delete(orgId: Long, id: Long): Future[Boolean] = ???
    override def multiDelete(orgId: Long, ids: Array[Long]): Future[Boolean] = ???
    override def update(orgId: Long, id: Long, dashboard: Dashboard): Future[Boolean] = ???
    override def listDashboards(orgId: Long, request: co.datainsider.bi.domain.request.ListDrillThroughDashboardRequest) = ???
    override def scan(chunkSize: Int)(fn: Seq[Dashboard] => Future[Unit]): Future[Unit] = ???
    override def updateOwnerId(orgId: Long, from: String, to: String): Future[Boolean] = ???
    override def updateCreatorId(orgId: Long, from: String, to: String): Future[Boolean] = ???
    override def deleteByOrgId(orgId: Long): Future[Boolean] = ???
  }

  test("MetricFunction round-trips through JSON as a table column") {
    val column = TableColumn("Doanh thu", MetricFunction(7, "doanh_thu"))
    val json = Serializer.toJson(column)
    assert(json.contains("\"class_name\":\"metric\""))
    assert(json.contains("\"metric_id\":7"))
    val back = Serializer.fromJson[TableColumn](json)
    assert(back.function == MetricFunction(7, "doanh_thu"))
    assert(back.function.isAggregateFunc)
  }

  test("find returns only the widgets that reference the metric id exactly") {
    val dashboards = Seq(
      dashboard(1, "Sales", chart(10, "Revenue", MetricFunction(7, "doanh_thu")), chart(11, "Other", MetricFunction(70, "khac"))),
      dashboard(2, "Ops", chart(20, "Revenue again", MetricFunction(7, "doanh_thu")))
    )
    val finder = new MetricUsageFinderImpl(new FakeDashboardRepository(dashboards), pageSize = 1)
    val usages = Await.result(finder.find(orgId, 7))
    assert(
      usages == Seq(
        MetricUsage(1, "Sales", 10, "Revenue"),
        MetricUsage(2, "Ops", 20, "Revenue again")
      )
    )
  }

  test("find returns empty when no widget uses the metric") {
    val finder = new MetricUsageFinderImpl(new FakeDashboardRepository(Seq(dashboard(1, "Empty"))))
    assert(Await.result(finder.find(orgId, 7)).isEmpty)
  }
}
