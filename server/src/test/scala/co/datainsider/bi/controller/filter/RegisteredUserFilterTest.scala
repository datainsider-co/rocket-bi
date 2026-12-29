package co.datainsider.bi.controller.filter

import co.datainsider.bi.controller.http.filter.{RegisteredUserFilter, ShareTokenParser}
import co.datainsider.caas.user_profile.controller.http.filter.parser.MockUserContext
import co.datainsider.common.client.exception.UnAuthorizedError
import com.twitter.finagle.Service
import com.twitter.finagle.http.{Request, Response, Status}
import com.twitter.util.{Await, Future}
import org.scalatest.FunSuite

class RegisteredUserFilterTest extends FunSuite {
  private val okService: Service[Request, Response] = Service.mk(_ => Future.value(Response(Status.Ok)))

  private def call(username: String): Response =
    Await.result(new RegisteredUserFilter().apply(MockUserContext.getLoggedInRequest(1L, username), okService))

  test("the anonymous user is not allowed") {
    val error = intercept[UnAuthorizedError](call(ShareTokenParser.getAnonymousUserProfile().username))
    assert(error.reason == "not_allowed")
  }

  test("a user with an account goes through") {
    assert(call("member@gmail.com").status == Status.Ok)
  }
}
