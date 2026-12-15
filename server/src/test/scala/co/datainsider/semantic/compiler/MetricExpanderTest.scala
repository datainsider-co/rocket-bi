package co.datainsider.semantic.compiler

import co.datainsider.bi.domain.chart.{TableChartSetting, TableColumn}
import co.datainsider.bi.domain.query._
import co.datainsider.common.client.exception.{BadRequestError, NotFoundError}
import co.datainsider.schema.client.MockSchemaClientService
import co.datainsider.schema.domain.TableSchema
import co.datainsider.schema.domain.column.{ColType, DoubleColumn, Int32Column, StringColumn}
import co.datainsider.semantic.controller.request.{CreateMetricRequest, UpdateMetricRequest}
import co.datainsider.semantic.domain._
import co.datainsider.semantic.service.{AlwaysHealthy, InMemoryMetricRepository, MetricServiceImpl, MetricUsage, MetricUsageFinder}
import com.twitter.util.{Await, Future}
import org.scalatest.FunSuite

class MetricExpanderTest extends FunSuite {
  private val org = 1L

  private val ordersColTypes =
    Map("region" -> ColType.String, "amount" -> ColType.Double, "qty" -> ColType.Int32)

  private class StubSchemaClient extends MockSchemaClientService {
    override def getTable(organizationId: Long, dbName: String, tblName: String): Future[TableSchema] =
      (dbName, tblName) match {
        case ("db", "orders") =>
          Future.value(
            TableSchema(
              "orders",
              "db",
              organizationId,
              "Orders",
              Seq(StringColumn("region", "Region"), DoubleColumn("amount", "Amount"), Int32Column("qty", "Qty"))
            )
          )
        case ("db", "refunds") =>
          Future.value(TableSchema("refunds", "db", organizationId, "Refunds", Seq(DoubleColumn("amount", "Amount"))))
        case _ => Future.exception(NotFoundError(s"table $dbName.$tblName not found"))
      }
  }

  private object NoUsages extends MetricUsageFinder {
    override def find(orgId: Long, metricId: Long): Future[Seq[MetricUsage]] = Future.value(Seq.empty)
  }

  private def simple(column: String = "amount", tbl: String = "orders", filters: Seq[Condition] = Seq.empty) =
    SimpleDefinition("db", tbl, ColumnRef(column), "SUM", filters, Some("created_at"))

  private val qtyFilter: Seq[Condition] = Seq(Equal(TableField("db", "orders", "qty", "Int32"), "5"))

  private def fixture() = {
    val service = new MetricServiceImpl(new InMemoryMetricRepository, NoUsages, AlwaysHealthy)
    (service, new MetricExpanderImpl(service, new StubSchemaClient))
  }

  private def await[T](f: Future[T]): T = Await.result(f)

  private def create(service: MetricServiceImpl, name: String, definition: MetricDefinition): Metric =
    await(service.create(org, "u", CreateMetricRequest(name = name, displayName = name, definition = definition)))

  private val region = TableColumn("region", GroupBy(TableField("db", "orders", "region", "String")))

  private def metricColumn(m: Metric) = TableColumn("v", MetricFunction(m.id, m.name, Some("Doanh thu")))

  private def expandedExpression(setting: TableChartSetting): SelectExpression =
    setting.columns(1).function.asInstanceOf[SelectExpression]

  test("a metric column becomes a SelectExpression with the renderer's SQL; GroupBy is untouched") {
    val (service, expander) = fixture()
    val definition = simple(filters = qtyFilter)
    val m = create(service, "doanh_thu", definition)

    val result = await(expander.expand(org, TableChartSetting(columns = Array(region, metricColumn(m)))))
      .asInstanceOf[TableChartSetting]

    assert(result.columns(0) == region)
    val expr = expandedExpression(result)
    assert(expr.field.expression == MetricSqlRenderer.renderSimple(definition, ordersColTypes, None))
    assert(expr.field.expression.contains("qty = 5"), "numeric column types come from the table schema")
    assert(expr.field.dbName == "db" && expr.field.tblName == "orders")
    assert(expr.field.fieldName == "metric_doanh_thu" && expr.field.fieldType == ColType.Double)
    assert(expr.aliasName.contains("Doanh thu"))
    assert(result.columns(1).name == "v")
  }

