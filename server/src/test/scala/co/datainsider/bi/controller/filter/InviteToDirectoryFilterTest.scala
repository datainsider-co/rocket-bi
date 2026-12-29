package co.datainsider.bi.controller.filter

import co.datainsider.bi.controller.http.filter.{InviteToDirectoryFilter, ShareTokenParser}
import co.datainsider.caas.user_profile.controller.http.filter.parser.MockUserContext
import co.datainsider.share.service.ShareService
import com.twitter.finagle.Service
import com.twitter.finagle.http.{Request, Response, Status}
import com.twitter.util.{Await, Future}
import org.mockito.Mockito.{mock, verify, verifyZeroInteractions, when}
import org.scalatest.FunSuite

class InviteToDirectoryFilterTest extends FunSuite {
  private val tokenKey = "Token-Id"
  private val member = "member@gmail.com"
  private val okService: Service[Request, Response] = Service.mk(_ => Future.value(Response(Status.Ok)))

  private def call(shares: ShareService, username: String, token: Option[String] = Some("view-8")): Response = {
    val request = MockUserContext.getLoggedInRequest(1L, username)
    request.uri = "/directories?id=12"
    token.foreach(request.headerMap.set(tokenKey, _))
    Await.result(new InviteToDirectoryFilter(shares, tokenKey).apply(request, okService))
  }

  private def sharesAnswering(result: Future[Map[String, Boolean]]): ShareService = {
    val shares = mock(classOf[ShareService])
    when(shares.invite(1L, "directory", "12", Seq(member), "view-8")).thenReturn(result)
    shares
  }

  test("a user with an account is invited with the token of the request") {
    val shares = sharesAnswering(Future.value(Map(member -> true)))
    assert(call(shares, member).status == Status.Ok)
    verify(shares).invite(1L, "directory", "12", Seq(member), "view-8")
  }

  test("the anonymous user is not invited") {
    val shares = mock(classOf[ShareService])
    assert(call(shares, ShareTokenParser.getAnonymousUserProfile().username).status == Status.Ok)
    verifyZeroInteractions(shares)
  }

  test("a request without a token invites nobody") {
    val shares = mock(classOf[ShareService])
    assert(call(shares, member, token = None).status == Status.Ok)
    verifyZeroInteractions(shares)
  }

  test("the request goes on when the invite fails") {
    val shares = sharesAnswering(Future.exception(new RuntimeException("database is down")))
    assert(call(shares, member).status == Status.Ok)
  }
}
