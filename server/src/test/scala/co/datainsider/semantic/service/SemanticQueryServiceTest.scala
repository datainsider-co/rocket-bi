package co.datainsider.semantic.service

import co.datainsider.bi.client.JdbcClient
import co.datainsider.bi.domain.chart.TableChartSetting
import co.datainsider.bi.domain.query.{Condition, GroupBy, MetricFunction, NotEqual, TableField, TableView}
import co.datainsider.bi.domain.{FieldPair, Relationship, RelationshipInfo}
import co.datainsider.bi.module.{TestBIClientModule, TestCommonModule, TestContainerModule, TestModule}
import co.datainsider.bi.repository.SchemaManager
import co.datainsider.bi.service.RelationshipService
import co.datainsider.bi.util.Implicits.FutureEnhance
import co.datainsider.caas.user_profile.controller.http.filter.parser.MockUserContext
import co.datainsider.caas.user_profile.module.MockCaasClientModule
import co.datainsider.common.client.exception.BadRequestError
import co.datainsider.semantic.compiler.TimeRange
import co.datainsider.semantic.controller.request.{CreateMetricRequest, DimensionRequest, SemanticQueryRequest}
import co.datainsider.semantic.domain.{ColumnRef, Metric, MetricDefinition, RatioDefinition, SimpleDefinition}
import com.google.inject.name.Names
import com.twitter.inject.app.TestInjector
import com.twitter.inject.{Injector, IntegrationTest}

/**
  * Runs against the test-container ClickHouse. MockSchemaClientService.getTable returns a fixed schema that has none
  * of these columns, so the metrics below use no filters: column types only decide how filter values are quoted.
  */
class SemanticQueryServiceTest extends IntegrationTest {
  override protected def injector: Injector =
    TestInjector(TestModule, MockCaasClientModule, TestBIClientModule, TestContainerModule, TestCommonModule)
      .newInstance()

  private val orgId = 8008L
  private val db = "semantic_query_test"
  private val request = MockUserContext.getLoggedInRequest(orgId, "analyst")

  private lazy val clickhouse: JdbcClient = injector.instance[JdbcClient](Names.named("clickhouse"))
  private lazy val metricService = injector.instance[MetricService]
  private lazy val relationshipService = injector.instance[RelationshipService]
  private lazy val service = injector.instance[SemanticQueryService]

  private var revenue: Metric = _
  private var orderCount: Metric = _
  private var visitCount: Metric = _
  private var conversion: Metric = _

  private val region = DimensionRequest(TableField(db, "customers", "region", "String"), None)

  override def beforeAll(): Unit = {
    await(injector.instance[SchemaManager].ensureSchema())
    Seq(
      s"create database if not exists $db",
      s"create table $db.customers (id UInt32, region String) engine = MergeTree() order by id",
      s"""create table $db.orders (id UInt32, customer_id UInt32, amount Float64, order_date Date)
         |engine = MergeTree() order by id""".stripMargin,
      s"create table $db.visits (id UInt32, customer_id UInt32, visit_date Date) engine = MergeTree() order by id",
      s"insert into $db.customers values (1, 'north'), (2, 'south'), (3, 'east'), (4, 'west')",
      s"""insert into $db.orders values (1, 1, 100, '2024-01-05'), (2, 1, 50, '2024-02-10'),
         |(3, 2, 30, '2024-01-20'), (4, 4, 20, '2024-03-01')""".stripMargin,
      s"""insert into $db.visits values (1, 1, '2024-01-03'), (2, 1, '2024-01-04'), (3, 1, '2024-02-01'),
         |(4, 1, '2024-02-02'), (5, 2, '2024-01-10'), (6, 3, '2024-01-11')""".stripMargin
    ).foreach(sql => clickhouse.executeUpdate(sql))

    def manyToOne(fact: String) = Relationship(
      firstView = TableView(db, fact),
      secondView = TableView(db, "customers"),
      fieldPairs = Seq(
        FieldPair(TableField(db, fact, "customer_id", "UInt32"), TableField(db, "customers", "id", "UInt32"))
      ),
      cardinality = Some("many_to_one")
    )
    val relationships = Seq(manyToOne("orders"), manyToOne("visits"))
    await(
      relationshipService.createOrUpdateGlobal(
        orgId,
        RelationshipInfo(relationships.flatMap(r => Seq(r.firstView, r.secondView)).distinct, relationships)
      )
    )

    revenue =
      certified("revenue", SimpleDefinition(db, "orders", ColumnRef("amount"), "SUM", Seq.empty, Some("order_date")))
    orderCount = certified("order_count", SimpleDefinition(db, "orders", ColumnRef("id"), "COUNT", Seq.empty, None))
    visitCount =
      certified("visit_count", SimpleDefinition(db, "visits", ColumnRef("id"), "COUNT", Seq.empty, Some("visit_date")))
    conversion = certified("conversion", RatioDefinition(orderCount.id, visitCount.id))
  }

