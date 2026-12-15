package co.datainsider.semantic.scan

import co.datainsider.bi.domain.Dashboard
import co.datainsider.bi.domain.chart._
import co.datainsider.bi.domain.query._
import co.datainsider.bi.repository.{DashboardRepository, DirectoryRepository}
import co.datainsider.common.client.exception.BadRequestError
import co.datainsider.semantic.controller.request.UpdateMetricRequest
import co.datainsider.schema.domain.TableSchema
import co.datainsider.schema.domain.column.{Column, DateTimeColumn, DefaultExpression, DoubleColumn, StringColumn}
import co.datainsider.semantic.domain._
import co.datainsider.semantic.service._
import com.twitter.util.{Await, Future, Promise}
import org.scalatest.FunSuite

class MetricScanServiceTest extends FunSuite {
  private val org = 1L
  private val user = "admin"

  private def measure(name: String, displayName: String, sql: String): Column =
    DoubleColumn(name, displayName, defaultExpression = Some(DefaultExpression("MATERIALIZED", sql)))

  private val ordersColumns = Seq(
    DoubleColumn("amount", "Amount"),
    DoubleColumn("discount", "Discount"),
    StringColumn("status", "Status"),
    StringColumn("order_id", "Order id"),
    DateTimeColumn("created_at", "Created at")
  )
  private val orders = TableSchema(
    "orders",
    "sales",
    org,
    "Orders",
    ordersColumns,
    expressionColumns = Seq(
      measure("revenue_net", "Net revenue", "sum(amount - discount)"),
      measure("aov", "AOV", "sum(amount) / count(order_id)")
    )
  )
  private val plainOrders = orders.copy(expressionColumns = Seq.empty)

  private def ordersField(name: String, fieldType: String = "double") = TableField("sales", "orders", name, fieldType)
  private val amount = ordersField("amount")
  private val status = ordersField("status", "string")
  private val createdAt = ordersField("created_at", "datetime")
  private val notCancelled = NotEqual(status, "cancelled")

  private def chart(id: Long, label: String, function: Function, filters: Array[Condition] = Array.empty): Chart =
    Chart(id, s"widget $id", "", NumberChartSetting(TableColumn(label, function), filters = filters))

  private def dashboard(id: Long, widgets: Widget*): Dashboard =
    Dashboard(org, id, s"dashboard $id", "admin", "admin", widgets = Some(widgets.toArray))

  private val revenue = chart(1, "Revenue", Sum(amount))
  private val revenueFiltered = chart(2, "Revenue", Sum(amount), Array(notCancelled))
  private val revenueDated = chart(3, "Total amount", Sum(amount), Array(GreaterThan(createdAt, "2024-01-01")))
  private val net = chart(4, "Net", Sum(CalculatedField("amount - discount", "sales", "orders", "net", "double")))
  private val sumIf = chart(5, "Paid", Sum(ExpressionField("sumIf(amount, x)", "sales", "orders", "paid", "double")))
  private val twoFilters =
    chart(9, "Discount", Sum(ordersField("discount")), Array(Equal(status, "paid"), Equal(status, "shipped")))

  // Listed out of order on purpose: the scan sorts dashboards and widgets by id.
  private def allDashboards = Seq(dashboard(200, net, revenueDated, sumIf, twoFilters), dashboard(100, revenueFiltered, revenue))

  private val sumAmount = SimpleDefinition("sales", "orders", ColumnRef("amount"), "SUM", Seq.empty, None)

  /** Fake that serves a mutable list of dashboards, paged like the real repository. */
  private class FakeDashboardRepository(var dashboards: Seq[Dashboard]) extends DashboardRepository {
    var gate: Option[Promise[Unit]] = None
    override def list(orgId: Long, from: Int, size: Int, useAsTemplate: Option[Boolean]): Future[Seq[Dashboard]] = {
      val page = dashboards.filter(_.orgId == orgId).slice(from, from + size)
      gate.map(_.map(_ => page)).getOrElse(Future.value(page))
    }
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

