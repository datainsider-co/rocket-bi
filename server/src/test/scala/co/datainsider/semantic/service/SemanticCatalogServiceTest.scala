package co.datainsider.semantic.service

import co.datainsider.bi.domain.RelationshipInfo
import co.datainsider.bi.service.RelationshipService
import co.datainsider.schema.client.MockSchemaClientService
import co.datainsider.semantic.controller.request.CreateMetricRequest
import co.datainsider.semantic.domain.{ColumnRef, ColumnSemantic, MetricTarget, SimpleDefinition}
import com.twitter.util.{Await, Future}
import org.scalatest.FunSuite

class SemanticCatalogServiceTest extends FunSuite {
  private val org = 1L

  private val relationships = new RelationshipService {
    override def getGlobal(orgId: Long) = Future.value(RelationshipInfo(Seq.empty, Seq.empty))
    override def createOrUpdateGlobal(orgId: Long, info: RelationshipInfo) = Future.True
    override def deleteGlobal(orgId: Long) = Future.True
    override def get(orgId: Long, dashboardId: Long) = getGlobal(orgId)
    override def createOrUpdate(orgId: Long, dashboardId: Long, info: RelationshipInfo) = Future.True
    override def delete(orgId: Long, dashboardId: Long) = Future.True
    override def cleanup(orgId: Long) = Future.True
  }

  // MockSchemaClientService.getTable always answers with the marketing table, whatever table is asked for.
  private val db = "1001_database1"
  private val tbl = "operation"

  private def column(name: String, hidden: Boolean = false, displayName: Option[String] = None, description: Option[String] = None, synonyms: Seq[String] = Seq.empty, org: Long = org) =
    ColumnSemantic(org, db, tbl, name, displayName, description, synonyms, hidden, "admin", 1L)

  private def catalogColumns(settings: ColumnSemantic*) = catalogOf(Seq.empty, settings: _*).head.tables.head.columns

  private def catalogOf(targets: Seq[MetricTarget], settings: ColumnSemantic*) = {
    val metrics = new InMemoryMetricRepository
    val svc = new MetricServiceImpl(metrics, new MetricUsageFinder {
      override def find(orgId: Long, metricId: Long) = Future.value(Seq.empty)
    }, AlwaysHealthy)
    val m = Await.result(svc.create(org, "u", CreateMetricRequest(name = "total", displayName = "Total", definition = SimpleDefinition(db, tbl, ColumnRef("cost"), "SUM", Seq.empty, None), targets = targets)))
    Await.result(svc.certify(org, "admin", Seq(m.id)))
    val columns = new InMemoryColumnSemanticRepository
    Await.result(columns.upsert(settings))
    val catalog = new SemanticCatalogServiceImpl(svc, relationships, MockSchemaClientService(), columns)
    Await.result(catalog.catalog(org))
  }

  test("the catalog returns each metric's targets") {
    val targets = Seq(MetricTarget("month", 1000000.0, Some("2026-01-01"), None))
    assert(catalogOf(targets).head.targets == targets)
    assert(catalogOf(Seq.empty).head.targets.isEmpty)
  }

  test("without settings the catalog keeps every column with its schema description") {
    val columns = catalogColumns()
    assert(columns.map(_.name) == Seq("branding", "quality", "quantity", "inbound", "outbound", "comments", "sharing"))
    assert(columns.forall(c => c.displayName.isEmpty && c.synonyms.isEmpty))
    assert(columns.find(_.name == "branding").get.description == "")
  }

  test("hidden columns are omitted and display name, description and synonyms are attached") {
    val columns = catalogColumns(
      column("comments", hidden = true),
      column("branding", displayName = Some("Brand"), description = Some("Brand of the product"), synonyms = Seq("thương hiệu")),
      column("quality", org = org + 1, hidden = true)
    )

    assert(!columns.exists(_.name == "comments"))
    assert(columns.exists(_.name == "quality"), "another organization's setting must not apply")
    val brand = columns.find(_.name == "branding").get
    assert(brand.name == "branding", "queries still use the warehouse column name")
    assert(brand.displayName.contains("Brand"))
    assert(brand.description == "Brand of the product")
    assert(brand.synonyms == Seq("thương hiệu"))
  }
}
