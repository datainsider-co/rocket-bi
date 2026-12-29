package co.datainsider.bi.controller

import co.datainsider.bi.client.JdbcClient
import co.datainsider.bi.controller.http.filter.ShareTokenParser
import co.datainsider.bi.domain.chart.{ChartSetting, RawQuerySetting, SeriesChartSetting, TableColumn}
import co.datainsider.bi.domain.query.{GroupBy, Sum, TableField}
import co.datainsider.bi.domain.request.ChartRequest
import co.datainsider.bi.domain.response.SeriesOneResponse
import co.datainsider.bi.util.Serializer
import co.datainsider.bi.utils.DbTestUtils
import co.datainsider.caas.user_profile.controller.http.filter.parser.UserSessionResolver
import co.datainsider.caas.user_profile.domain.org.Organization
import co.datainsider.caas.user_profile.domain.user.LoginResponse
import com.google.inject.Key
import com.google.inject.name.Names
import com.twitter.finagle.http.{Request, Status}
import com.twitter.finatra.http.EmbeddedHttpServer
import com.twitter.inject.TwitterModule
import com.twitter.inject.server.FeatureTest
import com.twitter.util.Future

/** Logs every request in as the user of a share token. */
class AnonymousSessionResolver extends UserSessionResolver {
  private val organization = Organization(1L, "test@gmail.com", "Data Insider", "", isActive = true, licenceKey = "1234567890")

  override def resolveUser(request: Request): Future[Option[LoginResponse]] =
    Future.value(Some(ShareTokenParser.getLoginResponse("abc", organization)))
}

object AnonymousUserModule extends TwitterModule {
  override def configure(): Unit = {
    super.configure()
    bind[UserSessionResolver].to[AnonymousSessionResolver].asEagerSingleton()
  }
}

class AnonymousTestServer extends ClickhouseTestServer {
  override def modules: Seq[com.google.inject.Module] = Seq(overrideModule(super.modules :+ AnonymousUserModule: _*))
}

class AnonymousQueryTest extends FeatureTest {

  override val server = new EmbeddedHttpServer(new AnonymousTestServer)

  private val dbName: String = DbTestUtils.dbName
  private val tblProducts: String = DbTestUtils.tblProducts

  private lazy val clickhouse: JdbcClient =
    injector.instance(Key.get(classOf[JdbcClient], Names.named("clickhouse")))

  override def beforeAll(): Unit = {
    super.beforeAll()
    DbTestUtils.setUpTestDb(clickhouse)
    DbTestUtils.insertFakeData(clickhouse)
  }

  override def afterAll(): Unit = {
    DbTestUtils.cleanUpTestDb(clickhouse)
    super.afterAll()
  }

  private def chartBody(setting: ChartSetting): String = Serializer.toJson(ChartRequest(querySetting = setting))

  private def assertNotAllowed(path: String, body: String): Unit = {
    val r = server.httpPost(path = path, postBody = body, andExpect = Status.Unauthorized)
    assert(r.getContentString().contains("not_allowed"))
  }

  test("the anonymous user cannot run a SQL query") {
    assertNotAllowed("/query/sql", """{"sql": "select 1"}""")
  }

  Seq("/chart/query", "/query/csv", "/query/xlsx").foreach { path =>
    test(s"the anonymous user cannot run a raw query setting on $path") {
      assertNotAllowed(path, chartBody(RawQuerySetting(sql = "select 1")))
    }
  }

  test("the anonymous user can query a chart built from fields") {
    val setting = SeriesChartSetting(
      xAxis = TableColumn(name = "country", function = GroupBy(TableField(dbName, tblProducts, "country", "String"))),
      yAxis = Array(TableColumn(name = "price", function = Sum(TableField(dbName, tblProducts, "price", "UInt64"))))
    )
    val r = server.httpPost(path = "/chart/query", postBody = chartBody(setting), andExpect = Status.Ok)
    assert(Serializer.fromJson[SeriesOneResponse](r.getContentString()).series.nonEmpty)
  }
}
