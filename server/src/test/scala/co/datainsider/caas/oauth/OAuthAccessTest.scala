package co.datainsider.caas.oauth

import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.classic.{Logger, LoggerContext}
import ch.qos.logback.core.read.ListAppender
import co.datainsider.bi.TestServer
import co.datainsider.caas.oauth.domain.{OAuthConfig, OAuthToken, OAuthTokens}
import co.datainsider.caas.oauth.repository.OAuthRepository
import co.datainsider.caas.oauth.service.{OAuthLoginBuilder, OAuthService}
import co.datainsider.caas.user_caas.domain.SessionConfig
import co.datainsider.caas.user_caas.service.UserService
import co.datainsider.caas.user_profile.client.{CaasClientService, OrgClientService}
import co.datainsider.caas.user_profile.controller.http.filter.parser.{DefaultUserSessionResolver, UserSessionResolver}
import co.datainsider.caas.user_profile.domain.org.Organization
import co.datainsider.caas.user_profile.domain.user.{LoginResponse, User, UserProfile}
import co.datainsider.caas.user_profile.service.{OrganizationService, UserProfileService}
import co.datainsider.common.client.exception.NotFoundError
import com.google.inject.Provides
import com.twitter.finagle.http.{Request, Status}
import com.twitter.finatra.http.EmbeddedHttpServer
import com.twitter.inject.TwitterModule
import com.twitter.inject.server.FeatureTest
import com.twitter.util.{Await, Future}
import org.mockito.Mockito.{mock, when}
import org.slf4j.LoggerFactory

import java.util.UUID
import java.util.concurrent.atomic.AtomicReference
import javax.inject.Singleton
import scala.collection.JavaConverters._

/** Fake caas user lookups: `admin` is active, `locked` is inactive, `gone` was removed from organization 1. */
object FakeCaasUsers {
  val OrgId = 1L
  val Admin = "oauth-admin@gmail.com"
  val Locked = "oauth-locked@gmail.com"
  val Gone = "oauth-gone@gmail.com"

  private val org = Organization(OrgId, Admin, "Data Insider", "", isActive = true)

  val users: UserService = mock(classOf[UserService])
  val profiles: UserProfileService = mock(classOf[UserProfileService])
  val orgs: OrganizationService = mock(classOf[OrganizationService])

  when(orgs.getOrganization(OrgId)).thenReturn(Future.value(Some(org)))
  Seq(Admin -> true, Locked -> false).foreach {
    case (name, active) =>
      when(users.getUserInfo(OrgId, name)).thenReturn(Future.value(User(name, "", isActive = active, createdTime = 0L)))
      when(profiles.getUserProfile(OrgId, name)).thenReturn(Future.value(Some(UserProfile(name, email = Some(name)))))
  }
  when(users.getUserInfo(OrgId, Gone)).thenReturn(Future.exception(NotFoundError("user not found")))
  when(profiles.getUserProfile(OrgId, Gone)).thenReturn(Future.value(None))
}

/** The real resolver over the fake lookups; remembers the last login it produced so a test can see who called. */
class RecordingResolver(underlying: UserSessionResolver) extends UserSessionResolver {
  val last = new AtomicReference[Option[LoginResponse]](None)

  override def resolveUser(request: Request): Future[Option[LoginResponse]] =
    underlying.resolveUser(request).onSuccess(last.set)
}

object OAuthAccessModule extends TwitterModule {
  @Singleton
  @Provides
  def providesRecordingResolver(
      caas: CaasClientService,
      orgClient: OrgClientService,
      oauth: OAuthService,
      config: OAuthConfig,
      sessionConfig: SessionConfig
  ): RecordingResolver = {
    val login = new OAuthLoginBuilder(oauth, FakeCaasUsers.users, FakeCaasUsers.profiles, FakeCaasUsers.orgs, config, sessionConfig)
    new RecordingResolver(DefaultUserSessionResolver(caas, orgClient, login))
  }

  @Singleton
  @Provides
  def providesUserSessionResolver(resolver: RecordingResolver): UserSessionResolver = resolver
}

class OAuthAccessTestServer extends TestServer {
  override def modules: Seq[com.google.inject.Module] = Seq(overrideModule(super.modules :+ OAuthAccessModule: _*))
}

class OAuthAccessTest extends FeatureTest {

  override val server = new EmbeddedHttpServer(new OAuthAccessTestServer)

  import FakeCaasUsers._

  private lazy val repo = injector.instance[OAuthRepository]
  private lazy val resolver = injector.instance[RecordingResolver]

  /** Stores an access token for the user and returns (raw token, grant id). */
  private def accessToken(username: String, ttlMs: Long = 3600000L): (String, String) = {
    val raw = OAuthTokens.newToken("rbi_at_")
    val grantId = UUID.randomUUID().toString
    val now = System.currentTimeMillis()
    val token = OAuthToken(OAuthTokens.sha256Hex(raw), "access", grantId, "client-1", OrgId, username, "mcp", "http://localhost:8000/mcp", now + ttlMs, now)
    Await.result(repo.insertTokens(Seq(token)))
    raw -> grantId
  }

  private def bearer(token: String) = Map("Authorization" -> s"Bearer $token")

  private def lastUsername: Option[String] = resolver.last.get().map(_.userInfo.username)