  /** Every dashboard has a live directory, except the ids in `trashed`. */
  private class FakeDirectoryRepository(var trashed: Set[Long] = Set.empty) extends DirectoryRepository {
    import co.datainsider.bi.domain.Directory
    import co.datainsider.bi.domain.request.{CreateDirectoryRequest, ListDirectoriesRequest}
    override def listByDashboardIds(orgId: Long, dashboardIds: Array[Long]): Future[Array[Directory]] =
      Future.value(dashboardIds.filterNot(trashed.contains).map { id =>
        Directory(orgId, id + 10000, s"dir $id", "admin", "admin", 0L, -1L, dashboardId = Some(id))
      })
    override def get(orgId: Long, id: Long): Future[Option[Directory]] = ???
    override def create(orgId: Long, r: CreateDirectoryRequest, ownerId: String, creatorId: String): Future[Long] = ???
    override def list(orgId: Long, request: ListDirectoriesRequest): Future[Array[Directory]] = ???
    override def list(orgId: Long, directoryIds: Array[Long]): Future[Array[Directory]] = ???
    override def count(orgId: Long, request: ListDirectoriesRequest): Future[Long] = ???
    override def rename(orgId: Long, id: Long, toName: String): Future[Boolean] = ???
    override def move(orgId: Long, id: Long, toParentId: Long): Future[Boolean] = ???
    override def delete(orgId: Long, id: Long): Future[Boolean] = ???
    override def multiDelete(orgId: Long, ids: Array[Long]): Future[Boolean] = ???
    override def deleteByOwnerId(orgId: Long, username: String): Future[Boolean] = ???
    override def remove(orgId: Long, id: Long): Future[Boolean] = ???
    override def restore(orgId: Long, directory: Directory): Future[Boolean] = ???
    override def multiRestore(orgId: Long, directories: Seq[Directory]): Future[Boolean] = ???
    override def refreshUpdatedDate(ids: Array[Long]): Future[Boolean] = ???
    override def update(orgId: Long, directory: Directory): Future[Boolean] = ???
    override def updateOwnerId(orgId: Long, fromUsername: String, toUsername: String): Future[Boolean] = ???
    override def updateCreatorId(orgId: Long, fromUsername: String, toUsername: String): Future[Boolean] = ???
    override def listSubDirectories(orgId: Long, parentId: Long): Future[Array[Directory]] = ???
    override def deleteByOrgId(organizationId: Long): Future[Boolean] = ???
  }

  private object NoUsages extends MetricUsageFinder {
    override def find(orgId: Long, metricId: Long): Future[Seq[MetricUsage]] = Future.value(Seq.empty)
  }

  private object NoCardinality extends CardinalityInferrer {
    override def infer(orgId: Long): Future[Int] = Future.value(0)
  }

  private case class Fixture(
      repo: InMemoryMetricRepository,
      lookup: InMemorySchemaLookup,
      dashboards: FakeDashboardRepository,
      directories: FakeDirectoryRepository,
      service: MetricScanService,
      metricService: MetricService
  ) {
    def scan(): ScanReport = Await.result(service.scan(org, user))
    def metrics: Seq[Metric] = Await.result(repo.listAll(org))
    def byName(name: String): Metric = metrics.find(_.name == name).getOrElse(fail(s"no metric $name in ${metrics.map(_.name)}"))
  }

  private def fixture(
      tables: Seq[TableSchema] = Seq(orders),
      dashboards: Seq[Dashboard] = allDashboards,
      repo: InMemoryMetricRepository = new InMemoryMetricRepository
  ): Fixture = {
    val lookup = new InMemorySchemaLookup(tables)
    val dashboardRepo = new FakeDashboardRepository(dashboards)
    val directories = new FakeDirectoryRepository
    val metricService = new MetricServiceImpl(repo, NoUsages, new MetricHealthCheckerImpl(repo, lookup))
    val service =
      new MetricScanServiceImpl(repo, lookup, dashboardRepo, directories, metricService, NoCardinality, pageSize = 1)
    Fixture(repo, lookup, dashboardRepo, directories, service, metricService)
  }

