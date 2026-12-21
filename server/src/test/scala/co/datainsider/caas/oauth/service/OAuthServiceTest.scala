package co.datainsider.caas.oauth.service

import co.datainsider.caas.oauth.domain._
import com.twitter.util.{Await, Future}
import org.scalatest.{BeforeAndAfterEach, FunSuite}

class OAuthServiceTest extends FunSuite with BeforeAndAfterEach {
  private val resource = "https://rb.example/mcp"
  private val config = OAuthConfig("https://rb.example", resource, "/api", 60000L, 3600000L, 2592000000L)
  private val verifier = "dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk"
  private val challenge = "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"
  private val redirect = "https://claude.ai/cb"
  private val orgId = 7L
  private val user = "alice"

  private var clock = 1000000L
  private var repo = new InMemoryOAuthRepository
  private var service: OAuthService = _

  override def beforeEach(): Unit = {
    clock = 1000000L
    repo = new InMemoryOAuthRepository
    service = new OAuthServiceImpl(repo, config, () => clock)
  }

  private def await[T](f: Future[T]): T = Await.result(f)

  private def errorOf(f: => Future[_]): OAuthError =
    intercept[OAuthError](Await.result(f))

  private def params(c: OAuthClient, uri: String = redirect): AuthorizeParams =
    AuthorizeParams(c.clientId, uri, challenge, "S256", Some("mcp"), Some(resource))

  private def registered(): OAuthClient = await(service.register(Some("Claude"), Seq(redirect)))

  private def approved(c: OAuthClient): String = await(service.approve(params(c), orgId, user))

  private def tokensFor(c: OAuthClient): TokenResponse =
    await(service.exchangeCode(c.clientId, approved(c), redirect, verifier))

  test("register defaults the name to the host of the first redirect uri and rejects bad metadata") {
    val c = await(service.register(None, Seq("https://claude.ai/cb", "http://localhost:1/x")))
    assert(c.clientName == "claude.ai")
    assert(c.clientId.matches("[0-9a-f-]{36}"))
    assert(await(repo.getClient(c.clientId)).contains(c))
    assert(errorOf(service.register(Some("x"), Seq("http://evil.com/cb"))).error == "invalid_redirect_uri")
    assert(errorOf(service.register(Some("x"), Seq.empty)).error == "invalid_redirect_uri")
    assert(errorOf(service.register(Some("n" * 256), Seq(redirect))).error == "invalid_client_metadata")
  }

  test("check rejects unknown client, unregistered redirect, plain method and foreign resource") {
    val c = registered()
    assert(await(service.check(params(c))) == c)
    assert(errorOf(service.check(params(c).copy(clientId = "nope"))).error == "invalid_client")
    assert(errorOf(service.check(params(c, "https://evil.com/cb"))).error == "invalid_request")
    assert(errorOf(service.check(params(c).copy(codeChallengeMethod = "plain"))).error == "invalid_request")
    assert(errorOf(service.check(params(c).copy(codeChallenge = ""))).error == "invalid_request")
    assert(errorOf(service.check(params(c).copy(resource = Some("https://other/mcp")))).error == "invalid_target")
    assert(await(service.check(params(c).copy(resource = None, scope = Some("admin")))) == c)
  }

  test("full flow issues tokens and resolves the principal") {
    val c = registered()
    val t = tokensFor(c)
    assert(t.accessToken.startsWith("rbi_at_"))
    assert(t.refreshToken.startsWith("rbi_rt_"))
    assert(t.tokenType == "Bearer" && t.expiresIn == 3600L && t.scope == "mcp")
    val p = await(service.resolveAccessToken(t.accessToken)).get
    assert(p.orgId == orgId && p.username == user && p.clientId == c.clientId && p.grantId.nonEmpty)
  }

  test("stored code and tokens are hashes, not the raw values") {
    val c = registered()
    val code = approved(c)
    assert(code.startsWith("rbi_code_"))
    assert(await(repo.takeCode(code)).isEmpty)
    val t = tokensFor(c)
    assert(await(repo.getToken(t.accessToken)).isEmpty)
    assert(await(repo.getToken(OAuthTokens.sha256Hex(t.accessToken))).exists(_.kind == "access"))
    assert(await(repo.getToken(OAuthTokens.sha256Hex(t.refreshToken))).exists(_.kind == "refresh"))
  }

  test("a code can be exchanged only once") {
    val c = registered()
    val code = approved(c)
    await(service.exchangeCode(c.clientId, code, redirect, verifier))
    assert(errorOf(service.exchangeCode(c.clientId, code, redirect, verifier)).error == "invalid_grant")
  }

  test("a wrong verifier burns the code") {
    val c = registered()
    val code = approved(c)
    assert(errorOf(service.exchangeCode(c.clientId, code, redirect, "x" * 43)).error == "invalid_grant")
    assert(errorOf(service.exchangeCode(c.clientId, code, redirect, verifier)).error == "invalid_grant")
  }

  test("an expired code, a different redirect uri or a different client is invalid_grant") {
    val c = registered()
    val other = registered()
    val expired = approved(c)
    clock += 60001L
    assert(errorOf(service.exchangeCode(c.clientId, expired, redirect, verifier)).error == "invalid_grant")
    assert(errorOf(service.exchangeCode(c.clientId, approved(c), "https://claude.ai/other", verifier)).error == "invalid_grant")
    assert(errorOf(service.exchangeCode(other.clientId, approved(c), redirect, verifier)).error == "invalid_grant")
    assert(errorOf(service.exchangeCode(c.clientId, "rbi_code_unknown", redirect, verifier)).error == "invalid_grant")
  }

