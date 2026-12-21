package co.datainsider.caas.oauth.repository

import co.datainsider.bi.util.Implicits.FutureEnhance
import co.datainsider.caas.oauth.domain.{AuthCode, Grant, OAuthClient, OAuthToken}
import co.datainsider.caas.user_caas.services.DataInsiderIntegrationTest

class OAuthRepositoryTest extends DataInsiderIntegrationTest {

  val repository: OAuthRepository = injector.instance[OAuthRepository]

  private val orgId = 1L
  private val user = "oauth-user"
  private val clientA = OAuthClient("client-a", "Client A", Seq("https://a.example/cb", "http://localhost/cb"), 1000L)
  private val clientB = OAuthClient("client-b", "Client B", Seq("https://b.example/cb"), 2000L)

  private def token(
      hash: String,
      kind: String,
      grantId: String,
      client: String,
      createdAt: Long,
      expiresAt: Long = 9999L,
      org: Long = orgId,
      username: String = user
  ): OAuthToken =
    OAuthToken(hash, kind, grantId, client, org, username, "mcp", "https://rb.example/mcp", expiresAt, createdAt)

  private val now = 5000L

  test("insertClient then getClient returns the client with redirect uris in order") {
    repository.insertClient(clientA).syncGet()
    assert(repository.getClient("client-a").syncGet().contains(clientA))
    assert(repository.getClient("unknown").syncGet().isEmpty)
  }

  test("takeCode returns the code once") {
    val code = AuthCode("c" * 64, "client-a", orgId, user, "https://a.example/cb", "challenge", "mcp", "res", 5000L)
    repository.insertCode(code).syncGet()
    assert(repository.takeCode(code.codeHash).syncGet().contains(code))
    assert(repository.takeCode(code.codeHash).syncGet().isEmpty)
  }

  test("grants: list, touch and delete per client") {
    repository.insertClient(clientB).syncGet()
    val a1 = token("a" * 63 + "1", "access", "grant-a", "client-a", 100L)
    val a2 = token("a" * 63 + "2", "refresh", "grant-a", "client-a", 200L)
    val b1 = token("b" * 63 + "1", "access", "grant-b", "client-b", 300L)
    repository.insertTokens(Seq(a1, a2)).syncGet()
    repository.insertTokens(Seq(b1)).syncGet()
    assert(repository.getToken(a1.tokenHash).syncGet().contains(a1))

    assert(repository.listGrants(orgId, user, now).syncGet() == Seq(
      Grant("client-a", "Client A", 100L, None),
      Grant("client-b", "Client B", 300L, None)
    ))

    repository.touchGrant("grant-a", 400L).syncGet()
    repository.touchGrant("grant-a", 500L).syncGet()
    assert(repository.listGrants(orgId, user, now).syncGet().map(g => g.clientId -> g.lastUsedAt) ==
      Seq("client-a" -> Some(400L), "client-b" -> None), "a touch within 60 s of the last one is skipped")
    repository.touchGrant("grant-a", 60401L).syncGet()
    assert(repository.listGrants(orgId, user, now).syncGet().map(g => g.clientId -> g.lastUsedAt) ==
      Seq("client-a" -> Some(60401L), "client-b" -> None))

    assert(repository.deleteGrants(orgId, user, "client-a").syncGet() == 2)
    assert(repository.getToken(a1.tokenHash).syncGet().isEmpty)
    assert(repository.getToken(a2.tokenHash).syncGet().isEmpty)
    assert(repository.getToken(b1.tokenHash).syncGet().contains(b1))
    assert(repository.listGrants(orgId, user, now).syncGet().map(_.clientId) == Seq("client-b"))

    assert(repository.deleteToken(b1.tokenHash).syncGet())
    assert(!repository.deleteToken(b1.tokenHash).syncGet())
  }