  private def manual(name: String, d: MetricDefinition, description: String = "x", userModified: Boolean = true) =
    Metric(0, org, name, name, description, Seq.empty, None, "neutral", MetricStatuses.Draft, None, None, Some(d),
      Seq.empty, MetricSources.Manual, userModified, None, None, "alice", 42L)

  private val expectedNames =
    Set("sum_orders_amount", "sum_orders_amount_2", "revenue_net", "count_orders_order_id", "aov")

  test("first scan creates one draft per candidate with the right source and evidence") {
    val f = fixture()
    val report = f.scan()
    assert(report.created == 5)
    assert(report.evidenceUpdated == 0)
    assert(report.skippedWidgets == 2)
    assert(report.broken == 0 && report.recovered == 0 && report.cardinalitiesInferred == 0)

    val metrics = f.metrics
    assert(metrics.map(_.name).toSet == expectedNames)
    assert(metrics.forall(m => m.status == MetricStatuses.Draft && !m.userModified))
    assert(metrics.forall(m => m.direction == "neutral" && m.description == "" && m.synonyms.isEmpty && m.format.isEmpty))
    assert(metrics.forall(_.updatedBy == user))

    // widget candidate merged with the ratio's numerator: widget source, display name and evidence, plus the measure
    val total = f.byName("sum_orders_amount")
    assert(total.source == MetricSources.ScanWidget)
    assert(total.displayName == "Revenue")
    assert(total.draftDefinition.contains(sumAmount.copy(timeField = Some("created_at"))))
    assert(total.evidence.contains(MetricEvidence(2, Seq(1L, 3L), Seq(100L, 200L), Some("sales.orders.aov"))))

    // same suggested name, different definition
    val filtered = f.byName("sum_orders_amount_2")
    assert(filtered.draftDefinition.exists(_.asInstanceOf[SimpleDefinition].filters == Seq(notCancelled)))
    assert(filtered.evidence.contains(MetricEvidence(1, Seq(2L), Seq(100L), None)))

    // merged with the revenue_net measure: the measure's name, the widget's display name and source
    val netMetric = f.byName("revenue_net")
    assert(netMetric.source == MetricSources.ScanWidget)
    assert(netMetric.displayName == "Net")
    assert(netMetric.evidence.exists(e => e.widgetIds == Seq(4L) && e.measure.contains("sales.orders.revenue_net")))

    val count = f.byName("count_orders_order_id")
    assert(count.source == MetricSources.ScanMeasure)
    assert(count.evidence.contains(MetricEvidence(0, Seq.empty, Seq.empty, Some("sales.orders.aov"))))

    val aov = f.byName("aov")
    assert(aov.source == MetricSources.ScanMeasure)
    assert(aov.displayName == "AOV")
    assert(aov.draftDefinition.contains(RatioDefinition(total.id, count.id)))
  }

  test("second scan on the same data creates nothing and only refreshes evidence") {
    val f = fixture()
    f.scan()
    val before = f.metrics
    val report = f.scan()
    assert(report.created == 0)
    assert(report.evidenceUpdated == 5)
    assert(f.metrics == before)
  }

  test("an admin-edited metric with the same definition keeps everything but its evidence") {
    val repo = new InMemoryMetricRepository
    val id = Await.result(repo.create(manual("doanh_thu", sumAmount)))
    val f = fixture(repo = repo)
    val report = f.scan()
    assert(report.created == 4)
    assert(report.evidenceUpdated == 1)
    val m = Await.result(repo.get(org, id)).get
    assert(m.name == "doanh_thu" && m.description == "x" && m.displayName == "doanh_thu")
    assert(m.draftDefinition.contains(sumAmount))
    assert(m.updatedAt == 42L && m.updatedBy == "alice" && m.userModified && m.source == MetricSources.Manual)
    assert(m.evidence.exists(_.widgetCount == 2))
    // the ratio reuses the existing metric as its numerator
    val aov = f.byName("aov")
    assert(aov.draftDefinition.exists(_.asInstanceOf[RatioDefinition].numeratorId == id))
  }

