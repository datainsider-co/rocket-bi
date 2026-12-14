package co.datainsider.semantic.repository

import co.datainsider.bi.domain.query.{Equal, TableField}
import co.datainsider.bi.module.{TestBIClientModule, TestCommonModule, TestContainerModule, TestModule}
import co.datainsider.bi.repository.SchemaManager
import co.datainsider.bi.util.Implicits.FutureEnhance
import co.datainsider.semantic.domain._
import com.twitter.inject.app.TestInjector
import com.twitter.inject.{Injector, IntegrationTest}

class MetricRepositoryTest extends IntegrationTest {
  override protected def injector: Injector =
    TestInjector(TestModule, TestBIClientModule, TestContainerModule, TestCommonModule).newInstance()

  private val repo = injector.instance[MetricRepository]

  override def beforeAll(): Unit = {
    val schemaManager = injector.instance[SchemaManager]
    await(schemaManager.ensureSchema())
  }

  private val orgId = 9001L

  private def definition(value: String = "paid"): SimpleDefinition =
    SimpleDefinition(
      dbName = "sales",
      tblName = "orders",
      measure = ColumnRef("amount"),
      aggregation = "SUM",
      filters = Seq(Equal(TableField("sales", "orders", "status", "String"), value)),
      timeField = Some("created_at")
    )

  private def newMetric(name: String, status: String = "draft", synonyms: Seq[String] = Seq.empty): Metric =
    Metric(
      id = 0L,
      orgId = orgId,
      name = name,
      displayName = s"Display $name",
      description = "desc",
      synonyms = synonyms,
      format = Some("#,##0"),
      direction = "up_is_good",
      status = status,
      publishedVersionId = None,
      pendingVersionId = None,
      draftDefinition = Some(definition()),
      targets = Seq.empty,
      source = "manual",
      userModified = false,
      certifiedBy = None,
      certifiedAt = None,
      updatedBy = "admin",
      updatedAt = 1000L
    )

  test("create then get by id and by name") {
    val id = repo.create(newMetric("revenue")).syncGet()
    assert(id > 0)

    val byId = repo.get(orgId, id).syncGet().get
    assert(byId == newMetric("revenue").copy(id = id))

    val byName = repo.getByName(orgId, "revenue").syncGet()
    assert(byName.map(_.id).contains(id))
    assert(repo.get(orgId + 1, id).syncGet().isEmpty)
    assert(repo.getByName(orgId, "missing").syncGet().isEmpty)
  }

  test("create duplicate (org_id, name) fails") {
    repo.create(newMetric("dup")).syncGet()
    assertThrows[Exception] {
      repo.create(newMetric("dup")).syncGet()
    }
  }

  test("list filters by status") {
    repo.create(newMetric("cert_a", status = "certified")).syncGet()
    repo.create(newMetric("cert_b", status = "certified")).syncGet()

    val page = repo.list(orgId, Set("certified"), None, 0, 100).syncGet()
    assert(page.data.nonEmpty)
    assert(page.data.forall(_.status == "certified"))
    assert(page.total == page.data.size)
    assert(page.data.map(_.name).toSet.contains("cert_a"))
    assert(!page.data.exists(_.name == "dup"))

    val paged = repo.list(orgId, Set("certified"), None, 0, 1).syncGet()
    assert(paged.data.size == 1)
    assert(paged.total == page.total)
  }

  test("list keyword matches name, display_name and synonyms") {
    repo.create(newMetric("gross_merch", synonyms = Seq("GMV", "gross sales"))).syncGet()

    val bySynonym = repo.list(orgId, Set.empty, Some("GMV"), 0, 100).syncGet()
    assert(bySynonym.data.map(_.name) == Seq("gross_merch"))

    val byName = repo.list(orgId, Set.empty, Some("gross_mer"), 0, 100).syncGet()
    assert(byName.data.exists(_.name == "gross_merch"))

    val byDisplay = repo.list(orgId, Set.empty, Some("Display gross"), 0, 100).syncGet()
    assert(byDisplay.data.exists(_.name == "gross_merch"))
  }

  test("update and delete") {
    val id = repo.create(newMetric("to_update")).syncGet()
    val updated = newMetric("to_update").copy(
      id = id,
      displayName = "Changed",
      status = "certified",
      publishedVersionId = Some(5L),
      certifiedBy = Some("admin"),
      certifiedAt = Some(2000L),
      draftDefinition = None
    )
    assert(repo.update(updated).syncGet())
    assert(repo.get(orgId, id).syncGet().contains(updated))

    assert(repo.delete(orgId, id).syncGet())
    assert(repo.get(orgId, id).syncGet().isEmpty)
  }

  test("versions are listed by created_at ascending") {
    val id = repo.create(newMetric("versioned")).syncGet()
    val v2 = repo.createVersion(MetricVersion(0L, id, definition("b"), "admin", 2000L)).syncGet()
    val v1 = repo.createVersion(MetricVersion(0L, id, definition("a"), "admin", 1000L)).syncGet()

    val versions = repo.listVersions(id).syncGet()
    assert(versions.map(_.id) == Seq(v1, v2))
    assert(versions.map(_.createdAt) == Seq(1000L, 2000L))
    assert(repo.getVersion(v1).syncGet().contains(MetricVersion(v1, id, definition("a"), "admin", 1000L)))
    assert(repo.getVersion(-1L).syncGet().isEmpty)
  }

  test("replaceTargets replaces and is visible via get") {
    val id = repo.create(newMetric("targeted")).syncGet()
    val first = Seq(MetricTarget("month", 100.0, Some("2026-01-01"), None))
    assert(repo.replaceTargets(id, first).syncGet())
    assert(repo.get(orgId, id).syncGet().get.targets == first)

    val second = Seq(
      MetricTarget("quarter", 300.5, Some("2026-01-01"), Some("2026-03-31")),
      MetricTarget("year", 1200.0, None, None)
    )
    assert(repo.replaceTargets(id, second).syncGet())
    assert(repo.get(orgId, id).syncGet().get.targets == second)

    assert(repo.replaceTargets(id, Seq.empty).syncGet())
    assert(repo.get(orgId, id).syncGet().get.targets.isEmpty)
  }

  test("delete removes targets and versions of the metric") {
    val id = repo.create(newMetric("cascade")).syncGet()
    repo.createVersion(MetricVersion(0L, id, definition(), "admin", 1L)).syncGet()
    repo.replaceTargets(id, Seq(MetricTarget("day", 1.0, None, None))).syncGet()

    assert(repo.delete(orgId, id).syncGet())
    assert(repo.listVersions(id).syncGet().isEmpty)
  }
}
