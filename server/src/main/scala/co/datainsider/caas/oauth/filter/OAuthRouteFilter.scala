package co.datainsider.caas.oauth.filter

import co.datainsider.caas.oauth.controller.OAuthRoutes
import co.datainsider.caas.user_profile.controller.http.filter.parser.UserContext.OAuthPrincipalField
import co.datainsider.common.client.exception.InsufficientPermissionError
import com.twitter.finagle.http.{Request, Response}
import com.twitter.finagle.{Service, SimpleFilter}
import com.twitter.util.Future

/** A request logged in with an OAuth access token may only reach [[OAuthRoutes.allowed]], whatever the user's roles. */
class OAuthRouteFilter extends SimpleFilter[Request, Response] {
  override def apply(request: Request, service: Service[Request, Response]): Future[Response] =
    request.ctx(OAuthPrincipalField) match {
      case Some(_) if !OAuthRoutes.isAllowed(request.method.toString, request.path) =>
        Future.exception(InsufficientPermissionError("this token can only call RocketBI MCP routes"))
      case _ => service(request)
    }
}