  override def afterAll(): Unit = {
    Seq(conversion, revenue, orderCount, visitCount).filter(_ != null).foreach { m =>
      await(metricService.delete(orgId, m.id, force = true))
    }
    await(relationshipService.deleteGlobal(orgId))
    clickhouse.executeUpdate(s"drop database if exists $db")
  }

  private def certified(name: String, definition: MetricDefinition): Metric = {
    val metric = await(metricService.create(orgId, "admin", CreateMetricRequest(name, name, definition = definition)))
    await(metricService.certify(orgId, "admin", Seq(metric.id))).head
  }

  private def query(
      metrics: Seq[Metric],
      dimensions: Seq[DimensionRequest] = Seq(region),
      timeRange: Option[TimeRange] = None,
      filters: Seq[Condition] = Seq.empty
  ): SemanticQueryResponse =
    await(service.query(SemanticQueryRequest(metrics.map(_.id), dimensions, filters, timeRange, None, request)))

  test("one metric grouped by a dimension of a many-to-one table") {
    val r = query(Seq(revenue))

    assert(r.headers == Seq("region", "revenue"))
    assert(r.records == Seq(Seq("north", 150.0), Seq("south", 30.0), Seq("west", 20.0)))
  }

  test("two metrics of one base table run as one query and return a savable setting without time range") {
    val r = query(Seq(revenue, orderCount), timeRange = None)

    assert(r.headers == Seq("region", "revenue", "order_count"))
    assert(r.records == Seq(Seq("north", 150.0, 2.0), Seq("south", 30.0, 1.0), Seq("west", 20.0, 1.0)))
    val setting = r.querySetting.get.asInstanceOf[TableChartSetting]
    assert(setting.columns.map(_.function).toSeq == Seq(
      GroupBy(region.field),
      MetricFunction(revenue.id, "revenue"),
      MetricFunction(orderCount.id, "order_count")
    ))
  }

  test("the savable setting keeps metric references even when a time range is queried") {
    val r = query(Seq(revenue), timeRange = Some(TimeRange("2024-01-01", "2024-02-01")))

    assert(r.records == Seq(Seq("north", 100.0), Seq("south", 30.0), Seq("west", null)))
    val functions = r.querySetting.get.asInstanceOf[TableChartSetting].columns.map(_.function).toSeq
    assert(functions == Seq(GroupBy(region.field), MetricFunction(revenue.id, "revenue")))
  }

  test("every request filter must hold") {
    val notWest = NotEqual(region.field, "west")
    val notSouth = NotEqual(region.field, "south")

    val r = query(Seq(revenue), filters = Seq(notWest, notSouth))

    assert(r.records == Seq(Seq("north", 150.0)))
  }

  test("metrics of two base tables merge on the dimension, with null where a region exists on one side only") {
    val r = query(Seq(revenue, visitCount))

    assert(r.headers == Seq("region", "revenue", "visit_count"))
    assert(
      r.records == Seq(
        Seq("east", null, 1.0),
        Seq("north", 150.0, 4.0),
        Seq("south", 30.0, 1.0),
        Seq("west", 20.0, null)
      )
    )
    assert(r.querySetting.isEmpty)
  }

  test("a ratio across base tables divides after the merge and hides its components") {
    val r = query(Seq(conversion))

    assert(r.headers == Seq("region", "conversion"))
    assert(
      r.records == Seq(
        Seq("east", null),
        Seq("north", 0.5),
        Seq("south", 1.0),
        Seq("west", null)
      )
    )
    assert(r.querySetting.isEmpty)
  }

  test("a dimension only reachable through one_to_many fails naming the metric and the column") {
    val amount = DimensionRequest(TableField(db, "orders", "amount", "Float64"), None)

    val e = intercept[BadRequestError](query(Seq(visitCount), dimensions = Seq(amount)))

    assert(e.getMessage.contains("visit_count"))
    assert(e.getMessage.contains("amount"))
  }

  test("a time range on a metric without time field fails naming the metric") {
    val e = intercept[BadRequestError](query(Seq(orderCount), timeRange = Some(TimeRange("2024-01-01", "2024-02-01"))))

    assert(e.getMessage.contains("order_count"))
  }

  test("a time grain groups by the mapped date function") {
    val month = DimensionRequest(TableField(db, "orders", "order_date", "Date"), Some("month"))

    val r = query(Seq(revenue), dimensions = Seq(month))

    assert(r.headers == Seq("order_date_month", "revenue"))
    assert(r.records.size == 3)
    assert(r.records.map(_(1).asInstanceOf[Double]).sum == 200.0)
  }

  test("an unknown time grain is rejected") {
    val bad = DimensionRequest(TableField(db, "orders", "order_date", "Date"), Some("hour"))

    val e = intercept[BadRequestError](query(Seq(revenue), dimensions = Seq(bad)))

    assert(e.getMessage.contains("hour"))
  }
}
