package co.datainsider.bi.controller

import co.datainsider.bi.TestServer
import co.datainsider.bi.client.JdbcClient
import co.datainsider.bi.domain.chart.{NumberChartSetting, SeriesChartSetting, TableColumn}
import co.datainsider.bi.domain.query.{GroupBy, MetricFunction, Sum, TableField}
import co.datainsider.bi.domain.request.{ChartRequest, QueryViewAsRequest}
import co.datainsider.bi.domain.response.{SeriesOneResponse, SqlQueryResponse}
import co.datainsider.bi.module.TestBIClientModule
import co.datainsider.bi.util.Serializer
import co.datainsider.bi.utils.DbTestUtils
import co.datainsider.caas.user_profile.domain.user.UserProfile
import co.datainsider.semantic.controller.request.CreateMetricRequest
import co.datainsider.semantic.domain.{ColumnRef, SimpleDefinition}
import co.datainsider.semantic.service.MetricService
import com.google.inject.Key
import com.google.inject.name.Names
import com.twitter.finagle.http.Status
import com.twitter.finatra.http.EmbeddedHttpServer
import com.twitter.inject.server.FeatureTest
import com.twitter.util.Await

/** TestServer whose engine connects to the test-container ClickHouse instead of localhost:8123. */
class ClickhouseTestServer extends TestServer {
  override def modules: Seq[com.google.inject.Module] = Seq(overrideModule(super.modules :+ TestBIClientModule: _*))
}

class QueryControllerTest extends FeatureTest {

  override val server = new EmbeddedHttpServer(new ClickhouseTestServer)

  // MockUserSessionResolver logs every request in as organization 1.
  private val orgId = 1L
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

  private def queryNumber(request: ChartRequest): Double = {
    val r = server.httpPost(path = "/chart/query", postBody = Serializer.toJson(request), andExpect = Status.Ok)
    Serializer.mapper.underlying.readTree(r.getContentString()).path("series").get(0).path("data").get(0).asDouble()
  }

  test("test query chart data") {
    val queryRequest = ChartRequest(
      querySetting = SeriesChartSetting(
        xAxis = TableColumn(
          name = "country",
          function = GroupBy(TableField(dbName, tblProducts, "country", "String"))
        ),
        yAxis = Array(
          TableColumn(
            name = "country",
            function = Sum(TableField(dbName, tblProducts, "price", "UInt64"))
          )
        )
      )
    )

    val r = server.httpPost(
      path = "/chart/query",
      postBody = Serializer.toJson(queryRequest),
      andExpect = Status.Ok
    )
    val response: SeriesOneResponse = Serializer.fromJson[SeriesOneResponse](r.getContentString())
    assert(response.series.nonEmpty)
    assert(response.xAxis.isDefined)
    assert(response.xAxis.get.length == 3)
  }

  test("test query data from sql request") {
    val defaultApiKey = "c2c09332-14a1-4eb1-8964-2d85b2a561c8"
    val r = server.httpPost(
      path = "/query/sql",
      postBody = s"""
          |{
          |	"api_key": "$defaultApiKey",
          |	"sql": "select * from $dbName.${DbTestUtils.tblCustomers} limit 10"
          |}
          |""".stripMargin,
      andExpect = Status.Ok
    )
    val response: SqlQueryResponse = Serializer.fromJson[SqlQueryResponse](r.getContentString())
    assert(response.headers.length == 4)
    assert(response.records.length == 4)
  }

  test("test query with ViewAsRequest") {
    val request = QueryViewAsRequest(
      queryRequest = ChartRequest(
        querySetting = SeriesChartSetting(
          xAxis = TableColumn(
            name = "country",
            function = GroupBy(TableField(dbName, tblProducts, "name", "String"))
          ),
          yAxis = Array(
            TableColumn(
              name = "country",
              function = Sum(TableField(dbName, tblProducts, "price", "UInt64"))
            )
          )
        )
      ),
      userProfile = Some(
        UserProfile(
          username = "some_user",
          fullName = Some("some user"),
          lastName = Some("some"),
          firstName = Some("user"),
          email = Some("some_user@abc.com"),
          mobilePhone = None,
          gender = None,
          dob = None,
          avatar = None,
          alreadyConfirmed = true,
          properties = Some(Map("department" -> "IT")),
          updatedTime = None,
          createdTime = None
        )
      )
    )

    val r = server.httpPost(
      path = "/chart/view_as",
      postBody = Serializer.toJson(request),
      andExpect = Status.Ok
    )
    val response: SeriesOneResponse = Serializer.fromJson[SeriesOneResponse](r.getContentString())
    assert(response.series.nonEmpty)
  }

  test("a number chart over a certified metric equals the SUM of its measure") {
    val metricService = injector.instance[MetricService]
    val name = s"tong_gia_${System.currentTimeMillis()}"
    val definition = SimpleDefinition(dbName, tblProducts, ColumnRef("price"), "SUM", Seq.empty, None)
    val metric = Await.result(
      metricService.create(orgId, "admin", CreateMetricRequest(name = name, displayName = "Tong gia", definition = definition))
    )
    Await.result(metricService.certify(orgId, "admin", Seq(metric.id)))

    val metricValue = queryNumber(ChartRequest(NumberChartSetting(TableColumn("v", MetricFunction(metric.id, name)))))
    val sumValue = queryNumber(
      ChartRequest(NumberChartSetting(TableColumn("v", Sum(TableField(dbName, tblProducts, "price", "UInt64")))))
    )
    val byHand = clickhouse.executeQuery(s"select toFloat64(sum(price)) from $dbName.$tblProducts") { rs =>
      rs.next()
      rs.getDouble(1)
    }

    assert(byHand > 0)
    assert(metricValue == byHand)
    assert(sumValue == byHand)
  }

  test("a number chart over an unknown metric fails with an error naming the metric") {
    val request = ChartRequest(NumberChartSetting(TableColumn("v", MetricFunction(987654321L, "khong_ton_tai"))))
    val r = server.httpPost(path = "/chart/query", postBody = Serializer.toJson(request), andExpect = Status.NotFound)
    assert(r.getContentString().contains("khong_ton_tai"))
  }
}
