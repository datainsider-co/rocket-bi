package co.datainsider.semantic.controller

import co.datainsider.bi.client.JdbcClient
import co.datainsider.bi.controller.ClickhouseTestServer
import co.datainsider.bi.domain.query.{TableField, TableView}
import co.datainsider.bi.domain.{FieldPair, Relationship, RelationshipInfo}
import co.datainsider.bi.service.RelationshipService
import co.datainsider.bi.util.Serializer
import co.datainsider.bi.utils.DbTestUtils
import co.datainsider.caas.user_profile.client.{CaasClientService, MockCaasClientServiceImpl}
import co.datainsider.caas.user_profile.controller.http.filter.parser.{MockUserSessionResolver, UserSessionResolver}
import co.datainsider.caas.user_profile.domain.user.LoginResponse
import co.datainsider.semantic.domain.{ColumnRef, SimpleDefinition}
import com.fasterxml.jackson.databind.JsonNode
import com.google.inject.Key
import com.google.inject.name.Names
import com.twitter.finagle.http.{Request, Response, Status}
import com.twitter.finatra.http.EmbeddedHttpServer
import com.twitter.inject.TwitterModule
import com.twitter.inject.server.FeatureTest
import com.twitter.util.{Await, Future}

import scala.collection.JavaConverters._

/**
  * The caas mocks make every caller an admin. A request with the header `X-Test-User: member@gmail.com` is resolved
  * to that user instead, and the mock caas answers false to "has role" for it. The production filter is untouched.
  */
object MemberUser {
  val Header = "X-Test-User"
  val Name = "member@gmail.com"
}

class MemberAwareSessionResolver extends UserSessionResolver {
  private val admin = MockUserSessionResolver()

  override def resolveUser(request: Request): Future[Option[LoginResponse]] = {
    admin.resolveUser(request).map { login =>
      request.headerMap.get(MemberUser.Header).flatMap(name => login.map(l => l.copy(userInfo = l.userInfo.copy(username = name))))
        .orElse(login)
    }
  }
}

class MemberAwareCaasClient extends MockCaasClientServiceImpl {
  override def hasAllOrgRoles(organizationId: Long, username: String, roles: Seq[String]): Future[Boolean] =
    Future.value(username != MemberUser.Name)
}

object MemberAwareModule extends TwitterModule {
  override def configure(): Unit = {
    super.configure()
    bind[UserSessionResolver].to[MemberAwareSessionResolver].asEagerSingleton()
    bind[CaasClientService].to[MemberAwareCaasClient].asEagerSingleton()
  }
}

class MemberAwareTestServer extends ClickhouseTestServer {
  override def modules: Seq[com.google.inject.Module] = Seq(overrideModule(super.modules :+ MemberAwareModule: _*))
}

class SemanticControllerTest extends FeatureTest {

  override val server = new EmbeddedHttpServer(new MemberAwareTestServer)

  // The mock session logs every request in as organization 1.
  private val orgId = 1L
  private val db = DbTestUtils.dbName
  private val products = DbTestUtils.tblProducts
  private val member = Map(MemberUser.Header -> MemberUser.Name)
  private val suffix = System.currentTimeMillis()
  private val certifiedName = s"semctl_total_$suffix"
  private val draftName = s"semctl_draft_$suffix"

  private lazy val clickhouse: JdbcClient = injector.instance(Key.get(classOf[JdbcClient], Names.named("clickhouse")))
  private lazy val relationshipService = injector.instance[RelationshipService]
  private var originalRelationships: RelationshipInfo = _
  private var certifiedId = 0L
  private var draftId = 0L

  private def definition(column: String = "price") =
    SimpleDefinition(db, products, ColumnRef(column), "SUM", Seq.empty, None)

  private def createBody(name: String, direction: String = "neutral", column: String = "price"): String =
    s"""{"name":"$name","display_name":"Total","direction":"$direction","definition":${Serializer.toJson(definition(column))}}"""

  private def json(r: Response): JsonNode = Serializer.mapper.underlying.readTree(r.contentString)

  private def create(name: String): Long =
    json(server.httpPost("/semantic/metrics", createBody(name), andExpect = Status.Ok)).path("id").asLong()

  override def beforeAll(): Unit = {
    super.beforeAll()
    DbTestUtils.setUpTestDb(clickhouse)
    DbTestUtils.insertFakeData(clickhouse)
    originalRelationships = Await.result(relationshipService.getGlobal(orgId))
  }

  override def afterAll(): Unit = {
    Seq(certifiedId, draftId).filter(_ != 0).foreach { id =>
      server.httpDelete(s"/semantic/metrics/$id?force=true")
    }
    Await.result(relationshipService.createOrUpdateGlobal(orgId, originalRelationships))
    DbTestUtils.cleanUpTestDb(clickhouse)
    super.afterAll()
  }