  test("a suggested name taken by another definition gets a numeric suffix") {
    val repo = new InMemoryMetricRepository
    Await.result(repo.create(manual("sum_orders_amount", sumAmount.copy(aggregation = "MAX"))))
    val f = fixture(repo = repo)
    f.scan()
    assert(f.byName("sum_orders_amount_2").evidence.exists(_.widgetIds == Seq(1L, 3L)))
    assert(f.byName("sum_orders_amount_3").evidence.exists(_.widgetIds == Seq(2L)))
    assert(f.byName("sum_orders_amount").draftDefinition.exists(_.asInstanceOf[SimpleDefinition].aggregation == "MAX"))
  }

  test("a suffixed name stays within 63 characters") {
    val long = "t" * 70
    val table = TableSchema(long, "sales", org, "Long", Seq(DoubleColumn("amount", "Amount")))
    val widget = chart(1, "Amount", Sum(TableField("sales", long, "amount", "double")))
    val base = MetricNames.suggest(SimpleDefinition("sales", long, ColumnRef("amount"), "SUM", Seq.empty, None))
    assert(base.length == 63)
    val repo = new InMemoryMetricRepository
    Await.result(repo.create(manual(base, sumAmount)))
    val f = fixture(tables = Seq(table), dashboards = Seq(dashboard(1, widget)), repo = repo)
    assert(f.scan().created == 1)
    val created = f.metrics.find(_.source == MetricSources.ScanWidget).get
    assert(created.name == base.take(61) + "_2")
    assert(MetricValidator.validateName(created.name).isRight)
  }

  test("a widget removed from its dashboard zeroes the evidence of its scan_widget metric") {
    val f = fixture()
    f.scan()
    f.dashboards.dashboards = Seq(dashboard(200, net, revenueDated), dashboard(100, revenue))
    val report = f.scan()
    assert(report.created == 0)
    val filtered = f.byName("sum_orders_amount_2")
    assert(filtered.evidence.contains(MetricEvidence(0, Seq.empty, Seq.empty, None)))
    assert(filtered.status == MetricStatuses.Draft)
  }

  test("zeroing keeps the measure of the evidence") {
    val f = fixture()
    f.scan()
    // the net widget goes away, the revenue_net measure stays: the metric now only matches the measure
    f.dashboards.dashboards = Seq(dashboard(200, revenueDated), dashboard(100, revenueFiltered, revenue))
    f.scan()
    assert(f.byName("revenue_net").evidence.contains(MetricEvidence(0, Seq.empty, Seq.empty, Some("sales.orders.revenue_net"))))
  }

  test("a dropped table breaks its metric and its return recovers it") {
    val f = fixture(tables = Seq(plainOrders), dashboards = Seq(dashboard(1, revenue)))
    assert(f.scan().created == 1)
    f.lookup.tables = Seq.empty
    val broken = f.scan()
    assert(broken.broken == 1 && broken.recovered == 0)
    assert(f.byName("sum_orders_amount").status == MetricStatuses.Broken)
    f.lookup.tables = Seq(plainOrders)
    val back = f.scan()
    assert(back.recovered == 1 && back.broken == 0)
    assert(f.byName("sum_orders_amount").status == MetricStatuses.Draft)
  }

  test("ratios recover in the same scan as their components") {
    val f = fixture()
    f.scan()
    f.lookup.tables = Seq.empty
    assert(f.scan().broken == 5)
    f.lookup.tables = Seq(orders)
    assert(f.scan().recovered == 5)
    assert(f.metrics.forall(_.status == MetricStatuses.Draft))
  }

  test("a concurrent scan of the same organization is rejected, and the lock is released afterwards") {
    val f = fixture()
    val gate = Promise[Unit]()
    f.dashboards.gate = Some(gate)
    val first = f.service.scan(org, user)
    val second = intercept[BadRequestError](Await.result(f.service.scan(org, user)))
    assert(second.getMessage.contains("a metric scan is already running for this organization"))
    gate.setDone()
    assert(Await.result(first).created == 5)
    f.dashboards.gate = None
    assert(f.scan().created == 0)
  }

