package co.datainsider.caas.oauth.domain

case class OAuthClient(clientId: String, clientName: String, redirectUris: Seq[String], createdAt: Long)

case class AuthCode(
    codeHash: String,
    clientId: String,
    orgId: Long,
    username: String,
    redirectUri: String,
    codeChallenge: String,
    scope: String,
    resource: String,
    expiresAt: Long
)

/** @param kind "access" or "refresh" */
case class OAuthToken(
    tokenHash: String,
    kind: String,
    grantId: String,
    clientId: String,
    orgId: Long,
    username: String,
    scope: String,
    resource: String,
    expiresAt: Long,
    createdAt: Long
)

case class Grant(clientId: String, clientName: String, grantedAt: Long, lastUsedAt: Option[Long])

/** OAuth failure; `error` is the RFC 6749 error code, `description` must never contain a token, code or verifier. */
case class OAuthError(error: String, description: String, status: Int = 400) extends Exception(description)

case class OAuthConfig(
    issuer: String,
    resource: String,
    apiPrefix: String,
    codeTtlMs: Long,
    accessTtlMs: Long,
    refreshTtlMs: Long
)

case class AuthorizeParams(
    clientId: String,
    redirectUri: String,
    codeChallenge: String,
    codeChallengeMethod: String,
    scope: Option[String],
    resource: Option[String]
)

case class TokenResponse(accessToken: String, tokenType: String, expiresIn: Long, refreshToken: String, scope: String)

case class OAuthPrincipal(orgId: Long, username: String, clientId: String, grantId: String)
