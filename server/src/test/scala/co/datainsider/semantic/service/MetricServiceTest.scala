package co.datainsider.semantic.service

import co.datainsider.common.client.exception.{BadRequestError, NotFoundError}
import co.datainsider.semantic.controller.request.{CreateMetricRequest, UpdateMetricRequest}
import co.datainsider.bi.domain.query.{And, Equal, TableField}
import co.datainsider.semantic.domain._
import co.datainsider.bi.domain.RelationshipInfo
import co.datainsider.bi.service.RelationshipService
import co.datainsider.schema.client.MockSchemaClientService
import com.twitter.util.{Await, Duration, Future, FuturePool}
import co.datainsider.schema.domain.TableSchema
import co.datainsider.schema.domain.column.DoubleColumn
import org.scalatest.FunSuite

class MetricServiceTest extends FunSuite {
  private val org = 1L

  private class StubFinder(var usages: Seq[MetricUsage] = Seq.empty) extends MetricUsageFinder {
    override def find(orgId: Long, metricId: Long): Future[Seq[MetricUsage]] = Future.value(usages)
  }

  private def simple(column: String = "amount"): SimpleDefinition =
    SimpleDefinition("db", "orders", ColumnRef(column), "SUM", Seq.empty, None)

  private def req(name: String = "revenue", definition: MetricDefinition = simple()) =
    CreateMetricRequest(name = name, displayName = "Revenue", definition = definition)

  private def fixture(finder: StubFinder = new StubFinder()) = {
    val repo = new InMemoryMetricRepository
    (repo, new MetricServiceImpl(repo, finder, AlwaysHealthy))
  }

  private def ordersTable(columns: String*) =
    TableSchema("orders", "db", org, "Orders", columns.map(c => DoubleColumn(c, c)))

  /** A service whose health checker reads a mutable schema. */
  private def healthFixture(tables: TableSchema*) = {
    val repo = new InMemoryMetricRepository
    val schema = new InMemorySchemaLookup(tables)
    (repo, schema, new MetricServiceImpl(repo, new StubFinder(), new MetricHealthCheckerImpl(repo, schema)))
  }

  private def await[T](f: Future[T]): T = Await.result(f)

  private def failure(f: Future[_]): Throwable = intercept[Throwable](Await.result(f))

  test("create makes a draft with its definition in draftDefinition") {
    val (_, svc) = fixture()
    val m = await(svc.create(org, "u", req()))
    assert(m.status == "draft")
    assert(m.draftDefinition.exists(d => d == simple()))
    assert(m.publishedVersionId.isEmpty && m.pendingVersionId.isEmpty)
  }

  test("create rejects invalid definitions, names, directions, grains and duplicates") {
    val (_, svc) = fixture()
    val bad = failure(svc.create(org, "u", req(definition = simple().copy(aggregation = "MEDIAN"))))
    assert(bad.isInstanceOf[BadRequestError] && bad.getMessage.contains("MEDIAN"))
    assert(failure(svc.create(org, "u", req(name = "Bad Name"))).isInstanceOf[BadRequestError])
    assert(failure(svc.create(org, "u", req().copy(direction = "sideways"))).isInstanceOf[BadRequestError])
    val grain = req().copy(targets = Seq(MetricTarget("decade", 1, None, None)))
    assert(failure(svc.create(org, "u", grain)).isInstanceOf[BadRequestError])
    await(svc.create(org, "u", req()))
    val dup = failure(svc.create(org, "u", req()))
    assert(dup.isInstanceOf[BadRequestError] && dup.getMessage.contains("revenue"))
  }

  test("certify a draft creates the published version and clears the draft") {
    val (repo, svc) = fixture()
    val m = await(svc.create(org, "u", req()))
    val Seq(c) = await(svc.certify(org, "admin", Seq(m.id)))
    assert(c.status == "certified" && c.certifiedBy.contains("admin"))
    assert(c.draftDefinition.isEmpty && c.pendingVersionId.isEmpty)
    val version = await(repo.getVersion(c.publishedVersionId.get)).get
    assert(version.metricId == m.id && version.definition == simple())
  }