  test("a failing create is counted out, the rest of the scan goes on, and the lock is released on failure") {
    val repo = new InMemoryMetricRepository {
      override def create(m: Metric): Future[Long] =
        if (m.name == "sum_orders_amount_2") Future.exception(new IllegalStateException("duplicate"))
        else super.create(m)
    }
    val f = fixture(repo = repo)
    val report = f.scan()
    assert(report.created == 4)
    assert(!f.metrics.exists(_.name == "sum_orders_amount_2"))

    val failing = new MetricScanServiceImpl(
      repo,
      new InMemorySchemaLookup(Seq(orders)) {
        override def listTables(orgId: Long): Future[Seq[TableSchema]] = Future.exception(new RuntimeException("down"))
      },
      new FakeDashboardRepository(allDashboards),
      new FakeDirectoryRepository,
      new MetricServiceImpl(repo, NoUsages, AlwaysHealthy),
      NoCardinality
    )
    intercept[RuntimeException](Await.result(failing.scan(org, user)))
    intercept[RuntimeException](Await.result(failing.scan(org, user))) // not "already running"
  }

  test("a ratio whose components already form a ratio is not created twice") {
    val f = fixture()
    f.scan()
    val aov = f.byName("aov")
    // rename the ratio: matching is by definition, not by name
    Await.result(f.repo.update(aov.copy(name = "average_order_value")))
    assert(f.scan().created == 0)
    assert(f.metrics.count(_.draftDefinition.exists(_.isInstanceOf[RatioDefinition])) == 1)
  }

  test("a merged measure name taken in the organization gets a numeric suffix") {
    val repo = new InMemoryMetricRepository
    Await.result(repo.create(manual("revenue_net", sumAmount.copy(aggregation = "MAX"))))
    val f = fixture(repo = repo)
    assert(f.scan().created == 5)
    val net = f.byName("revenue_net_2")
    assert(net.source == MetricSources.ScanWidget && net.displayName == "Net")
    assert(net.evidence.exists(e => e.widgetIds == Seq(4L) && e.measure.contains("sales.orders.revenue_net")))
    assert(f.byName("revenue_net").source == MetricSources.Manual)
  }

  test("a ratio whose component cannot be created is skipped") {
    val repo = new InMemoryMetricRepository {
      override def create(m: Metric): Future[Long] =
        if (m.name == "count_orders_order_id") Future.exception(new IllegalStateException("boom"))
        else super.create(m)
    }
    val f = fixture(repo = repo)
    assert(f.scan().created == 3)
    assert(!f.metrics.exists(_.draftDefinition.exists(_.isInstanceOf[RatioDefinition])))
    assert(!f.metrics.exists(_.name == "aov"))
  }

  test("scan-created metrics remember the key they were created from") {
    val f = fixture()
    f.scan()
    assert(f.metrics.forall(_.scanKey.isDefined))
    val filtered = f.byName("sum_orders_amount_2")
    assert(filtered.scanKey.contains(ScanKey.of(filtered.draftDefinition.get)))
  }

  test("a deleted scan draft is not recreated, nor is a deleted scan ratio") {
    val f = fixture()
    f.scan()
    Await.result(f.metricService.delete(org, f.byName("sum_orders_amount_2").id, force = false))
    Await.result(f.metricService.delete(org, f.byName("aov").id, force = false))
    assert(f.scan().created == 0)
    assert(!f.metrics.exists(_.name == "sum_orders_amount_2"))
    assert(!f.metrics.exists(_.draftDefinition.exists(_.isInstanceOf[RatioDefinition])))
    assert(f.scan().created == 0)
  }

  test("a deleted ratio component is not recreated, and so neither is its ratio") {
    val f = fixture()
    f.scan()
    Await.result(f.metricService.delete(org, f.byName("count_orders_order_id").id, force = true))
    Await.result(f.metricService.delete(org, f.byName("aov").id, force = true))
    assert(f.scan().created == 0)
    assert(f.metrics.map(_.name).toSet == expectedNames -- Set("count_orders_order_id", "aov"))
  }