  test("an unknown metric id fails with an error naming the metric") {
    val (_, expander) = fixture()
    val setting = TableChartSetting(columns = Array(region, TableColumn("v", MetricFunction(99, "doanh_thu"))))
    val error = intercept[NotFoundError](await(expander.expand(org, setting)))
    assert(error.getMessage.contains("doanh_thu"))
  }

  test("a certified metric with a pending edit expands to the published definition") {
    val (service, expander) = fixture()
    val m = create(service, "doanh_thu", simple())
    await(service.certify(org, "admin", Seq(m.id)))
    await(service.update(org, "u", m.id, UpdateMetricRequest(definition = Some(simple("qty")))))

    val result = await(expander.expand(org, TableChartSetting(columns = Array(region, metricColumn(m)))))
      .asInstanceOf[TableChartSetting]

    assert(expandedExpression(result).field.expression == MetricSqlRenderer.renderSimple(simple(), ordersColTypes, None))
  }

  test("a setting without metrics is returned as the same object") {
    val (_, expander) = fixture()
    val setting = TableChartSetting(columns = Array(region))
    assert(await(expander.expand(org, setting)) eq setting)
  }

  test("a same-table ratio renders with renderRatio") {
    val (service, expander) = fixture()
    val num = create(service, "doanh_thu", simple(filters = qtyFilter))
    val den = create(service, "so_luong", simple("qty"))
    val ratio = create(service, "ty_le", RatioDefinition(num.id, den.id))

    val result = await(expander.expand(org, TableChartSetting(columns = Array(region, metricColumn(ratio)))))
      .asInstanceOf[TableChartSetting]

    val expected = MetricSqlRenderer.renderRatio(simple(filters = qtyFilter), simple("qty"), ordersColTypes, None)
    assert(expandedExpression(result).field.expression == expected)
    assert(expandedExpression(result).field.fieldName == "metric_ty_le")
  }

  test("a ratio across base tables is rejected") {
    val (service, expander) = fixture()
    val num = create(service, "doanh_thu", simple())
    val den = create(service, "hoan_tien", simple(tbl = "refunds"))
    val ratio = create(service, "ty_le_hoan", RatioDefinition(den.id, num.id))

    val error = intercept[BadRequestError](
      await(expander.expand(org, TableChartSetting(columns = Array(region, metricColumn(ratio)))))
    )
    assert(error.getMessage.contains("ratio across tables is only supported in /semantic/query"))
  }

  test("toFunction folds a time range into the metric SQL") {
    val (service, expander) = fixture()
    val m = create(service, "doanh_thu", simple())
    val range = TimeRange("2026-01-01", "2026-02-01")

    val expr = await(expander.toFunction(org, MetricFunction(m.id, m.name), Some(range)))

    assert(expr.field.expression == MetricSqlRenderer.renderSimple(simple(), ordersColTypes, Some(range)))
  }

  test("toFunction renders an unsaved definition under the given metric's name and alias") {
    val (_, expander) = fixture()
    val unsaved = Metric(0, org, "preview", "Preview", "", Seq.empty, None, "neutral", MetricStatuses.Draft, None, None,
      None, Seq.empty, MetricSources.Manual, userModified = false, None, None, "u", 0L)
    val range = TimeRange("2026-01-01", "2026-02-01")

    val expr = await(expander.toFunction(org, unsaved, simple(filters = qtyFilter), Some("p"), Some(range)))

    assert(expr.field.expression == MetricSqlRenderer.renderSimple(simple(filters = qtyFilter), ordersColTypes, Some(range)))
    assert(expr.field.fieldName == "metric_preview")
    assert(expr.aliasName.contains("p"))
  }

  test("toFunction renders an unsaved ratio over saved components") {
    val (service, expander) = fixture()
    val num = create(service, "doanh_thu", simple())
    val den = create(service, "so_luong", simple("qty"))
    val unsaved = num.copy(id = 0, name = "preview")

    val expr = await(expander.toFunction(org, unsaved, RatioDefinition(num.id, den.id), None, None))

    assert(expr.field.expression == MetricSqlRenderer.renderRatio(simple(), simple("qty"), ordersColTypes, None))
  }
}
