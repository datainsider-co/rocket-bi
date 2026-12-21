package co.datainsider.caas.oauth.controller

import co.datainsider.bi.TestServer
import co.datainsider.bi.util.Serializer
import co.datainsider.caas.user_profile.controller.http.filter.parser.{MockUserSessionResolver, UserSessionResolver}
import co.datainsider.caas.user_profile.domain.user.LoginResponse
import com.fasterxml.jackson.databind.JsonNode
import com.twitter.finagle.http.{Request, Response, Status}
import com.twitter.finatra.http.EmbeddedHttpServer
import com.twitter.inject.TwitterModule
import com.twitter.inject.server.FeatureTest
import com.twitter.util.Future

import java.net.{URI, URLDecoder}
import java.nio.charset.StandardCharsets.UTF_8
import java.security.MessageDigest
import java.util.Base64

/** Logs a request in (as the mock admin of organization 1) only when it carries the `X-Test-Login` header. */
class HeaderSessionResolver extends UserSessionResolver {
  private val mock = MockUserSessionResolver()

  override def resolveUser(request: Request): Future[Option[LoginResponse]] =
    if (request.headerMap.contains(HeaderSessionResolver.Header)) mock.resolveUser(request) else Future.value(None)
}

object HeaderSessionResolver {
  val Header = "X-Test-Login"
}

object HeaderSessionModule extends TwitterModule {
  override def configure(): Unit = {
    super.configure()
    bind[UserSessionResolver].to[HeaderSessionResolver].asEagerSingleton()
  }
}

class HeaderSessionTestServer extends TestServer {
  override def modules: Seq[com.google.inject.Module] = Seq(overrideModule(super.modules :+ HeaderSessionModule: _*))
}

class OAuthControllerTest extends FeatureTest {

  override val server = new EmbeddedHttpServer(new HeaderSessionTestServer)

  private val login = Map(HeaderSessionResolver.Header -> "1")
  private val redirectUri = "http://localhost:9999/cb"
  private val verifier = "v" * 43
  private val challenge = Base64.getUrlEncoder.withoutPadding().encodeToString(MessageDigest.getInstance("SHA-256").digest(verifier.getBytes(UTF_8)))

  private def json(r: Response): JsonNode = Serializer.mapper.underlying.readTree(r.contentString)

  private def register(uris: Seq[String] = Seq(redirectUri), expect: Status = Status.Created): Response =
    server.httpPost(
      "/oauth/register",
      s"""{"client_name":"Test client","redirect_uris":[${uris.map(u => "\"" + u + "\"").mkString(",")}]}""",
      andExpect = expect
    )

  private def authorizeBody(clientId: String, withState: Boolean = false): String =
    s"""{"client_id":"$clientId","redirect_uri":"$redirectUri","code_challenge":"$challenge","code_challenge_method":"S256","scope":"mcp"${
      if (withState) ""","state":"xyz"""" else ""
    }}"""

  private def approveCode(clientId: String): String = {
    val redirectTo = json(server.httpPost("/oauth/authorize/approve", authorizeBody(clientId), headers = login, andExpect = Status.Ok)).path("redirect_to").asText()
    URLDecoder.decode(new URI(redirectTo).getRawQuery.split("&").find(_.startsWith("code=")).get.stripPrefix("code="), "UTF-8")
  }

  private def tokenForm(params: Map[String, String], expect: Status): Response =
    server.httpFormPost("/oauth/token", params, andExpect = expect)

  test("metadata describes the authorization server") {
    val body = json(server.httpGet("/.well-known/oauth-authorization-server", andExpect = Status.Ok))
    assert(body.path("issuer").asText() == "http://localhost:8000")
    assert(body.path("authorization_endpoint").asText() == "http://localhost:8000/oauth/authorize")
    assert(body.path("token_endpoint").asText() == "http://localhost:8000/api/oauth/token")
    assert(body.path("registration_endpoint").asText() == "http://localhost:8000/api/oauth/register")
    assert(body.path("response_types_supported").toString == """["code"]""")
    assert(body.path("grant_types_supported").toString == """["authorization_code","refresh_token"]""")
    assert(body.path("code_challenge_methods_supported").toString == """["S256"]""")
    assert(body.path("token_endpoint_auth_methods_supported").toString == """["none"]""")
    assert(body.path("scopes_supported").toString == """["mcp"]""")
  }

  test("register rejects a non-loopback http redirect uri") {
    val body = json(register(Seq("http://evil.com/cb"), Status.BadRequest))
    assert(body.path("error").asText() == "invalid_redirect_uri")
    assert(body.has("error_description"))
  }

  test("register returns the client") {
    val body = json(register())
    assert(body.path("client_id").asText().nonEmpty)
    assert(body.path("client_name").asText() == "Test client")
    assert(body.path("redirect_uris").toString == s"""["$redirectUri"]""")
    assert(body.path("token_endpoint_auth_method").asText() == "none")
    assert(body.path("grant_types").toString == """["authorization_code","refresh_token"]""")
    assert(body.path("response_types").toString == """["code"]""")
  }

  test("token endpoint reads a form and reports RFC errors with no-store") {
    val unsupported = tokenForm(Map("grant_type" -> "password", "client_id" -> "c"), Status.BadRequest)
    assert(json(unsupported).path("error").asText() == "unsupported_grant_type")
    assert(unsupported.headerMap.get("Cache-Control").contains("no-store"))

    val missing = tokenForm(Map("grant_type" -> "authorization_code", "client_id" -> "c", "code" -> "x", "redirect_uri" -> redirectUri), Status.BadRequest)
    assert(json(missing).path("error").asText() == "invalid_request")

    val badCode = tokenForm(
      Map("grant_type" -> "authorization_code", "client_id" -> "c", "code" -> "x", "redirect_uri" -> redirectUri, "code_verifier" -> verifier),
      Status.BadRequest
    )
    assert(json(badCode).path("error").asText() == "invalid_grant")
  }