  test("an admin-edited scan draft is still matched through its origin key") {
    val f = fixture()
    f.scan()
    val net = f.byName("revenue_net")
    val edited = net.draftDefinition.get.asInstanceOf[SimpleDefinition].copy(filters = Seq(notCancelled))
    val updated = Await.result(f.metricService.update(org, "alice", net.id, UpdateMetricRequest(definition = Some(edited))))
    assert(updated.scanKey == net.scanKey)
    val report = f.scan()
    assert(report.created == 0)
    assert(!f.metrics.exists(_.name == "revenue_net_2"))
    assert(f.byName("revenue_net").evidence.exists(_.widgetIds == Seq(4L)))
    assert(f.byName("revenue_net").draftDefinition.contains(edited))
  }

  test("certifying a pending version that changed the definition does not make the scan recreate the original") {
    val f = fixture()
    f.scan()
    val count = f.byName("count_orders_order_id")
    Await.result(f.metricService.certify(org, "alice", Seq(count.id)))
    val changed = count.draftDefinition.get.asInstanceOf[SimpleDefinition].copy(filters = Seq(notCancelled))
    Await.result(f.metricService.update(org, "alice", count.id, UpdateMetricRequest(definition = Some(changed))))
    Await.result(f.metricService.certify(org, "alice", Seq(count.id)))
    assert(f.scan().created == 0)
    assert(!f.metrics.exists(_.name == "count_orders_order_id_2"))
  }

  test("a definition held only by an older version of a manual metric counts as held") {
    val repo = new InMemoryMetricRepository
    val countDef = SimpleDefinition("sales", "orders", ColumnRef("order_id"), "COUNT", Seq.empty, Some("created_at"))
    val f = fixture(repo = repo)
    val id = Await.result(repo.create(manual("orders_count", countDef)))
    Await.result(f.metricService.certify(org, "alice", Seq(id)))
    val changed = countDef.copy(filters = Seq(notCancelled))
    Await.result(f.metricService.update(org, "alice", id, UpdateMetricRequest(definition = Some(changed))))
    Await.result(f.metricService.certify(org, "alice", Seq(id)))
    assert(f.scan().created == 4)
    assert(!f.metrics.exists(_.name == "count_orders_order_id"))
  }

  test("one scan run reads each database schema once, health refresh included") {
    val client = new StubSchemaClient(
      org,
      Seq("sales", "crm"),
      db => Future.value(co.datainsider.schema.domain.DatabaseSchema(db, org, db, tables = if (db == "sales") Seq(orders) else Seq.empty))
    )
    val lookup = new SchemaClientLookup(client)
    val repo = new InMemoryMetricRepository
    val metricService = new MetricServiceImpl(repo, NoUsages, new MetricHealthCheckerImpl(repo, lookup))
    val service = new MetricScanServiceImpl(
      repo,
      lookup,
      new FakeDashboardRepository(allDashboards),
      new FakeDirectoryRepository,
      metricService,
      NoCardinality
    )
    assert(Await.result(service.scan(org, user)).created == 5)
    assert(client.databaseCalls.get == 1)
    assert(client.schemaCalls("sales") == 1 && client.schemaCalls("crm") == 1)

    // the next run reads again, once
    Await.result(service.scan(org, user))
    assert(client.databaseCalls.get == 2)
    assert(client.schemaCalls("sales") == 2 && client.schemaCalls("crm") == 2)
  }

  test("widgets of a dashboard in the trash are not harvested") {
    val f = fixture()
    f.directories.trashed = Set(200L)
    val report = f.scan()
    // only dashboard 100 is live: widget 1 (plain) and widget 2 (filtered)
    assert(report.skippedWidgets == 0)
    val widgetEvidence = f.metrics.flatMap(_.evidence)
    assert(widgetEvidence.flatMap(_.dashboardIds).toSet == Set(100L))
    assert(widgetEvidence.flatMap(_.widgetIds).toSet == Set(1L, 2L))
    val plain = f.metrics.find(_.draftDefinition.exists(d => CandidateKey.of(d) == CandidateKey.of(sumAmount))).get
    assert(plain.evidence.exists(e => e.widgetIds == Seq(1L) && e.widgetCount == 1 && e.dashboardIds == Seq(100L)))
    assert(f.byName("revenue_net").source == MetricSources.ScanMeasure)
  }
}