  test("an access token logs the request in as its user, on an MCP route") {
    val (token, grantId) = accessToken(Admin)
    server.httpGet("/semantic/catalog", headers = bearer(token), andExpect = Status.Ok)
    val login = resolver.last.get().get
    assert(login.userInfo.username == Admin)
    assert(login.userInfo.organization.map(_.organizationId).contains(OrgId))
    assert(login.session.value == s"oauth:$grantId")
    assert(login.userProfile.map(_.username).contains(Admin))
  }

  test("an access token cannot call a route outside the MCP list, even for an admin") {
    val (token, _) = accessToken(Admin)
    val r = server.httpPut("/semantic/columns", """{"columns":[]}""", headers = bearer(token), andExpect = Status.Forbidden)
    assert(r.contentString.contains("this token can only call RocketBI MCP routes"))
    server.httpGet("/oauth/grants", headers = bearer(token), andExpect = Status.Forbidden)
  }

  test("an expired access token is unauthenticated") {
    val (token, _) = accessToken(Admin, ttlMs = -1000L)
    server.httpGet("/semantic/catalog", headers = bearer(token), andExpect = Status.Unauthorized)
  }

  test("a locked user, or a user removed from the organization, is unauthenticated") {
    server.httpGet("/semantic/catalog", headers = bearer(accessToken(Locked)._1), andExpect = Status.Unauthorized)
    server.httpGet("/semantic/catalog", headers = bearer(accessToken(Gone)._1), andExpect = Status.Unauthorized)
  }

  test("the Bearer scheme is case-insensitive") {
    val (token, _) = accessToken(Admin)
    server.httpGet("/semantic/catalog", headers = Map("Authorization" -> s"bearer $token"), andExpect = Status.Ok)
    assert(lastUsername.contains(Admin))
    server.httpGet("/semantic/catalog", headers = Map("Authorization" -> s"BEARER $token"), andExpect = Status.Ok)
    assert(lastUsername.contains(Admin))
    server.httpGet("/semantic/catalog", headers = Map("Authorization" -> s"bearer  $token"), andExpect = Status.Unauthorized)
  }

  test("a Bearer header without the access prefix is not tried as a session id") {
    server.httpGet("/semantic/catalog", headers = bearer("05c91ec8-719e-41c0-9b52-1846a8eeb921"), andExpect = Status.Unauthorized)
  }

  test("a session id in the Authorization header or the ssid cookie works as before") {
    server.httpGet("/oauth/grants", headers = Map("Authorization" -> "some-session-id"), andExpect = Status.Ok)
    assert(lastUsername.contains("test@gmail.com"))
    server.httpGet("/oauth/grants", headers = Map("Cookie" -> "ssid=some-session-id"), andExpect = Status.Ok)
    assert(lastUsername.contains("test@gmail.com"))
  }

  test("the ssid cookie wins over a Bearer token, as the cookie wins over the header today") {
    val (token, _) = accessToken(Admin)
    server.httpGet("/oauth/grants", headers = bearer(token) + ("Cookie" -> "ssid=some-session-id"), andExpect = Status.Ok)
    assert(lastUsername.contains("test@gmail.com"))
  }

  test("whoami answers the user of an access token") {
    val (token, _) = accessToken(Admin)
    val r = server.httpGet("/oauth/whoami", headers = bearer(token), andExpect = Status.Ok)
    assert(r.contentString == s"""{"username":"$Admin","organization_id":$OrgId}""")
  }

  test("whoami is 401 for an expired or revoked access token") {
    server.httpGet("/oauth/whoami", headers = bearer(accessToken(Admin, ttlMs = -1000L)._1), andExpect = Status.Unauthorized)
    val (revoked, _) = accessToken(Admin)
    assert(Await.result(repo.deleteGrants(OrgId, Admin, "client-1")) > 0)
    server.httpGet("/oauth/whoami", headers = bearer(revoked), andExpect = Status.Unauthorized)
  }

  test("whoami is 403 for a session login") {
    server.httpGet("/oauth/whoami", headers = Map("Authorization" -> "some-session-id"), andExpect = Status.Forbidden)
  }

  test("a failed resolve never logs the token") {
    val context = LoggerFactory.getILoggerFactory.asInstanceOf[LoggerContext]
    val loggers: Seq[Logger] = Seq(context.getLogger(org.slf4j.Logger.ROOT_LOGGER_NAME), context.getLogger("co.datainsider"))
    val appender = new ListAppender[ILoggingEvent]()
    appender.setContext(context)
    appender.start()
    loggers.foreach(_.addAppender(appender))
    try {
      val tokens = Seq(accessToken(Admin, ttlMs = -1000L)._1, accessToken(Locked)._1, accessToken(Gone)._1, "rbi_at_unknown_" + UUID.randomUUID())
      tokens.foreach(t => server.httpGet("/semantic/catalog", headers = bearer(t), andExpect = Status.Unauthorized))
      val lines: Seq[String] = appender.list.asScala.map { e =>
        e.getFormattedMessage + Option(e.getThrowableProxy).map(p => " " + p.getClassName + ": " + p.getMessage).getOrElse("")
      }
      // The removed user's lookup failure is logged, so the check below runs over real resolver output.
      assert(lines.exists(_.contains(Gone)))
      tokens.foreach(t => assert(!lines.exists(_.contains(t)), "a log line contains the token"))
    } finally {
      loggers.foreach(_.detachAppender(appender))
      appender.stop()
    }
  }
}