  test("editing a certified definition creates a pending version and keeps serving the published one") {
    val (_, svc) = fixture()
    val m = await(svc.create(org, "u", req()))
    val published = await(svc.certify(org, "admin", Seq(m.id))).head
    val edited = await(svc.update(org, "u", m.id, UpdateMetricRequest(definition = Some(simple("net")))))
    assert(edited.status == "certified")
    assert(edited.publishedVersionId == published.publishedVersionId)
    assert(edited.pendingVersionId.isDefined)
    assert(await(svc.effectiveDefinition(org, m.id))._2 == simple())
  }

  test("certify again promotes the pending version") {
    val (_, svc) = fixture()
    val m = await(svc.create(org, "u", req()))
    await(svc.certify(org, "admin", Seq(m.id)))
    val pending = await(svc.update(org, "u", m.id, UpdateMetricRequest(definition = Some(simple("net"))))).pendingVersionId
    val c = await(svc.certify(org, "admin", Seq(m.id))).head
    assert(c.publishedVersionId == pending && c.pendingVersionId.isEmpty)
    assert(await(svc.effectiveDefinition(org, m.id))._2 == simple("net"))
  }

  test("an unchanged definition does not create a pending version, even with Array-based conditions") {
    val (_, svc) = fixture()
    def withAnd = simple().copy(filters = Seq(And(Array(Equal(TableField("db", "orders", "status", "String"), "paid")))))
    val m = await(svc.create(org, "u", req(definition = withAnd)))
    await(svc.certify(org, "admin", Seq(m.id)))
    val same = await(svc.update(org, "u", m.id, UpdateMetricRequest(definition = Some(withAnd))))
    assert(same.pendingVersionId.isEmpty)
  }

  test("editing metadata or targets of a certified metric applies immediately without a pending version") {
    val (_, svc) = fixture()
    val m = await(svc.create(org, "u", req()))
    await(svc.certify(org, "admin", Seq(m.id)))
    val target = MetricTarget("month", 100, None, None)
    val e = await(svc.update(org, "u", m.id, UpdateMetricRequest(displayName = Some("Net revenue"), targets = Some(Seq(target)))))
    assert(e.pendingVersionId.isEmpty && e.displayName == "Net revenue" && e.targets == Seq(target))
    assert(e.description == m.description)
  }

  test("editing a draft replaces draftDefinition") {
    val (_, svc) = fixture()
    val m = await(svc.create(org, "u", req()))
    val e = await(svc.update(org, "u", m.id, UpdateMetricRequest(definition = Some(simple("net")))))
    assert(e.draftDefinition.contains(simple("net")) && e.pendingVersionId.isEmpty)
  }

  test("discardPending drops the pending version") {
    val (_, svc) = fixture()
    val m = await(svc.create(org, "u", req()))
    await(svc.certify(org, "admin", Seq(m.id)))
    await(svc.update(org, "u", m.id, UpdateMetricRequest(definition = Some(simple("net")))))
    val d = await(svc.discardPending(org, m.id))
    assert(d.pendingVersionId.isEmpty && d.publishedVersionId.isDefined)
  }

  test("certify with nothing to certify fails") {
    val (_, svc) = fixture()
    val m = await(svc.create(org, "u", req()))
    await(svc.certify(org, "admin", Seq(m.id)))
    assert(failure(svc.certify(org, "admin", Seq(m.id))).isInstanceOf[BadRequestError])
  }

  test("delete is refused while widgets use the metric unless forced") {
    val usages = Seq(MetricUsage(1, "d", 1, "w1"), MetricUsage(1, "d", 2, "w2"))
    val (_, svc) = fixture(new StubFinder(usages))
    val m = await(svc.create(org, "u", req()))
    val err = failure(svc.delete(org, m.id, force = false))
    assert(err.isInstanceOf[BadRequestError] && err.getMessage.contains("2"))
    assert(await(svc.delete(org, m.id, force = true)))
    assert(failure(svc.get(org, m.id)).isInstanceOf[NotFoundError])
  }