  test("admin creates a metric, certifies it, and the catalog lists it with reachable tables and columns") {
    certifiedId = create(certifiedName)
    draftId = create(draftName)
    server.httpPost("/semantic/metrics/certify", s"""{"ids":[$certifiedId]}""", andExpect = Status.Ok)

    val catalog = json(server.httpGet("/semantic/catalog", andExpect = Status.Ok))
    val entry = catalog.elements().asScala.find(_.path("name").asText() == certifiedName).get
    assert(entry.path("id").asLong() == certifiedId)
    val table = entry.path("tables").elements().asScala.find(_.path("tbl_name").asText() == products).get
    assert(table.path("db_name").asText() == db)
    val column = table.path("columns").get(0)
    assert(column.has("name") && column.has("type") && column.has("description"))
  }

  test("a regular user reads the catalog and it has no draft metric") {
    val catalog = json(server.httpGet("/semantic/catalog", headers = member, andExpect = Status.Ok))
    val names = catalog.elements().asScala.map(_.path("name").asText()).toSet
    assert(names.contains(certifiedName))
    assert(!names.contains(draftName))
  }

  test("a regular user cannot call any write route") {
    val body = createBody(s"semctl_denied_$suffix")
    server.httpPost("/semantic/metrics", body, headers = member, andExpect = Status.Forbidden)
    server.httpPut(s"/semantic/metrics/$certifiedId", """{"display_name":"x"}""", headers = member, andExpect = Status.Forbidden)
    server.httpDelete(s"/semantic/metrics/$draftId", headers = member, andExpect = Status.Forbidden)
    server.httpPost("/semantic/metrics/certify", s"""{"ids":[$draftId]}""", headers = member, andExpect = Status.Forbidden)
    server.httpPost(s"/semantic/metrics/$certifiedId/discard_pending", "", headers = member, andExpect = Status.Forbidden)
    server.httpPut("/semantic/relationships/cardinality", """{"relationships":[]}""", headers = member, andExpect = Status.Forbidden)
    server.httpPost("/semantic/metrics/scan", "", headers = member, andExpect = Status.Forbidden)
    val preview = s"""{"definition":${Serializer.toJson(definition())}}"""
    server.httpPost("/semantic/preview", preview, headers = member, andExpect = Status.Forbidden)
  }

  test("admin previews an unsaved definition") {
    val r = json(server.httpPost("/semantic/preview", s"""{"definition":${Serializer.toJson(definition())}}""", andExpect = Status.Ok))

    assert(r.path("headers").elements().asScala.map(_.asText()).toSeq == Seq("preview"))
    assert(r.path("records").size() == 1)
  }

  test("admin runs a scan and gets the report in snake_case") {
    val report = json(server.httpPost("/semantic/metrics/scan", "", andExpect = Status.Ok))
    Seq("created", "evidence_updated", "broken", "recovered", "cardinalities_inferred", "skipped_widgets").foreach { f =>
      assert(report.has(f), s"missing $f in ${report.toString}")
    }
  }

  test("a regular user parses a formula against a table, and a bad formula is a 400 with its position") {
    // The test server's schema service is the mock, which knows these tables rather than the ClickHouse test db.
    val mockDb = "1001_database1"
    val ok = server.httpPost(
      "/semantic/measures/parse",
      s"""{"db_name":"$mockDb","tbl_name":"operation","expression":"cost - profit"}""",
      headers = member,
      andExpect = Status.Ok
    )
    assert(ok.contentString.contains("\"class_name\":\"binary\""))

    val bad = server.httpPost(
      "/semantic/measures/parse",
      s"""{"db_name":"$mockDb","tbl_name":"operation","expression":"cost -"}""",
      headers = member,
      andExpect = Status.BadRequest
    )
    assert(bad.contentString.contains("position"))
  }

  test("a regular user can list, read and query metrics") {
    server.httpGet("/semantic/metrics", headers = member, andExpect = Status.Ok)
    server.httpGet(s"/semantic/metrics/$certifiedId", headers = member, andExpect = Status.Ok)
    server.httpGet(s"/semantic/metrics/$certifiedId/usage", headers = member, andExpect = Status.Ok)
  }

  test("list filters by status and keyword, and rejects an unknown status") {
    val certified = json(server.httpGet("/semantic/metrics?status=certified&keyword=semctl_total", andExpect = Status.Ok))
    assert(certified.path("data").elements().asScala.map(_.path("id").asLong()).toSeq == Seq(certifiedId))

    server.httpGet("/semantic/metrics?status=published", andExpect = Status.BadRequest)
  }

