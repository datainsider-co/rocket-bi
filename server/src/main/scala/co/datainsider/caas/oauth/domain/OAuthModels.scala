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
