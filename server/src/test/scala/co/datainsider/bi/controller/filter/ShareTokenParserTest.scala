package co.datainsider.bi.controller.filter

import co.datainsider.bi.controller.http.filter.ShareTokenParser
import co.datainsider.bi.domain.TokenFullInfo
import co.datainsider.caas.user_profile.client.OrgClientService
import co.datainsider.caas.user_profile.controller.http.filter.parser.MockUserContext
import co.datainsider.caas.user_profile.controller.http.filter.parser.UserContext.{UserAuthField, UserContextSyntax}
import co.datainsider.caas.user_profile.domain.org.Organization
import co.datainsider.share.service.PermissionTokenService
import com.twitter.finagle.Service
import com.twitter.finagle.http.{Request, Response, Status}
import com.twitter.util.{Await, Future}
import org.mockito.Mockito.{mock, verifyZeroInteractions, when}
import org.scalatest.FunSuite

class ShareTokenParserTest extends FunSuite {
  private val tokenKey = "Token-Id"
  private val anonymous = ShareTokenParser.getAnonymousUserProfile().username
  private val okService: Service[Request, Response] = Service.mk(_ => Future.value(Response(Status.Ok)))

  private val orgs: OrgClientService = mock(classOf[OrgClientService])
  when(orgs.getWithDomain("acme")).thenReturn(
    Future.value(Organization(1L, "owner@gmail.com", "Data Insider", "acme", isActive = true))
  )

  private val tokens: PermissionTokenService = mock(classOf[PermissionTokenService])
  when(tokens.getFullInfo("known")).thenReturn(
    Future.value(Some(TokenFullInfo("directory", "8", "known", "owner@gmail.com", Seq("0:directory:view:8"))))
  )
  when(tokens.getFullInfo("unknown")).thenReturn(Future.None)
  when(tokens.getFullInfo("broken")).thenReturn(Future.exception(new RuntimeException("database is down")))

  private def parse(request: Request, service: PermissionTokenService = tokens): Response =
    Await.result(new ShareTokenParser(orgs, service, tokenKey).apply(request, okService))

  private def guestRequest(token: Option[String]): Request = {
    val request = Request()
    request.host = "acme.datainsider.co"
    request.ctx.update(UserAuthField, None)
    token.foreach(request.headerMap.set(tokenKey, _))
    request
  }

  test("an existing token logs the request in as the anonymous user") {
    val request = guestRequest(Some("known"))
    assert(parse(request).status == Status.Ok)
    assert(request.currentUsername == anonymous)
    assert(request.currentOrganizationId.contains(1L))
  }

  test("an unknown token leaves the request without a user") {
    val request = guestRequest(Some("unknown"))
    assert(parse(request).status == Status.Ok)
    assert(request.ctx(UserAuthField).isEmpty)
  }

  test("a failed token lookup leaves the request without a user and the request goes on") {
    val request = guestRequest(Some("broken"))
    assert(parse(request).status == Status.Ok)
    assert(request.ctx(UserAuthField).isEmpty)
  }

  test("a request without a token stays without a user") {
    val request = guestRequest(None)
    assert(parse(request).status == Status.Ok)
    assert(request.ctx(UserAuthField).isEmpty)
  }

  test("a logged in user is kept and the token is not looked up") {
    val untouched = mock(classOf[PermissionTokenService])
    val request = MockUserContext.getLoggedInRequest(1L, "member@gmail.com")
    request.headerMap.set(tokenKey, "known")
    assert(parse(request, untouched).status == Status.Ok)
    assert(request.currentUsername == "member@gmail.com")
    verifyZeroInteractions(untouched)
  }

  test("only the user of a share token is anonymous") {
    assert(ShareTokenParser.isAnonymous(anonymous))
    assert(!ShareTokenParser.isAnonymous("member@gmail.com"))
  }
}
