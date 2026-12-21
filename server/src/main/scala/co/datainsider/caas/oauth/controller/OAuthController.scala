package co.datainsider.caas.oauth.controller

import co.datainsider.caas.oauth.domain.{OAuthConfig, OAuthError}
import co.datainsider.caas.oauth.service.OAuthService
import co.datainsider.caas.user_profile.controller.http.filter.parser.UserContext.{OAuthPrincipalField, UserContextSyntax}
import co.datainsider.common.client.exception.InsufficientPermissionError
import com.twitter.finagle.http.{Request, Response}
import com.twitter.finatra.http.Controller
import com.twitter.util.Future

import java.net.{URLDecoder, URLEncoder}
import javax.inject.Inject

class OAuthController @Inject() (service: OAuthService, config: OAuthConfig) extends Controller {

  get("/.well-known/oauth-authorization-server") { _: Request =>
    OAuthMetadata(
      issuer = config.issuer,
      authorizationEndpoint = config.issuer + "/oauth/authorize",
      tokenEndpoint = config.issuer + config.apiPrefix + "/oauth/token",
      registrationEndpoint = config.issuer + config.apiPrefix + "/oauth/register",
      responseTypesSupported = Seq("code"),
      grantTypesSupported = Seq("authorization_code", "refresh_token"),
      codeChallengeMethodsSupported = Seq("S256"),
      tokenEndpointAuthMethodsSupported = Seq("none"),
      scopesSupported = Seq("mcp")
    )
  }

  post("/oauth/register") { request: RegisterClientRequest =>
    rfcErrors(false) {
      service.register(request.clientName, request.redirectUris).map { c =>
        response.created(RegisterClientResponse(c.clientId, c.clientName, c.redirectUris))
      }
    }
  }

  post("/oauth/token") { request: Request =>
    rfcErrors(true) {
      // Secrets belong in the POST body (RFC 6749 §3.2); a query string would reach the access log.
      val form: Map[String, String] = formBody(request)
      def param(name: String): Future[String] =
        form.get(name).filter(_.nonEmpty) match {
          case Some(v) => Future.value(v)
          case None    => Future.exception(OAuthError("invalid_request", s"Missing parameter: $name"))
        }

      val tokens = (if (request.uri.contains("?")) {
                      Future.exception[Unit](OAuthError("invalid_request", "Parameters must be sent in the request body, not the query string"))
                    } else Future.Unit).flatMap(_ => param("grant_type")).flatMap {
        case "authorization_code" =>
          for {
            clientId <- param("client_id")
            code <- param("code")
            redirectUri <- param("redirect_uri")
            verifier <- param("code_verifier")
            token <- service.exchangeCode(clientId, code, redirectUri, verifier)
          } yield token
        case "refresh_token" =>
          for {
            clientId <- param("client_id")
            refreshToken <- param("refresh_token")
            token <- service.refresh(clientId, refreshToken)
          } yield token
        case _ => Future.exception(OAuthError("unsupported_grant_type", "grant_type must be authorization_code or refresh_token"))
      }
      tokens.map(t => response.ok(t))
    }
  }

  post("/oauth/authorize/check") { request: AuthorizeRequest =>
    rfcErrors(false) {
      request.request.ensureLoggedIn
      service.check(request.params).map { client =>
        response.ok(
          AuthorizeCheckResponse(
            client.clientName,
            request.redirectUri,
            request.request.currentUsername,
            request.request.currentOrganization.map(_.name).getOrElse("")
          )
        )
      }
    }
  }

  post("/oauth/authorize/approve") { request: AuthorizeRequest =>
    rfcErrors(false) {
      request.request.ensureLoggedIn
      service.approve(request.params, request.request.getOrganizationId(), request.request.currentUsername).map { code =>
        val query: Seq[(String, String)] = ("code" -> code) +: request.state.map("state" -> _).toSeq
        response.ok(ApproveResponse(appendQuery(request.redirectUri, query)))
      }
    }
  }

  get("/oauth/grants") { request: Request =>
    request.ensureLoggedIn
    service.listGrants(request.getOrganizationId(), request.currentUsername)
  }

  delete("/oauth/grants/:client_id") { request: RevokeGrantRequest =>
    request.request.ensureLoggedIn
    service
      .revoke(request.request.getOrganizationId(), request.request.currentUsername, request.clientId)
      .map(_ => Map("success" -> true))
  }

  /** Who an access token belongs to; the MCP server calls it to answer 401 for an expired or revoked token. */
  get("/oauth/whoami") { request: Request =>
    request.ensureLoggedIn
    request.ctx(OAuthPrincipalField) match {
      case Some(p) => Map("username" -> p.username, "organization_id" -> p.orgId)
      case None    => throw InsufficientPermissionError("whoami needs an OAuth access token")
    }
  }

  /** Maps [[OAuthError]] to the RFC 6749 §5.2 body. On the token endpoint `invalid_client` is a 401 and nothing is cached. */
  private def rfcErrors(tokenEndpoint: Boolean)(body: => Future[Response]): Future[Response] =
    Future
      .value(())
      .flatMap(_ => body)
      .rescue {
        case e: OAuthError =>
          val status = if (tokenEndpoint && e.error == "invalid_client") 401 else e.status
          Future.value(response.status(status).json(Map("error" -> e.error, "error_description" -> e.description)))
      }
      .map { r =>
        if (tokenEndpoint) r.headerMap.set("Cache-Control", "no-store")
        r
      }

  /** Only an `application/x-www-form-urlencoded` body is read; query parameters are never consulted. */
  private def formBody(request: Request): Map[String, String] =
    if (!request.mediaType.exists(_.equalsIgnoreCase("application/x-www-form-urlencoded"))) Map.empty
    else
      request.contentString
        .split("&")
        .filter(_.nonEmpty)
        .map { kv =>
          val Array(k, v) = (kv.split("=", 2) :+ "").take(2)
          URLDecoder.decode(k, "UTF-8") -> URLDecoder.decode(v, "UTF-8")
        }
        .toMap

  private def appendQuery(uri: String, params: Seq[(String, String)]): String = {
    val encoded = params.map { case (k, v) => URLEncoder.encode(k, "UTF-8") + "=" + URLEncoder.encode(v, "UTF-8") }.mkString("&")
    uri + (if (uri.contains("?")) "&" else "?") + encoded
  }
}