  test("token endpoint rejects parameters in the query string") {
    val clientId = json(register()).path("client_id").asText()
    val code = approveCode(clientId)
    val uri = s"/oauth/token?grant_type=authorization_code&client_id=$clientId&code=$code&redirect_uri=$redirectUri&code_verifier=$verifier"
    val r = server.httpPost(uri, "", andExpect = Status.BadRequest)
    assert(json(r).path("error").asText() == "invalid_request")
    assert(!r.contentString.contains(code) && !r.contentString.contains(verifier))
    assert(r.headerMap.get("Cache-Control").contains("no-store"))

    // The same request with a form body still works, so the rejected one issued nothing and consumed nothing.
    val form = Map("grant_type" -> "authorization_code", "client_id" -> clientId, "code" -> code, "redirect_uri" -> redirectUri, "code_verifier" -> verifier)
    assert(json(tokenForm(form, Status.Ok)).path("access_token").asText().startsWith("rbi_at_"))

    val refreshUri = "/oauth/token?grant_type=refresh_token&client_id=" + clientId + "&refresh_token=rbi_rt_x"
    assert(json(server.httpPost(refreshUri, "", andExpect = Status.BadRequest)).path("error").asText() == "invalid_request")
  }

  test("authorize endpoints and grants need a session") {
    server.httpPost("/oauth/authorize/check", authorizeBody("c"), andExpect = Status.Unauthorized)
    server.httpPost("/oauth/authorize/approve", authorizeBody("c"), andExpect = Status.Unauthorized)
    server.httpGet("/oauth/grants", andExpect = Status.Unauthorized)
    server.httpDelete("/oauth/grants/c", andExpect = Status.Unauthorized)
  }

  test("check reports an unknown client as invalid_client") {
    val r = server.httpPost("/oauth/authorize/check", authorizeBody("nope"), headers = login, andExpect = Status.BadRequest)
    assert(json(r).path("error").asText() == "invalid_client")
  }

  test("full flow: register, check, approve, token, list grants, revoke") {
    val clientId = json(register()).path("client_id").asText()

    val checked = json(server.httpPost("/oauth/authorize/check", authorizeBody(clientId), headers = login, andExpect = Status.Ok))
    assert(checked.path("client_name").asText() == "Test client")
    assert(checked.path("redirect_uri").asText() == redirectUri)
    assert(checked.path("username").asText() == "test@gmail.com")
    assert(checked.path("organization_name").asText() == "Data Insider")

    val approved = json(server.httpPost("/oauth/authorize/approve", authorizeBody(clientId, withState = true), headers = login, andExpect = Status.Ok))
    val redirectTo = approved.path("redirect_to").asText()
    assert(redirectTo.startsWith(redirectUri + "?"))
    val query: Map[String, String] = new URI(redirectTo).getRawQuery.split("&").map { kv =>
      val Array(k, v) = kv.split("=", 2)
      k -> URLDecoder.decode(v, "UTF-8")
    }.toMap
    assert(query("state") == "xyz")
    assert(query("code").startsWith("rbi_code_"))

    val token = tokenForm(
      Map("grant_type" -> "authorization_code", "client_id" -> clientId, "code" -> query("code"), "redirect_uri" -> redirectUri, "code_verifier" -> verifier),
      Status.Ok
    )
    assert(token.headerMap.get("Cache-Control").contains("no-store"))
    val tokenBody = json(token)
    assert(tokenBody.path("access_token").asText().startsWith("rbi_at_"))
    assert(tokenBody.path("refresh_token").asText().startsWith("rbi_rt_"))
    assert(tokenBody.path("token_type").asText() == "Bearer")
    assert(tokenBody.path("expires_in").asLong() == 3600)
    assert(tokenBody.path("scope").asText() == "mcp")

    val refreshed = json(tokenForm(Map("grant_type" -> "refresh_token", "client_id" -> clientId, "refresh_token" -> tokenBody.path("refresh_token").asText()), Status.Ok))
    assert(refreshed.path("access_token").asText().startsWith("rbi_at_"))

    val grants = json(server.httpGet("/oauth/grants", headers = login, andExpect = Status.Ok))
    val grant = grants.elements().asScala.find(_.path("client_id").asText() == clientId).get
    assert(grant.path("client_name").asText() == "Test client")
    assert(grant.path("granted_at").asLong() > 0)
    // The refresh above authenticated no request, so the grant has never been used; None is omitted from the JSON.
    assert(!grant.has("last_used_at"))

    val revoked = json(server.httpDelete(s"/oauth/grants/$clientId", headers = login, andExpect = Status.Ok))
    assert(revoked.path("success").asBoolean())
    val after = json(server.httpGet("/oauth/grants", headers = login, andExpect = Status.Ok))
    assert(!after.elements().asScala.exists(_.path("client_id").asText() == clientId))
  }

  test("approve appends to a redirect uri that already has a query") {
    val uri = "https://app.example/cb?x=1"
    val clientId = json(register(Seq(uri))).path("client_id").asText()
    val body = authorizeBody(clientId).replace(redirectUri, uri)
    val redirectTo = json(server.httpPost("/oauth/authorize/approve", body, headers = login, andExpect = Status.Ok)).path("redirect_to").asText()
    assert(redirectTo.startsWith(uri + "&code=rbi_code_"))
    assert(!redirectTo.contains("state="))
  }

  private implicit class JavaIt[A](it: java.util.Iterator[A]) {
    def asScala: Iterator[A] = scala.collection.JavaConverters.asScalaIterator(it)
  }
}
