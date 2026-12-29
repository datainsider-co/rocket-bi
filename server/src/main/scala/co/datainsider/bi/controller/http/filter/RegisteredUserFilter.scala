package co.datainsider.bi.controller.http.filter

import co.datainsider.caas.user_profile.controller.http.filter.parser.UserContext.UserContextSyntax
import co.datainsider.common.client.exception.UnAuthorizedError
import com.twitter.finagle.http.{Request, Response}
import com.twitter.finagle.{Service, SimpleFilter}
import com.twitter.util.Future

/** Only lets a user with an account through; a request logged in with a share token is not allowed. */
class RegisteredUserFilter extends SimpleFilter[Request, Response] {
  override def apply(request: Request, service: Service[Request, Response]): Future[Response] = {
    if (ShareTokenParser.isAnonymous(request.currentUsername)) {
      Future.exception(UnAuthorizedError("You do not have permissions to perform this action!"))
    } else {
      service(request)
    }
  }
}
