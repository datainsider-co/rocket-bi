package co.datainsider.caas.oauth.service

import co.datainsider.caas.oauth.domain._
import co.datainsider.caas.oauth.repository.OAuthRepository
import com.twitter.util.Future

import java.net.URI
import java.util.UUID
import scala.util.Try

trait OAuthService {
  def register(clientName: Option[String], redirectUris: Seq[String]): Future[OAuthClient]

  /** Validates an authorization request; fails with [[OAuthError]]. */
  def check(p: AuthorizeParams): Future[OAuthClient]

  /** Returns the raw authorization code. */
  def approve(p: AuthorizeParams, orgId: Long, username: String): Future[String]

  def exchangeCode(clientId: String, code: String, redirectUri: String, verifier: String): Future[TokenResponse]

  def refresh(clientId: String, refreshToken: String): Future[TokenResponse]

  def resolveAccessToken(token: String): Future[Option[OAuthPrincipal]]

  def listGrants(orgId: Long, username: String): Future[Seq[Grant]]

  def revoke(orgId: Long, username: String, clientId: String): Future[Boolean]
}

object OAuthServiceImpl {
  val Scope = "mcp"
  val AccessPrefix = "rbi_at_"
  val RefreshPrefix = "rbi_rt_"
  val CodePrefix = "rbi_code_"
  val MaxClientNameLength = 255
  private val Challenge43 = "[A-Za-z0-9_-]{43}"
}

class OAuthServiceImpl(repo: OAuthRepository, config: OAuthConfig, now: () => Long) extends OAuthService {
  import OAuthServiceImpl._

  override def register(clientName: Option[String], redirectUris: Seq[String]): Future[OAuthClient] =
    RedirectUris.validate(redirectUris) match {
      case Left(reason) => Future.exception(OAuthError("invalid_redirect_uri", reason))
      case Right(uris) =>
        val name: String = clientName.map(_.trim).filter(_.nonEmpty).getOrElse(hostOf(uris.head))
        if (name.length > MaxClientNameLength) {
          Future.exception(OAuthError("invalid_client_metadata", s"client_name must have at most $MaxClientNameLength characters"))
        } else {
          val client = OAuthClient(UUID.randomUUID().toString, name, uris, now())
          repo.insertClient(client).map(_ => client)
        }
    }

  override def check(p: AuthorizeParams): Future[OAuthClient] =
    repo.getClient(p.clientId).flatMap {
      case None => fail("invalid_client", "Unknown client_id")
      case Some(client) if !client.redirectUris.exists(RedirectUris.matches(_, p.redirectUri)) =>
        fail("invalid_request", "redirect_uri is not registered for this client")
      case Some(_) if p.codeChallengeMethod != "S256" => fail("invalid_request", "code_challenge_method must be S256")
      case Some(_) if !p.codeChallenge.matches(Challenge43) => fail("invalid_request", "code_challenge is not a valid S256 challenge")
      case Some(_) if p.resource.exists(_ != config.resource) => fail("invalid_target", "resource is not this server's MCP resource")
      case Some(client) => Future.value(client)
    }

  override def approve(p: AuthorizeParams, orgId: Long, username: String): Future[String] =
    check(p).flatMap { client =>
      val code = OAuthTokens.newToken(CodePrefix)
      val authCode = AuthCode(
        codeHash = OAuthTokens.sha256Hex(code),
        clientId = client.clientId,
        orgId = orgId,
        username = username,
        redirectUri = p.redirectUri,
        codeChallenge = p.codeChallenge,
        scope = Scope,
        resource = config.resource,
        expiresAt = now() + config.codeTtlMs
      )
      repo.insertCode(authCode).map { _ =>
        deleteExpired()
        code
      }
    }

  override def exchangeCode(clientId: String, code: String, redirectUri: String, verifier: String): Future[TokenResponse] =
    repo
      .takeCode(OAuthTokens.sha256Hex(code))
      .rescue { case _ => Future.exception(OAuthError("invalid_grant", "Authorization code is invalid or expired")) }
      .flatMap {
        case Some(c)
            if c.clientId == clientId && c.redirectUri == redirectUri && now() < c.expiresAt &&
              OAuthTokens.verifyPkce(verifier, c.codeChallenge) =>
          issue(UUID.randomUUID().toString, c.clientId, c.orgId, c.username, c.scope, c.resource, now())
        case _ => fail("invalid_grant", "Authorization code is invalid or expired")
      }

  override def refresh(clientId: String, refreshToken: String): Future[TokenResponse] = {
    val hash = OAuthTokens.sha256Hex(refreshToken)
    repo.getToken(hash).flatMap {
      case Some(t) if t.kind == "refresh" && t.clientId == clientId && now() < t.expiresAt =>
        // Only the caller that deletes the token wins, so a refresh token cannot be used twice.
        repo.deleteToken(hash).flatMap {
          case true =>
            // The new refresh token keeps the grant's first created_at, so grantedAt survives the rotation.
            issue(t.grantId, t.clientId, t.orgId, t.username, t.scope, t.resource, t.createdAt).flatMap { response =>
              repo.deleteExpiredAccessTokens(t.grantId, now()).handle { case _ => 0 }.map(_ => response)
            }
          case false => fail("invalid_grant", "Refresh token is invalid or expired")
        }
      case _ => fail("invalid_grant", "Refresh token is invalid or expired")
    }
  }

  override def resolveAccessToken(token: String): Future[Option[OAuthPrincipal]] =
    if (!token.startsWith(AccessPrefix)) Future.value(None)
    else
      repo.getToken(OAuthTokens.sha256Hex(token)).flatMap {
        case Some(t) if t.kind == "access" && now() < t.expiresAt =>
          // Recording the last use must not turn a valid token into a failure.
          repo.touchGrant(t.grantId, now()).handle { case _ => () }.map(_ => Some(OAuthPrincipal(t.orgId, t.username, t.clientId, t.grantId)))
        case _ => Future.value(None)
      }

  override def listGrants(orgId: Long, username: String): Future[Seq[Grant]] = repo.listGrants(orgId, username, now())

  override def revoke(orgId: Long, username: String, clientId: String): Future[Boolean] =
    repo.deleteGrants(orgId, username, clientId).map(_ > 0)

  private def issue(
      grantId: String,
      clientId: String,
      orgId: Long,
      username: String,
      scope: String,
      resource: String,
      grantCreatedAt: Long
  ): Future[TokenResponse] = {
    val access = OAuthTokens.newToken(AccessPrefix)
    val refresh = OAuthTokens.newToken(RefreshPrefix)
    val at = now()
    def token(raw: String, kind: String, ttl: Long, createdAt: Long) =
      OAuthToken(OAuthTokens.sha256Hex(raw), kind, grantId, clientId, orgId, username, scope, resource, at + ttl, createdAt)
    repo
      .insertTokens(
        Seq(token(access, "access", config.accessTtlMs, at), token(refresh, "refresh", config.refreshTtlMs, grantCreatedAt))
      )
      .map(_ => TokenResponse(access, "Bearer", config.accessTtlMs / 1000, refresh, scope))
  }

  /** Opportunistic cleanup of expired rows; a failure must never fail the caller, and is not logged. */
  private def deleteExpired(): Unit =
    Future.value(()).flatMap(_ => repo.deleteExpired(now())).handle { case _ => 0 }

  private def hostOf(uri: String): String = Try(new URI(uri).getHost).toOption.filter(h => h != null && h.nonEmpty).getOrElse(uri)

  private def fail[T](error: String, description: String): Future[T] = Future.exception(OAuthError(error, description))
}