  test("list items keep the metric fields at the top level and add the definition and the pending definition") {
    val name = s"semctl_items_$suffix"
    val id = create(name)
    try {
      server.httpPost("/semantic/metrics/certify", s"""{"ids":[$id]}""", andExpect = Status.Ok)
      def item(): JsonNode =
        json(server.httpGet(s"/semantic/metrics?keyword=$name", andExpect = Status.Ok))
          .path("data").elements().asScala.find(_.path("id").asLong() == id).get

      val certified = item()
      assert(certified.path("name").asText() == name)
      assert(certified.path("definition").path("class_name").asText() == "simple")
      assert(certified.path("pending_definition").isMissingNode || certified.path("pending_definition").isNull)

      val body = s"""{"definition":${Serializer.toJson(definition("cost"))}}"""
      server.httpPut(s"/semantic/metrics/$id", body, andExpect = Status.Ok)
      val edited = item()
      assert(edited.path("definition").path("measure").path("column").asText() == "price")
      assert(edited.path("pending_definition").path("measure").path("column").asText() == "cost")
    } finally {
      server.httpDelete(s"/semantic/metrics/$id?force=true")
    }
  }

  test("list sorts by widget count and rejects an unknown sort") {
    server.httpGet("/semantic/metrics?sort=widget_count", andExpect = Status.Ok)
    server.httpGet("/semantic/metrics?sort=name", andExpect = Status.Ok)
    val bad = server.httpGet("/semantic/metrics?sort=bogus", andExpect = Status.BadRequest)
    assert(bad.contentString.contains("unsupported sort 'bogus'"))
  }

  test("ratios lists the ratio metrics that use a metric") {
    val ratioName = s"semctl_ratio_$suffix"
    val body =
      s"""{"name":"$ratioName","display_name":"Ratio","direction":"neutral",
         |"definition":{"class_name":"ratio","numerator_id":$certifiedId,"denominator_id":$draftId}}""".stripMargin
    val ratioId = json(server.httpPost("/semantic/metrics", body, andExpect = Status.Ok)).path("id").asLong()
    try {
      val using = json(server.httpGet(s"/semantic/metrics/$certifiedId/ratios", andExpect = Status.Ok))
      assert(using.elements().asScala.map(_.path("name").asText()).toSeq == Seq(ratioName))
      val none = json(server.httpGet(s"/semantic/metrics/$ratioId/ratios", andExpect = Status.Ok))
      assert(none.size() == 0)
    } finally {
      server.httpDelete(s"/semantic/metrics/$ratioId?force=true")
    }
  }

  test("get returns the metric with its versions") {
    val detail = json(server.httpGet(s"/semantic/metrics/$certifiedId", andExpect = Status.Ok))
    assert(detail.path("metric").path("name").asText() == certifiedName)
    assert(detail.path("versions").size() == 1)
  }

  test("errors map to 400 and 404") {
    server.httpPost("/semantic/metrics", createBody(s"semctl_bad_$suffix", direction = "sideways"), andExpect = Status.BadRequest)
    server.httpPost("/semantic/metrics", createBody("Bad-Name"), andExpect = Status.BadRequest)
    server.httpGet("/semantic/metrics/987654321", andExpect = Status.NotFound)
  }

  test("an edit of a certified metric becomes a pending version that can be discarded") {
    val body = s"""{"definition":${Serializer.toJson(definition("cost"))}}"""
    val edited = json(server.httpPut(s"/semantic/metrics/$certifiedId", body, andExpect = Status.Ok))
    assert(edited.path("pending_version_id").isNumber)

    val discarded = json(server.httpPost(s"/semantic/metrics/$certifiedId/discard_pending", "", andExpect = Status.Ok))
    assert(discarded.path("pending_version_id").isMissingNode || discarded.path("pending_version_id").isNull)
  }

  test("query returns headers named after the dimension and the metric") {
    val dimension = Serializer.toJson(TableField(db, products, "country", "String"))
    val body = s"""{"metric_ids":[$certifiedId],"dimensions":[{"field":$dimension}],"filters":[]}"""

    val r = json(server.httpPost("/semantic/query", body, headers = member, andExpect = Status.Ok))

    assert(r.path("headers").elements().asScala.map(_.asText()).toSeq == Seq("country", certifiedName))
    assert(r.path("records").size() > 0)
  }

  test("query rejects a malformed time range with 400") {
    val dimension = Serializer.toJson(TableField(db, products, "country", "String"))
    def body(from: String) =
      s"""{"metric_ids":[$certifiedId],"dimensions":[{"field":$dimension}],"filters":[],""" +
        s""""time_range":{"from":${Serializer.toJson(from)},"to":"2024-02-01"}}"""

    server.httpPost("/semantic/query", body("2024-01-01\\' OR 1=1 --"), headers = member, andExpect = Status.BadRequest)
    server.httpPost("/semantic/query", body("2024-03-01"), headers = member, andExpect = Status.BadRequest)
  }