  test("a takeCode failure surfaces as invalid_grant") {
    val c = registered()
    val code = approved(c)
    repo.failTakeCode = true
    val e = errorOf(service.exchangeCode(c.clientId, code, redirect, verifier))
    assert(e.error == "invalid_grant" && e.status == 400)
    assert(!e.description.contains(code))
  }

  test("refresh rotates the token inside the grant and rejects the old one") {
    val c = registered()
    val t1 = tokensFor(c)
    val grant = await(service.resolveAccessToken(t1.accessToken)).get.grantId
    val t2 = await(service.refresh(c.clientId, t1.refreshToken))
    assert(t2.refreshToken != t1.refreshToken && t2.accessToken != t1.accessToken)
    assert(errorOf(service.refresh(c.clientId, t1.refreshToken)).error == "invalid_grant")
    assert(await(service.resolveAccessToken(t1.accessToken)).isDefined)
    assert(await(service.resolveAccessToken(t2.accessToken)).get.grantId == grant)
    val t3 = await(service.refresh(c.clientId, t2.refreshToken))
    assert(t3.refreshToken != t2.refreshToken)
  }

  test("refresh rejects other clients, expired tokens and access tokens") {
    val c = registered()
    val other = registered()
    val t = tokensFor(c)
    assert(errorOf(service.refresh(other.clientId, t.refreshToken)).error == "invalid_grant")
    assert(errorOf(service.refresh(c.clientId, t.accessToken)).error == "invalid_grant")
    clock += 2592000001L
    assert(errorOf(service.refresh(c.clientId, t.refreshToken)).error == "invalid_grant")
  }

  test("access token expires after one hour and a refresh token never resolves") {
    val c = registered()
    val t = tokensFor(c)
    assert(await(service.resolveAccessToken(t.refreshToken)).isEmpty)
    assert(await(service.resolveAccessToken("garbage")).isEmpty)
    clock += 3600001L
    assert(await(service.resolveAccessToken(t.accessToken)).isEmpty)
  }

  test("revoke kills access and refresh tokens at once") {
    val c = registered()
    val t = tokensFor(c)
    assert(!await(service.revoke(orgId, "bob", c.clientId)))
    assert(await(service.revoke(orgId, user, c.clientId)))
    assert(await(service.resolveAccessToken(t.accessToken)).isEmpty)
    assert(errorOf(service.refresh(c.clientId, t.refreshToken)).error == "invalid_grant")
    assert(await(service.listGrants(orgId, user)).isEmpty)
  }

  test("resolveAccessToken records last use for listGrants") {
    val c = registered()
    val t = tokensFor(c)
    assert(await(service.listGrants(orgId, user)).map(_.lastUsedAt) == Seq(None))
    clock += 5000L
    await(service.resolveAccessToken(t.accessToken))
    val grants = await(service.listGrants(orgId, user))
    assert(grants.map(g => (g.clientId, g.clientName, g.lastUsedAt)) == Seq((c.clientId, "Claude", Some(clock))))
  }

  test("last use is recorded at most once a minute") {
    val c = registered()
    val t = tokensFor(c)
    val first = clock + 5000L
    clock = first
    await(service.resolveAccessToken(t.accessToken))
    clock = first + 59999L
    await(service.resolveAccessToken(t.accessToken))
    assert(await(service.listGrants(orgId, user)).map(_.lastUsedAt) == Seq(Some(first)))
    clock = first + 60001L
    await(service.resolveAccessToken(t.accessToken))
    assert(await(service.listGrants(orgId, user)).map(_.lastUsedAt) == Seq(Some(clock)))
  }

  test("listGrants hides a grant whose tokens have all expired") {
    val c = registered()
    tokensFor(c)
    clock += 3600001L
    assert(await(service.listGrants(orgId, user)).map(_.clientId) == Seq(c.clientId), "the refresh token still lives")
    clock += 2592000000L
    assert(await(service.listGrants(orgId, user)).isEmpty)
  }

  test("refresh deletes the grant's expired access tokens and keeps grantedAt") {
    val c = registered()
    val grantedAt = clock
    val t1 = tokensFor(c)
    clock += 3600001L
    val t2 = await(service.refresh(c.clientId, t1.refreshToken))
    assert(await(repo.getToken(OAuthTokens.sha256Hex(t1.accessToken))).isEmpty)
    assert(await(service.listGrants(orgId, user)).map(_.grantedAt) == Seq(grantedAt))
    clock += 3600001L
    await(service.refresh(c.clientId, t2.refreshToken))
    assert(await(repo.getToken(OAuthTokens.sha256Hex(t2.accessToken))).isEmpty)
    assert(await(service.listGrants(orgId, user)).map(_.grantedAt) == Seq(grantedAt))
  }

  test("approve deletes expired codes and tokens and ignores a cleanup failure") {
    val c = registered()
    val t = tokensFor(c)
    clock += 2592000001L
    approved(c)
    assert(await(repo.getToken(OAuthTokens.sha256Hex(t.accessToken))).isEmpty)
    assert(await(repo.getToken(OAuthTokens.sha256Hex(t.refreshToken))).isEmpty)
    repo.failDeleteExpired = true
    assert(approved(c).startsWith("rbi_code_"))
  }
}