  test("a metric of another org is not found and its versions are not reachable") {
    val (_, svc) = fixture()
    val m = await(svc.create(org, "u", req()))
    await(svc.certify(org, "admin", Seq(m.id)))
    assert(failure(svc.get(2L, m.id)).isInstanceOf[NotFoundError])
    assert(failure(svc.effectiveDefinition(2L, m.id)).isInstanceOf[NotFoundError])
    assert(failure(svc.update(2L, "u", m.id, UpdateMetricRequest(displayName = Some("x")))).isInstanceOf[NotFoundError])
    assert(failure(svc.certify(2L, "u", Seq(m.id))).isInstanceOf[NotFoundError])
    assert(failure(svc.discardPending(2L, m.id)).isInstanceOf[NotFoundError])
    assert(failure(svc.delete(2L, m.id, force = true)).isInstanceOf[NotFoundError])
  }

  test("ratio metrics resolve their components within the org") {
    val (_, svc) = fixture()
    val a = await(svc.create(org, "u", req("a")))
    val b = await(svc.create(org, "u", req("b")))
    val ratio = await(svc.create(org, "u", req("r", RatioDefinition(a.id, b.id))))
    assert(ratio.status == "draft")
    val err = failure(svc.create(2L, "u", req("r", RatioDefinition(a.id, b.id))))
    assert(err.isInstanceOf[BadRequestError])
  }

  test("effectiveDefinition of a broken metric names the metric") {
    val (repo, svc) = fixture()
    val m = await(svc.create(org, "u", req()))
    await(repo.update(m.copy(status = "broken")))
    val err = failure(svc.effectiveDefinition(org, m.id))
    assert(err.getMessage.contains("revenue"))
  }

  test("reverting to the published definition drops the pending version") {
    val (_, svc) = fixture()
    val m = await(svc.create(org, "u", req()))
    await(svc.certify(org, "admin", Seq(m.id)))
    await(svc.update(org, "u", m.id, UpdateMetricRequest(definition = Some(simple("net")))))
    val reverted = await(svc.update(org, "u", m.id, UpdateMetricRequest(definition = Some(simple()))))
    assert(reverted.pendingVersionId.isEmpty && reverted.publishedVersionId.isDefined)
  }

  test("editing pending twice replaces the first pending; superseded rows stay as version history") {
    val (repo, svc) = fixture()
    val m = await(svc.create(org, "u", req()))
    val published = await(svc.certify(org, "admin", Seq(m.id))).head
    val first = await(svc.update(org, "u", m.id, UpdateMetricRequest(definition = Some(simple("a"))))).pendingVersionId
    val second = await(svc.update(org, "u", m.id, UpdateMetricRequest(definition = Some(simple("b")))))
    assert(second.pendingVersionId.isDefined && second.pendingVersionId != first)
    assert(second.publishedVersionId == published.publishedVersionId)
    assert(await(svc.effectiveDefinition(org, m.id))._2 == simple())
    val history = await(repo.listVersions(m.id)).map(_.definition)
    assert(history == Seq(simple(), simple("a"), simple("b")))
    val again = await(svc.update(org, "u", m.id, UpdateMetricRequest(definition = Some(simple("b")))))
    assert(again.pendingVersionId == second.pendingVersionId)
  }

  test("ratio components must be simple: self reference and ratio of ratios are rejected") {
    val (_, svc) = fixture()
    val a = await(svc.create(org, "u", req("a")))
    val b = await(svc.create(org, "u", req("b")))
    val r = await(svc.create(org, "u", req("r", RatioDefinition(a.id, b.id))))
    val self = failure(svc.update(org, "u", r.id, UpdateMetricRequest(definition = Some(RatioDefinition(r.id, b.id)))))
    assert(self.isInstanceOf[BadRequestError] && self.getMessage.contains("simple"))
    val nested = failure(svc.create(org, "u", req("rr", RatioDefinition(r.id, b.id))))
    assert(nested.isInstanceOf[BadRequestError] && nested.getMessage.contains("simple"))
  }