  test("list rejects negative paging with 400") {
    server.httpGet("/semantic/metrics?from=-1", andExpect = Status.BadRequest)
    server.httpGet("/semantic/metrics?size=-5", andExpect = Status.BadRequest)
    server.httpGet("/semantic/metrics?size=100000", andExpect = Status.BadRequest)
  }

  test("cardinality is merged into the global relationships") {
    val first = TableField(db, "orders", "customer_id", "UInt32")
    val second = TableField(db, "customers", "id", "UInt32")
    val relationship = Relationship(TableView(db, "orders"), TableView(db, "customers"), Seq(FieldPair(first, second)))
    val other = Relationship(
      TableView(db, "orders"),
      TableView(db, "products"),
      Seq(FieldPair(first, TableField(db, "products", "id", "UInt32")))
    )
    Await.result(
      relationshipService.createOrUpdateGlobal(
        orgId,
        RelationshipInfo(Seq(relationship.firstView, relationship.secondView, other.secondView), Seq(relationship, other))
      )
    )
    def put(cardinality: String, expect: Status) =
      server.httpPut(
        "/semantic/relationships/cardinality",
        s"""{"relationships":[${Serializer.toJson(relationship.copy(cardinality = Some(cardinality)))}]}""",
        andExpect = expect
      )

    put("many_to_one", Status.Ok)

    val saved = Await.result(relationshipService.getGlobal(orgId)).relationships
    assert(saved.map(r => r.secondView -> r.cardinality).toMap == Map(
      TableView(db, "customers") -> Some("many_to_one"),
      TableView(db, "products") -> None
    ))

    put("MANY_TO_ONE", Status.BadRequest)
    put("sideways", Status.BadRequest)
    val unknown = relationship.copy(secondView = TableView(db, "nowhere"), cardinality = Some("one_to_one"))
    server.httpPut(
      "/semantic/relationships/cardinality",
      s"""{"relationships":[${Serializer.toJson(unknown)}]}""",
      andExpect = Status.BadRequest
    )
    assert(Await.result(relationshipService.getGlobal(orgId)).relationships.size == 2)
  }

  test("admin updates column semantics, any member reads them and the catalog applies them") {
    val body =
      s"""{"columns":[
         |{"db_name":"$db","tbl_name":"$products","column_name":"branding","display_name":"Brand","synonyms":[" thương hiệu ",""," "]},
         |{"db_name":"$db","tbl_name":"$products","column_name":"comments","hidden":true}]}""".stripMargin
    val saved = json(server.httpPut("/semantic/columns", body, andExpect = Status.Ok))
    assert(saved.size() == 2)

    val read = json(server.httpGet(s"/semantic/columns?db_name=$db&tbl_name=$products", headers = member, andExpect = Status.Ok))
    val byColumn = read.elements().asScala.map(c => c.path("column_name").asText() -> c).toMap
    assert(byColumn.keySet == Set("branding", "comments"))
    assert(byColumn("branding").path("display_name").asText() == "Brand")
    assert(byColumn("branding").path("synonyms").elements().asScala.map(_.asText()).toSeq == Seq("thương hiệu"))
    assert(byColumn("comments").path("hidden").asBoolean())
    assert(json(server.httpGet(s"/semantic/columns?db_name=$db", andExpect = Status.Ok)).size() == 2)

    val catalog = json(server.httpGet("/semantic/catalog", headers = member, andExpect = Status.Ok))
    val entry = catalog.elements().asScala.find(_.path("name").asText() == certifiedName).get
    val table = entry.path("tables").elements().asScala.find(_.path("tbl_name").asText() == products).get
    val columns = table.path("columns").elements().asScala.map(c => c.path("name").asText() -> c).toMap
    assert(!columns.contains("comments"))
    assert(columns("branding").path("display_name").asText() == "Brand")
  }

  test("a regular user cannot update column semantics") {
    val body = s"""{"columns":[{"db_name":"$db","tbl_name":"$products","column_name":"branding","hidden":true}]}"""
    server.httpPut("/semantic/columns", body, headers = member, andExpect = Status.Forbidden)
  }

  test("column semantics reject an unknown column and a missing database name") {
    val body = s"""{"columns":[{"db_name":"$db","tbl_name":"$products","column_name":"no_such_column"}]}"""
    server.httpPut("/semantic/columns", body, andExpect = Status.BadRequest)
    server.httpGet("/semantic/columns", andExpect = Status.BadRequest)
  }

  test("delete removes a metric") {
    val id = create(s"semctl_gone_$suffix")
    server.httpDelete(s"/semantic/metrics/$id", andExpect = Status.Ok)
    server.httpGet(s"/semantic/metrics/$id", andExpect = Status.NotFound)
  }
}