  test("listGrants keeps only grants with a token that has not expired") {
    val c = OAuthClient("client-exp", "Client Exp", Seq("https://e.example/cb"), 1000L)
    repository.insertClient(c).syncGet()
    val u = "oauth-exp-user"
    repository.insertTokens(Seq(token("e" * 63 + "1", "access", "grant-e", c.clientId, 100L, expiresAt = 3000L, username = u))).syncGet()
    repository.insertTokens(Seq(token("e" * 63 + "2", "refresh", "grant-e", c.clientId, 100L, expiresAt = 6000L, username = u))).syncGet()
    assert(repository.listGrants(orgId, u, 5000L).syncGet().map(_.clientId) == Seq(c.clientId))
    assert(repository.listGrants(orgId, u, 6000L).syncGet().isEmpty)
  }

  test("listGrants and deleteGrants only see the given user of the given organization") {
    val c = OAuthClient("client-scope", "Client Scope", Seq("https://s.example/cb"), 1000L)
    repository.insertClient(c).syncGet()
    val u = "oauth-scope-user"
    val mine = token("s" * 63 + "1", "access", "grant-s1", c.clientId, 100L, username = u)
    val otherUser = token("s" * 63 + "2", "access", "grant-s2", c.clientId, 50L, username = "oauth-scope-other")
    val otherOrg = token("s" * 63 + "3", "access", "grant-s3", c.clientId, 60L, org = 2L, username = u)
    repository.insertTokens(Seq(mine, otherUser, otherOrg)).syncGet()

    assert(repository.listGrants(orgId, u, now).syncGet() == Seq(Grant(c.clientId, "Client Scope", 100L, None)))
    assert(repository.deleteGrants(orgId, u, c.clientId).syncGet() == 1)
    assert(repository.getToken(otherUser.tokenHash).syncGet().contains(otherUser))
    assert(repository.getToken(otherOrg.tokenHash).syncGet().contains(otherOrg))
    assert(repository.listGrants(orgId, "oauth-scope-other", now).syncGet().map(_.clientId) == Seq(c.clientId))
    assert(repository.listGrants(2L, u, now).syncGet().map(_.clientId) == Seq(c.clientId))
  }

  test("deleteExpiredAccessTokens removes only the grant's expired access tokens") {
    val old = token("x" * 63 + "1", "access", "grant-x", "client-a", 100L, expiresAt = 4000L)
    val live = token("x" * 63 + "2", "access", "grant-x", "client-a", 200L, expiresAt = 8000L)
    val refresh = token("x" * 63 + "3", "refresh", "grant-x", "client-a", 100L, expiresAt = 4000L)
    val otherGrant = token("x" * 63 + "4", "access", "grant-y", "client-a", 100L, expiresAt = 4000L)
    repository.insertTokens(Seq(old, live, refresh, otherGrant)).syncGet()

    assert(repository.deleteExpiredAccessTokens("grant-x", 5000L).syncGet() == 1)
    assert(repository.getToken(old.tokenHash).syncGet().isEmpty)
    assert(repository.getToken(live.tokenHash).syncGet().contains(live))
    assert(repository.getToken(refresh.tokenHash).syncGet().contains(refresh))
    assert(repository.getToken(otherGrant.tokenHash).syncGet().contains(otherGrant))
  }

  test("deleteExpired removes expired codes and tokens and keeps live ones") {
    val deadCode = AuthCode("d" * 63 + "1", "client-a", orgId, user, "https://a.example/cb", "challenge", "mcp", "res", 100000L)
    val liveCode = AuthCode("d" * 63 + "2", "client-a", orgId, user, "https://a.example/cb", "challenge", "mcp", "res", 300000L)
    val deadToken = token("d" * 63 + "3", "access", "grant-d", "client-a", 100L, expiresAt = 100000L)
    val liveToken = token("d" * 63 + "4", "refresh", "grant-d", "client-a", 100L, expiresAt = 300000L)
    repository.insertCode(deadCode).syncGet()
    repository.insertCode(liveCode).syncGet()
    repository.insertTokens(Seq(deadToken, liveToken)).syncGet()

    assert(repository.deleteExpired(200000L).syncGet() >= 2)
    assert(repository.getToken(deadToken.tokenHash).syncGet().isEmpty)
    assert(repository.getToken(liveToken.tokenHash).syncGet().contains(liveToken))
    assert(repository.takeCode(deadCode.codeHash).syncGet().isEmpty)
    assert(repository.takeCode(liveCode.codeHash).syncGet().contains(liveCode))
  }
}