  test("a broken component is rejected; a never-certified draft component is allowed") {
    val (repo, svc) = fixture()
    val a = await(svc.create(org, "u", req("a")))
    val b = await(svc.create(org, "u", req("b")))
    assert(await(svc.create(org, "u", req("ok", RatioDefinition(a.id, b.id)))).status == "draft")
    await(repo.update(await(svc.get(org, b.id)).copy(status = "broken")))
    val err = failure(svc.create(org, "u", req("bad", RatioDefinition(a.id, b.id))))
    assert(err.isInstanceOf[BadRequestError] && err.getMessage.contains(s"${b.id}"))
  }

  test("failures other than not found / bad request while resolving a component propagate") {
    class FailingRepo extends InMemoryMetricRepository {
      override def get(orgId: Long, id: Long) =
        if (id == 99) Future.exception(new IllegalStateException("db down")) else super.get(orgId, id)
    }
    val svc = new MetricServiceImpl(new FailingRepo, new StubFinder(), AlwaysHealthy)
    val a = await(svc.create(org, "u", req("a")))
    assert(failure(svc.create(org, "u", req("r", RatioDefinition(a.id, 99)))).isInstanceOf[IllegalStateException])
  }
  test("a certified simple metric cannot be edited into a ratio of itself") {
    val (_, svc) = fixture()
    val a = await(svc.create(org, "u", req("a")))
    val b = await(svc.create(org, "u", req("b")))
    await(svc.certify(org, "admin", Seq(a.id, b.id)))
    val err = failure(svc.update(org, "u", a.id, UpdateMetricRequest(definition = Some(RatioDefinition(a.id, b.id)))))
    assert(err.isInstanceOf[BadRequestError] && err.getMessage.contains("itself"))
  }

  test("a batch certify that would make ratios of each other is rejected and certifies nothing") {
    val (_, svc) = fixture()
    val Seq(a, b, c) = Seq("a", "b", "c").map(n => await(svc.create(org, "u", req(n))))
    await(svc.certify(org, "admin", Seq(a.id, b.id, c.id)))
    await(svc.update(org, "u", a.id, UpdateMetricRequest(definition = Some(RatioDefinition(b.id, c.id)))))
    await(svc.update(org, "u", b.id, UpdateMetricRequest(definition = Some(RatioDefinition(a.id, c.id)))))

    val err = failure(svc.certify(org, "admin", Seq(a.id, b.id)))

    assert(err.isInstanceOf[BadRequestError] && err.getMessage.contains("simple"))
    assert(await(svc.effectiveDefinition(org, a.id))._2 == simple())
    assert(await(svc.effectiveDefinition(org, b.id))._2 == simple())
  }

  test("a batch certify may certify a ratio together with its components") {
    val (_, svc) = fixture()
    val a = await(svc.create(org, "u", req("a")))
    val b = await(svc.create(org, "u", req("b")))
    val r = await(svc.create(org, "u", req("r", RatioDefinition(a.id, b.id))))
    assert(await(svc.certify(org, "admin", Seq(r.id, a.id, b.id, a.id))).map(_.id) == Seq(r.id, a.id, b.id))
  }

