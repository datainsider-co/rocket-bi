package co.datainsider.semantic.repository

import co.datainsider.bi.domain.query.{Equal, TableField}
import co.datainsider.bi.module.{TestBIClientModule, TestCommonModule, TestContainerModule, TestModule}
import co.datainsider.bi.client.JdbcClient
import co.datainsider.bi.util.ZConfig
import co.datainsider.bi.repository.{BIServiceSchemaManager, SchemaManager}
import co.datainsider.bi.util.Implicits.FutureEnhance
import co.datainsider.semantic.domain._
import com.twitter.inject.app.TestInjector
import com.google.inject.Key
import com.google.inject.name.Names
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

  test("list sorts by widget count, highest first, and metrics without evidence last") {
    def withWidgets(name: String, count: Option[Int]): Metric =
      newMetric(name).copy(evidence = count.map(MetricEvidence(_, Seq.empty, Seq.empty, None)))
    repo.create(withWidgets("wc_three", Some(3))).syncGet()
    repo.create(withWidgets("wc_none", None)).syncGet()
    repo.create(withWidgets("wc_twelve", Some(12))).syncGet()

    val page = repo.list(orgId, Set.empty, Some("wc_"), 0, 100, MetricSorts.WidgetCount).syncGet()
    assert(page.data.map(_.name) == Seq("wc_twelve", "wc_three", "wc_none"))

    val byName = repo.list(orgId, Set.empty, Some("wc_"), 0, 100).syncGet()
    assert(byName.data.map(_.name) == Seq("wc_none", "wc_three", "wc_twelve"))
  }

  test("getVersions loads versions by id and ignores unknown ids") {
    val id = repo.create(newMetric("many_versions")).syncGet()
    val v1 = repo.createVersion(MetricVersion(0L, id, definition("a"), "admin", 1000L)).syncGet()
    val v2 = repo.createVersion(MetricVersion(0L, id, definition("b"), "admin", 2000L)).syncGet()

    assert(repo.getVersions(Seq(v1, v2, -1L)).syncGet().map(_.id).toSet == Set(v1, v2))
    assert(repo.getVersions(Seq.empty).syncGet().isEmpty)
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

  test("evidence and broken reason round trip") {
    val evidence = MetricEvidence(3, Seq(1L, 2L, 3L), Seq(9L), None)
    val id = repo
      .create(newMetric("with_evidence").copy(evidence = Some(evidence), brokenReason = Some("table x missing")))
      .syncGet()
    val loaded = repo.get(orgId, id).syncGet().get
    assert(loaded.evidence.contains(evidence))
    assert(loaded.brokenReason.contains("table x missing"))

    assert(repo.update(loaded.copy(evidence = None, brokenReason = None)).syncGet())
    val cleared = repo.get(orgId, id).syncGet().get
    assert(cleared.evidence.isEmpty)
    assert(cleared.brokenReason.isEmpty)
  }

  test("listAll returns every status of the organization only") {
    val otherOrg = orgId + 100
    repo.create(newMetric("all_draft", status = "draft")).syncGet()
    repo.create(newMetric("all_cert", status = "certified")).syncGet()
    repo.create(newMetric("all_broken", status = "broken")).syncGet()
    repo.create(newMetric("all_other").copy(orgId = otherOrg)).syncGet()

    val names = repo.listAll(orgId).syncGet().map(_.name).toSet
    assert(Set("all_draft", "all_cert", "all_broken").subsetOf(names))
    assert(!names.contains("all_other"))
    assert(repo.listAll(otherOrg).syncGet().map(_.name) == Seq("all_other"))
  }

  test("ensureMetricTable adds evidence and broken_reason to a Part 1 table") {
    val client = injector.instance[JdbcClient](Names.named("mysql"))
    val dbName = ZConfig.getString("database_schema_testing.database.name")
    val tmp = "metric_upgrade_tmp"
    val fields = Set("id", "org_id", "name", "evidence", "broken_reason")
    val columns = () => {
      val buf = scala.collection.mutable.ArrayBuffer.empty[String]
      client.executeQuery(s"desc $dbName.$tmp")(rs => while (rs.next()) buf += rs.getString("Field"))
      buf.toSet
    }
    client.executeUpdate(s"drop table if exists $dbName.$tmp")
    try {
      client.executeUpdate(
        s"create table $dbName.$tmp(id BIGINT AUTO_INCREMENT PRIMARY KEY, org_id BIGINT NOT NULL, name VARCHAR(63) NOT NULL)"
      )
      assert(!columns().contains("evidence"))

      val manager = new BIServiceSchemaManager(client, dbName)
      assert(manager.ensureMetricTable(tmp, fields).syncGet())
      assert(columns().contains("evidence"))
      assert(columns().contains("broken_reason"))
      assert(manager.ensureMetricTable(tmp, fields).syncGet())
    } finally {
      client.executeUpdate(s"drop table if exists $dbName.$tmp")
    }
  }

  test("evidence ids are capped at 50 on create and update, keeping order") {
    val big = MetricEvidence(120, (1L to 120L), (1001L to 1120L), Some("sales.orders.amount"))
    val expected = big.copy(widgetIds = (1L to 50L), dashboardIds = (1001L to 1050L))

    val id = repo.create(newMetric("capped").copy(evidence = Some(big))).syncGet()
    assert(repo.get(orgId, id).syncGet().get.evidence.contains(expected))

    repo.update(repo.get(orgId, id).syncGet().get.copy(evidence = None)).syncGet()
    repo.update(repo.get(orgId, id).syncGet().get.copy(evidence = Some(big))).syncGet()
    assert(repo.get(orgId, id).syncGet().get.evidence.contains(expected))
  }

  test("ensureMetricTable adds only the missing column of a partly upgraded table") {
    val client = injector.instance[JdbcClient](Names.named("mysql"))
    val dbName = ZConfig.getString("database_schema_testing.database.name")
    val tmp = "metric_partial_upgrade_tmp"
    val columns = () => {
      val buf = scala.collection.mutable.ArrayBuffer.empty[String]
      client.executeQuery(s"desc $dbName.$tmp")(rs => while (rs.next()) buf += rs.getString("Field"))
      buf.toSet
    }
    client.executeUpdate(s"drop table if exists $dbName.$tmp")
    try {
      client.executeUpdate(
        s"create table $dbName.$tmp(id BIGINT AUTO_INCREMENT PRIMARY KEY, org_id BIGINT NOT NULL, evidence TEXT NULL)"
      )
      assert(!columns().contains("broken_reason"))
      val manager = new BIServiceSchemaManager(client, dbName)
      assert(manager.ensureMetricTable(tmp, Set("id", "org_id", "evidence", "broken_reason")).syncGet())
      assert(columns().contains("broken_reason"))
    } finally {
      client.executeUpdate(s"drop table if exists $dbName.$tmp")
    }
  }

  test("updateHealth writes only status and broken_reason, and only for the expected status") {
    val id = await(repo.create(newMetric("health_target", status = "certified").copy(updatedBy = "alice")))
    assert(await(repo.updateHealth(orgId, id, "broken", Some("table gone"), "certified")))
    val broken = await(repo.get(orgId, id)).get
    assert(broken.status == "broken" && broken.brokenReason.contains("table gone"))
    assert(broken.updatedBy == "alice" && broken.updatedAt == 1000L && broken.displayName == "Display health_target")

    // status no longer matches: nothing changes
    assert(!await(repo.updateHealth(orgId, id, "certified", None, "certified")))
    assert(await(repo.get(orgId, id)).get.status == "broken")
    // another organization cannot touch it
    assert(!await(repo.updateHealth(orgId + 1, id, "certified", None, "broken")))

    assert(await(repo.updateHealth(orgId, id, "certified", None, "broken")))
    val back = await(repo.get(orgId, id)).get
    assert(back.status == "certified" && back.brokenReason.isEmpty)
  }

  test("updateEvidence writes only evidence, truncated, scoped to the organization") {
    val id = await(repo.create(newMetric("evidence_target").copy(updatedBy = "alice", userModified = true)))
    val evidence = MetricEvidence(60, (1L to 60L), (1L to 3L), Some("sales.orders.revenue"))
    assert(!await(repo.updateEvidence(orgId + 1, id, evidence)))
    assert(await(repo.updateEvidence(orgId, id, evidence)))
    val m = await(repo.get(orgId, id)).get
    assert(m.evidence.contains(MetricEvidence.truncated(evidence)))
    assert(m.updatedBy == "alice" && m.updatedAt == 1000L && m.userModified && m.description == "desc")
  }

  test("scan_key is written on create, kept by update and dismissed on delete") {
    val id = await(repo.create(newMetric("scan_keyed").copy(source = "scan_widget", scanKey = Some("k" * 64))))
    val created = await(repo.get(orgId, id)).get
    assert(created.scanKey.contains("k" * 64))

    assert(await(repo.update(created.copy(displayName = "Edited", scanKey = None))))
    val edited = await(repo.get(orgId, id)).get
    assert(edited.displayName == "Edited" && edited.scanKey.contains("k" * 64))

    assert(!await(repo.listDismissedScanKeys(orgId)).contains("k" * 64))
    assert(await(repo.delete(orgId, id)))
    assert(await(repo.listDismissedScanKeys(orgId)).contains("k" * 64))
    assert(!await(repo.listDismissedScanKeys(orgId + 1)).contains("k" * 64))

    // deleting a second metric with the same key is fine; a metric made by hand dismisses nothing
    val again = await(repo.create(newMetric("scan_keyed").copy(scanKey = Some("k" * 64))))
    assert(await(repo.delete(orgId, again)))
    val before = await(repo.listDismissedScanKeys(orgId))
    val manual = await(repo.create(newMetric("hand_made")))
    assert(await(repo.delete(orgId, manual)))
    assert(await(repo.listDismissedScanKeys(orgId)) == before)
  }

  test("ensureMetricTable adds scan_key to a table created before it existed") {
    val client = injector.instance[JdbcClient](Names.named("mysql"))
    val dbName = ZConfig.getString("database_schema_testing.database.name")
    val tmp = "metric_scan_key_upgrade_tmp"
    val columns = () => {
      val buf = scala.collection.mutable.ArrayBuffer.empty[String]
      client.executeQuery(s"desc $dbName.$tmp")(rs => while (rs.next()) buf += rs.getString("Field"))
      buf.toSet
    }
    client.executeUpdate(s"drop table if exists $dbName.$tmp")
    try {
      client.executeUpdate(
        s"create table $dbName.$tmp(id BIGINT AUTO_INCREMENT PRIMARY KEY, evidence TEXT NULL, broken_reason TEXT NULL)"
      )
      val manager = new BIServiceSchemaManager(client, dbName)
      assert(manager.ensureMetricTable(tmp, Set("id", "evidence", "broken_reason", "scan_key")).syncGet())
      assert(columns().contains("scan_key"))
    } finally {
      client.executeUpdate(s"drop table if exists $dbName.$tmp")
    }
  }
}
