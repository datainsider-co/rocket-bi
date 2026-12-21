package co.datainsider.semantic.service

import co.datainsider.bi.client.JdbcClient
import co.datainsider.bi.domain.chart.{SeriesChartSetting, TableChartSetting}
import co.datainsider.bi.domain.query.{
  And,
  Condition,
  Equal,
  GreaterThan,
  GreaterThanOrEqual,
  LessThan,
  GroupBy,
  MetricFunction,
  NotEqual,
  TableField,
  TableView
}
import co.datainsider.bi.domain.{FieldPair, Relationship, RelationshipInfo}
import co.datainsider.bi.module.{TestBIClientModule, TestCommonModule, TestContainerModule, TestModule}
import co.datainsider.bi.repository.SchemaManager
import co.datainsider.bi.domain.request.{ChartRequest, QueryViewAsRequest, SqlQueryRequest}
import co.datainsider.bi.domain.response.{ChartResponse, SqlQueryResponse}
import co.datainsider.bi.engine.clickhouse.DataTable
import co.datainsider.bi.repository.FileStorage.FileType.FileType
import co.datainsider.bi.service.{QueryService, RelationshipService}
import co.datainsider.semantic.compiler.MetricExpander
import com.twitter.util.Future

import scala.collection.mutable.ArrayBuffer
import co.datainsider.bi.util.Implicits.FutureEnhance
import co.datainsider.caas.user_profile.controller.http.filter.parser.MockUserContext
import co.datainsider.caas.user_profile.module.MockCaasClientModule
import co.datainsider.common.client.exception.BadRequestError
import co.datainsider.semantic.compiler.TimeRange
import co.datainsider.semantic.controller.request.{
  CreateMetricRequest,
  DimensionRequest,
  SemanticPreviewRequest,
  SemanticQueryRequest
}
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
  private var sales: Metric = _
  private var hits: Metric = _
  private var views: Metric = _
  private var hitRate: Metric = _
  private var tinyNum: Metric = _
  private var tinyDen: Metric = _
  private var tinyRatio: Metric = _
  private var orderedAmount: Metric = _
  private var shippedAmount: Metric = _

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
      s"create table $db.sales (id UInt32, amount Float64, sold_on Date) engine = MergeTree() order by id",
      s"""insert into $db.sales values (1, 10, '2023-01-10'), (2, 7, '2023-12-31'), (3, 20, '2024-01-15'),
         |(4, 5, '2024-02-01')""".stripMargin,
      s"""insert into $db.visits values (1, 1, '2024-01-03'), (2, 1, '2024-01-04'), (3, 1, '2024-02-01'),
         |(4, 1, '2024-02-02'), (5, 2, '2024-01-10'), (6, 3, '2024-01-11')""".stripMargin,
      s"create table $db.rates (page String, hits Float64, views Float64) engine = MergeTree() order by page",
      s"insert into $db.rates values ('home', 1, 29)",
      s"create table $db.tiny_num (x Float64) engine = MergeTree() order by x",
      s"insert into $db.tiny_num values (0.001)",
      s"create table $db.tiny_den (y Float64) engine = MergeTree() order by y",
      s"insert into $db.tiny_den values (0.003)",
      s"""create table $db.shipments (id UInt32, amount Float64, ordered_on Date, shipped_on Date)
         |engine = MergeTree() order by id""".stripMargin,
      s"""insert into $db.shipments values (1, 10, '2024-01-05', '2024-02-03'), (2, 20, '2023-12-30', '2024-01-02'),
         |(3, 40, '2023-06-01', '2023-06-05')""".stripMargin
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
    sales = certified("sales", SimpleDefinition(db, "sales", ColumnRef("amount"), "SUM", Seq.empty, Some("sold_on")))
    hits = certified("hits", SimpleDefinition(db, "rates", ColumnRef("hits"), "SUM", Seq.empty, None))
    views = certified("views", SimpleDefinition(db, "rates", ColumnRef("views"), "SUM", Seq.empty, None))
    hitRate = certified("hit_rate", RatioDefinition(hits.id, views.id))
    tinyNum = certified("tiny_num", SimpleDefinition(db, "tiny_num", ColumnRef("x"), "SUM", Seq.empty, None))
    tinyDen = certified("tiny_den", SimpleDefinition(db, "tiny_den", ColumnRef("y"), "SUM", Seq.empty, None))
    tinyRatio = certified("tiny_ratio", RatioDefinition(tinyNum.id, tinyDen.id))
    orderedAmount = certified(
      "ordered_amount",
      SimpleDefinition(db, "shipments", ColumnRef("amount"), "SUM", Seq.empty, Some("ordered_on"))
    )
    shippedAmount = certified(
      "shipped_amount",
      SimpleDefinition(db, "shipments", ColumnRef("amount"), "SUM", Seq.empty, Some("shipped_on"))
    )
  }

  override def afterAll(): Unit = {
    val ratiosFirst = Seq(conversion, hitRate, tinyRatio, revenue, orderCount, visitCount, sales, hits, views)
    (ratiosFirst ++ Seq(tinyNum, tinyDen, orderedAmount, shippedAmount)).filter(_ != null).foreach { m =>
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
      filters: Seq[Condition] = Seq.empty,
      limit: Option[Int] = None,
      chartType: Option[String] = None
  ): SemanticQueryResponse =
    await(service.query(SemanticQueryRequest(metrics.map(_.id), dimensions, filters, timeRange, limit, chartType, request)))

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

  test("a time range keeps only in-range periods, so a time grain with a limit returns in-range rows") {
    val r = query(
      Seq(sales),
      dimensions = Seq(soldOn("day")),
      timeRange = Some(TimeRange("2024-01-01", "2024-03-01")),
      limit = Some(1)
    )

    assert(r.records == Seq(Seq("2024-01-15", 20.0)))
  }

  test("metrics of one table with different time fields keep rows in range for any of them") {
    val id = DimensionRequest(TableField(db, "shipments", "id", "UInt32"), None)

    val r = query(Seq(orderedAmount, shippedAmount), dimensions = Seq(id), timeRange = Some(TimeRange("2024-01-01", "2024-02-01")))

    assert(r.records == Seq(Seq("1", 10.0, null), Seq("2", null, 20.0)))
  }

  test("a same-table ratio below 0.01 is not rounded") {
    val r = query(Seq(hitRate), dimensions = Seq.empty)

    assert(r.records.size == 1)
    assert(math.abs(r.records.head.head.asInstanceOf[Double] - 1.0 / 29) < 1e-12)
  }

  test("a cross-table ratio divides unrounded parts") {
    val r = query(Seq(tinyRatio), dimensions = Seq.empty)

    assert(r.records.size == 1)
    assert(r.records.head.head != null)
    assert(math.abs(r.records.head.head.asInstanceOf[Double] - 1.0 / 3) < 1e-9)
  }

  test("semantic queries join through the org's global relationships, never a dashboard's") {
    val real = injector.instance[QueryService]
    val chartRequests = ArrayBuffer.empty[ChartRequest]
    val passedRelationships = ArrayBuffer.empty[RelationshipInfo]
    val recording = new QueryService {
      override def query(request: ChartRequest): Future[ChartResponse] = {
        chartRequests += request
        real.query(request)
      }
      override def queryUnformatted(request: ChartRequest, relationships: RelationshipInfo): Future[DataTable] = {
        chartRequests += request
        passedRelationships += relationships
        real.queryUnformatted(request, relationships)
      }
      override def query(request: SqlQueryRequest): Future[SqlQueryResponse] = real.query(request)
      override def query(request: QueryViewAsRequest): Future[ChartResponse] = real.query(request)
      override def exportToFile(request: ChartRequest, fileType: FileType): Future[String] =
        real.exportToFile(request, fileType)
    }
    val semantic = new SemanticQueryServiceImpl(
      recording,
      metricService,
      injector.instance[MetricExpander],
      relationshipService
    )

    val r = await(semantic.query(SemanticQueryRequest(Seq(revenue.id), Seq(region), Seq.empty, None, None, request = request)))

    assert(r.records == Seq(Seq("north", 150.0), Seq("south", 30.0), Seq("west", 20.0)))
    assert(chartRequests.nonEmpty && chartRequests.forall(_.dashboardId.isEmpty))
    assert(passedRelationships == Seq(await(relationshipService.getGlobal(orgId))))
  }

  test("a malformed or reversed time range is rejected before querying") {
    val injected = intercept[BadRequestError](
      query(Seq(revenue), timeRange = Some(TimeRange("2024-01-01\\' OR 1=1 --", "2024-02-01")))
    )
    assert(injected.getMessage.contains("yyyy-MM-dd"))
    val reversed = intercept[BadRequestError](query(Seq(revenue), timeRange = Some(TimeRange("2024-02-01", "2024-01-01"))))
    assert(reversed.getMessage.contains("before"))
  }

  test("the savable setting keeps metric references even when a time range is queried") {
    val r = query(Seq(revenue), timeRange = Some(TimeRange("2024-01-01", "2024-02-01")))

    assert(r.records == Seq(Seq("north", 100.0), Seq("south", 30.0)))
    val functions = r.querySetting.get.asInstanceOf[TableChartSetting].columns.map(_.function).toSeq
    assert(functions == Seq(GroupBy(region.field), MetricFunction(revenue.id, "revenue")))
  }

  test("a line chart is saved as a series setting with the time range as a filter on the metric's time field") {
    val r = query(Seq(revenue), timeRange = Some(TimeRange("2024-01-01", "2024-02-01")), chartType = Some("line"))

    val setting = r.querySetting.get.asInstanceOf[SeriesChartSetting]
    assert(r.unsavableReason.isEmpty)
    assert(setting.xAxis.function == GroupBy(region.field))
    assert(setting.yAxis.map(_.function).toSeq == Seq(MetricFunction(revenue.id, "revenue")))
    val orderDate = TableField(db, "orders", "order_date", "String")
    assert(setting.filters.length == 1)
    val And(conditions) = setting.filters.head
    assert(conditions.toSeq == Seq(GreaterThanOrEqual(orderDate, "2024-01-01"), LessThan(orderDate, "2024-02-01")))
  }

  test("metrics of two base tables return the reason they cannot be saved") {
    val r = query(Seq(revenue, visitCount))

    assert(r.querySetting.isEmpty)
    assert(r.unsavableReason.contains(
      "metrics from different base tables cannot be saved as one widget; save them as separate widgets"
    ))
  }

  test("a query that does not fit the chart type still returns its rows with the reason it cannot be saved") {
    val r = query(Seq(revenue), chartType = Some("number"))

    assert(r.records.nonEmpty)
    assert(r.querySetting.isEmpty)
    assert(r.unsavableReason.contains("a number chart needs one metric and no dimension"))
  }

  test("an unknown chart type is rejected") {
    val e = intercept[BadRequestError](query(Seq(revenue), chartType = Some("pie")))
    assert(e.getMessage == "unsupported chart type 'pie', expected one of column, line, number, table")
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
    assert(r.records == Seq(Seq("2024-Jan", 130.0), Seq("2024-Feb", 50.0), Seq("2024-Mar", 20.0)))
  }

  private def soldOn(grain: String) = DimensionRequest(TableField(db, "sales", "sold_on", "Date"), Some(grain))

  test("month and quarter grains keep the year and sort chronologically") {
    assert(
      query(Seq(sales), dimensions = Seq(soldOn("month"))).records == Seq(
        Seq("2023-Jan", 10.0),
        Seq("2023-Dec", 7.0),
        Seq("2024-Jan", 20.0),
        Seq("2024-Feb", 5.0)
      )
    )
    assert(
      query(Seq(sales), dimensions = Seq(soldOn("quarter"))).records == Seq(
        Seq("2023-Q1", 10.0),
        Seq("2023-Q4", 7.0),
        Seq("2024-Q1", 25.0)
      )
    )
  }

  test("week grain keeps the year") {
    val r = query(Seq(sales), dimensions = Seq(soldOn("week")))

    // Labels are the aligned week of year of each week's Thursday (WeekNumFormatter).
    assert(
      r.records == Seq(
        Seq("2023-W2", 10.0),
        Seq("2023-W52", 7.0),
        Seq("2024-W3", 20.0),
        Seq("2024-W5", 5.0)
      )
    )
  }

  test("day and year grains") {
    assert(
      query(Seq(sales), dimensions = Seq(soldOn("year"))).records == Seq(Seq("2023", 17.0), Seq("2024", 25.0))
    )
    assert(
      query(Seq(sales), dimensions = Seq(soldOn("day"))).records == Seq(
        Seq("2023-01-10", 10.0),
        Seq("2023-12-31", 7.0),
        Seq("2024-01-15", 20.0),
        Seq("2024-02-01", 5.0)
      )
    )
  }

  test("limit applies after the merge, so kept rows have every cell") {
    // Each group has three regions; limiting each group to two before the merge would drop
    // cells of the kept rows (or rows themselves) depending on which regions the engine returns.
    val r = query(Seq(revenue, visitCount), limit = Some(2))

    assert(r.records == Seq(Seq("east", null, 1.0), Seq("north", 150.0, 4.0)))
  }

  test("a filter on a table not reachable through many_to_one fails naming the metric and the column") {
    val bigOrders = GreaterThan(TableField(db, "orders", "amount", "Float64"), "10")

    val e = intercept[BadRequestError](query(Seq(visitCount), filters = Seq(And(Array(bigOrders)))))

    assert(e.getMessage.contains("visit_count"))
    assert(e.getMessage.contains("amount"))
  }

  test("a filter on a many_to_one table applies") {
    val r = query(Seq(visitCount), filters = Seq(Equal(region.field, "north")))

    assert(r.records == Seq(Seq("north", 4.0)))
  }

  test("an unknown time grain is rejected") {
    val bad = DimensionRequest(TableField(db, "orders", "order_date", "Date"), Some("hour"))

    val e = intercept[BadRequestError](query(Seq(revenue), dimensions = Seq(bad)))

    assert(e.getMessage.contains("hour"))
  }

  private def preview(
      definition: MetricDefinition,
      dimensions: Seq[DimensionRequest] = Seq.empty,
      timeRange: Option[TimeRange] = None
  ): SemanticQueryResponse =
    await(service.preview(SemanticPreviewRequest(definition, dimensions, timeRange, None, request)))

  private val january = Some(TimeRange("2024-01-01", "2024-02-01"))

  private val revenueDefinition =
    SimpleDefinition(db, "orders", ColumnRef("amount"), "SUM", Seq.empty, Some("order_date"))

  test("preview runs an unsaved definition and matches the query of the same definition saved and certified") {
    val r = preview(revenueDefinition, timeRange = january)

    assert(r.headers == Seq("preview"))
    assert(r.records == Seq(Seq(130.0)))
    assert(r.querySetting.isEmpty)
    assert(query(Seq(revenue), dimensions = Seq.empty, timeRange = january).records == r.records)
  }

  test("preview of a ratio over existing metrics matches the query of the equivalent ratio metric") {
    val r = preview(RatioDefinition(orderCount.id, visitCount.id), dimensions = Seq(region))

    assert(r.headers == Seq("region", "preview"))
    assert(r.records == query(Seq(conversion)).records)
    assert(r.querySetting.isEmpty)
  }

  test("preview of a definition on a missing table fails with a bad request") {
    val missing = SimpleDefinition(db, "no_such_table", ColumnRef("amount"), "SUM", Seq.empty, None)

    val e = intercept[BadRequestError](preview(missing))

    assert(e.getMessage.contains("no_such_table"))
  }

  test("preview with a time range of a definition without time field fails") {
    val noTime = SimpleDefinition(db, "orders", ColumnRef("id"), "COUNT", Seq.empty, None)

    val e = intercept[BadRequestError](preview(noTime, timeRange = january))

    assert(e.getMessage.contains("has no time field"))
  }

  test("preview groups by a time grain, one row per month in order") {
    val month = DimensionRequest(TableField(db, "orders", "order_date", "Date"), Some("month"))

    val r = preview(revenueDefinition, dimensions = Seq(month))

    assert(r.headers == Seq("order_date_month", "preview"))
    assert(r.records == Seq(Seq("2024-Jan", 130.0), Seq("2024-Feb", 50.0), Seq("2024-Mar", 20.0)))
  }
}