  test("the catalog terminates on ratio metrics that reference each other") {
    val (repo, svc) = fixture()
    val Seq(a, b, c) = Seq("a", "b", "c").map(n => await(svc.create(org, "u", req(n))))
    await(svc.certify(org, "admin", Seq(a.id, b.id, c.id)))
    // Written straight to the repository: the service refuses to build this cycle.
    def publish(m: Metric, d: MetricDefinition): Unit = {
      val versionId = await(repo.createVersion(MetricVersion(0, m.id, d, "u", 0)))
      await(repo.update(await(svc.get(org, m.id)).copy(publishedVersionId = Some(versionId))))
    }
    publish(a, RatioDefinition(b.id, c.id))
    publish(b, RatioDefinition(a.id, c.id))
    publish(c, RatioDefinition(c.id, c.id))
    val relationships = new RelationshipService {
      override def getGlobal(orgId: Long) = Future.value(RelationshipInfo(Seq.empty, Seq.empty))
      override def createOrUpdateGlobal(orgId: Long, info: RelationshipInfo) = Future.True
      override def deleteGlobal(orgId: Long) = Future.True
      override def get(orgId: Long, dashboardId: Long) = getGlobal(orgId)
      override def createOrUpdate(orgId: Long, dashboardId: Long, info: RelationshipInfo) = Future.True
      override def delete(orgId: Long, dashboardId: Long) = Future.True
      override def cleanup(orgId: Long) = Future.True
    }
    val catalog = new SemanticCatalogServiceImpl(svc, relationships, MockSchemaClientService(), new InMemoryColumnSemanticRepository)

    val pool = FuturePool.unboundedPool
    val result = Await.result(pool(catalog.catalog(org)).flatten, Duration.fromSeconds(10))

    assert(result.map(m => m.name -> m.tables).toMap == Map("a" -> Seq.empty, "b" -> Seq.empty, "c" -> Seq.empty))
  }

  test("deleting a component of a ratio is refused unless forced, naming the ratio") {
    val (_, svc) = fixture()
    val a = await(svc.create(org, "u", req("a")))
    val b = await(svc.create(org, "u", req("b")))
    val c = await(svc.create(org, "u", req("c")))
    await(svc.create(org, "u", req("draft_ratio", RatioDefinition(a.id, b.id))))
    val published = await(svc.create(org, "u", req("published_ratio", RatioDefinition(b.id, a.id))))
    await(svc.certify(org, "admin", Seq(published.id)))
    val pending = await(svc.create(org, "u", req("pending_ratio", RatioDefinition(b.id, c.id))))
    await(svc.certify(org, "admin", Seq(pending.id)))
    await(svc.update(org, "u", pending.id, UpdateMetricRequest(definition = Some(RatioDefinition(c.id, a.id)))))

    val err = failure(svc.delete(org, a.id, force = false))

    assert(err.isInstanceOf[BadRequestError])
    Seq("draft_ratio", "published_ratio", "pending_ratio").foreach(n => assert(err.getMessage.contains(n), n))
    assert(await(svc.get(org, a.id)).id == a.id)
    assert(await(svc.delete(org, a.id, force = true)))
  }

  test("a certified metric goes broken when its table disappears and recovers with its published version") {
    val (_, schema, svc) = healthFixture(ordersTable("amount"))
    val m = await(svc.create(org, "u", req()))
    val Seq(c) = await(svc.certify(org, "admin", Seq(m.id)))
    val version = c.publishedVersionId
    assert(version.isDefined)

    schema.tables = Seq.empty
    val broken = await(svc.refreshHealth(org, m.id))
    assert(broken.status == "broken" && broken.brokenReason.isDefined && broken.publishedVersionId == version)

    schema.tables = Seq(ordersTable("amount"))
    val back = await(svc.refreshHealth(org, m.id))
    assert(back.status == "certified" && back.brokenReason.isEmpty && back.publishedVersionId == version)
  }

  test("a broken draft recovers to draft") {
    val (_, schema, svc) = healthFixture(ordersTable("amount"))
    val m = await(svc.create(org, "u", req()))
    schema.tables = Seq.empty
    assert(await(svc.refreshHealth(org, m.id)).status == "broken")
    schema.tables = Seq(ordersTable("amount"))
    assert(await(svc.refreshHealth(org, m.id)).status == "draft")
  }

  test("refreshHealth does not touch updatedBy, updatedAt or userModified") {
    val (_, schema, svc) = healthFixture(ordersTable("amount"))
    val m = await(svc.create(org, "someone", req()))
    schema.tables = Seq.empty
    val broken = await(svc.refreshHealth(org, m.id))
    assert(broken.updatedBy == m.updatedBy && broken.updatedAt == m.updatedAt && broken.userModified == m.userModified)
  }

