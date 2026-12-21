package co.datainsider.caas.oauth.controller

import co.datainsider.caas.oauth.domain.AuthorizeParams
import com.twitter.finagle.http.Request
import com.twitter.finatra.http.annotations.RouteParam

import javax.inject.Inject

case class RegisterClientRequest(clientName: Option[String] = None, redirectUris: Seq[String] = Seq.empty)

/** Body of `/oauth/authorize/check` and `/oauth/authorize/approve`; empty defaults are rejected by the service. */
case class AuthorizeRequest(
    clientId: String = "",
    redirectUri: String = "",
    codeChallenge: String = "",
    codeChallengeMethod: String = "",
    scope: Option[String] = None,
    resource: Option[String] = None,
    state: Option[String] = None,
    @Inject request: Request = null
) {
  def params: AuthorizeParams = AuthorizeParams(clientId, redirectUri, codeChallenge, codeChallengeMethod, scope, resource)
}

case class RevokeGrantRequest(@RouteParam clientId: String, @Inject request: Request = null)

case class OAuthMetadata(
    issuer: String,
    authorizationEndpoint: String,
    tokenEndpoint: String,
    registrationEndpoint: String,
    responseTypesSupported: Seq[String],
    grantTypesSupported: Seq[String],
    codeChallengeMethodsSupported: Seq[String],
    tokenEndpointAuthMethodsSupported: Seq[String],
    scopesSupported: Seq[String]
)

case class RegisterClientResponse(
    clientId: String,
    clientName: String,
    redirectUris: Seq[String],
    tokenEndpointAuthMethod: String = "none",
    grantTypes: Seq[String] = Seq("authorization_code", "refresh_token"),
    responseTypes: Seq[String] = Seq("code")
)

case class AuthorizeCheckResponse(clientName: String, redirectUri: String, username: String, organizationName: String)

case class ApproveResponse(redirectTo: String)
