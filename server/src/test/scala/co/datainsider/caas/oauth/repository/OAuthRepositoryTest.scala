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

  private def token(hash: String, kind: String, grantId: String, client: String, createdAt: Long): OAuthToken =
    OAuthToken(hash, kind, grantId, client, orgId, user, "mcp", "https://rb.example/mcp", 9999L, createdAt)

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

    assert(repository.listGrants(orgId, user).syncGet() == Seq(
      Grant("client-a", "Client A", 100L, None),
      Grant("client-b", "Client B", 300L, None)
    ))

    repository.touchGrant("grant-a", 400L).syncGet()
    repository.touchGrant("grant-a", 500L).syncGet()
    assert(repository.listGrants(orgId, user).syncGet().map(g => g.clientId -> g.lastUsedAt) ==
      Seq("client-a" -> Some(500L), "client-b" -> None))

    assert(repository.deleteGrants(orgId, user, "client-a").syncGet() == 2)
    assert(repository.getToken(a1.tokenHash).syncGet().isEmpty)
    assert(repository.getToken(a2.tokenHash).syncGet().isEmpty)
    assert(repository.getToken(b1.tokenHash).syncGet().contains(b1))
    assert(repository.listGrants(orgId, user).syncGet().map(_.clientId) == Seq("client-b"))

    assert(repository.deleteToken(b1.tokenHash).syncGet())
    assert(!repository.deleteToken(b1.tokenHash).syncGet())
  }
}