  test("certify rejects an unhealthy definition and certifies nothing in the batch") {
    val (_, _, svc) = healthFixture(ordersTable("amount"))
    val good = await(svc.create(org, "u", req("good")))
    val bad = await(svc.create(org, "u", req("bad", simple("discount"))))
    val err = failure(svc.certify(org, "admin", Seq(good.id, bad.id)))
    assert(err.isInstanceOf[BadRequestError] && err.getMessage.contains("discount"))
    assert(await(svc.get(org, good.id)).status == "draft")
    assert(await(svc.get(org, bad.id)).status == "draft")
  }

  test("effectiveDefinition of a broken metric explains why") {
    val (_, schema, svc) = healthFixture(ordersTable("amount"))
    val m = await(svc.create(org, "u", req()))
    schema.tables = Seq.empty
    await(svc.refreshHealth(org, m.id))
    val err = failure(svc.effectiveDefinition(org, m.id))
    assert(err.isInstanceOf[BadRequestError] && err.getMessage.contains("table db.orders not found"))
  }

  test("updating a broken metric re-checks its health") {
    val (_, schema, svc) = healthFixture(ordersTable("amount"))
    val m = await(svc.create(org, "u", req()))
    schema.tables = Seq.empty
    await(svc.refreshHealth(org, m.id))
    schema.tables = Seq(ordersTable("amount"))
    val updated = await(svc.update(org, "u", m.id, UpdateMetricRequest(displayName = Some("Rev"))))
    assert(updated.status == "draft" && updated.brokenReason.isEmpty)
  }

  test("create rejects a column name the SQL renderer cannot write") {
    val (repo, svc) = fixture()
    val bad = failure(svc.create(org, "u", req(definition = simple("doanh số"))))
    assert(bad.isInstanceOf[BadRequestError] && bad.getMessage.contains("doanh số"))
    assert(await(repo.listAll(org)).isEmpty)
  }

  test("listItems gives each metric its effective definition and its pending one") {
    val (repo, svc) = fixture()
    val draft = await(svc.create(org, "u", req("draft_metric", simple("amount"))))
    val certified = await(svc.create(org, "u", req("certified_metric", simple("amount"))))
    await(svc.certify(org, "admin", Seq(certified.id)))
    await(svc.update(org, "u", certified.id, UpdateMetricRequest(definition = Some(simple("cost")))))

    val page = await(svc.listItems(org, Set.empty, None, 0, 10, MetricSorts.Name))
    val byName = page.data.map(i => i.metric.name -> i).toMap
    assert(page.total == 2)
    assert(byName("draft_metric").definition.contains(simple("amount")))
    assert(byName("draft_metric").pendingDefinition.isEmpty)
    assert(byName("certified_metric").definition.contains(simple("amount")))
    assert(byName("certified_metric").pendingDefinition.contains(simple("cost")))
    assert(await(repo.getVersions(Seq.empty)).isEmpty)
  }

  test("listItems keeps the definition of a broken metric") {
    val (_, schema, svc) = healthFixture(ordersTable("amount"))
    val m = await(svc.create(org, "u", req()))
    schema.tables = Seq.empty
    await(svc.refreshHealth(org, m.id))

    val item = await(svc.listItems(org, Set.empty, None, 0, 10, MetricSorts.Name)).data.head
    assert(item.metric.status == "broken")
    assert(item.definition.contains(simple()))
  }

  test("ratiosUsing lists the ratios over a metric, in the same org only") {
    val (_, svc) = fixture()
    val a = await(svc.create(org, "u", req("a")))
    val b = await(svc.create(org, "u", req("b")))
    val ratio = await(svc.create(org, "u", req("r", RatioDefinition(a.id, b.id))))
    assert(await(svc.ratiosUsing(org, a.id)).map(_.id) == Seq(ratio.id))
    assert(await(svc.ratiosUsing(org, b.id)).map(_.id) == Seq(ratio.id))
    assert(await(svc.ratiosUsing(org, ratio.id)).isEmpty)
  }
}
