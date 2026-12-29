package co.datainsider.bi.controller.filter

import co.datainsider.bi.LogCapture.logsOf
import co.datainsider.bi.controller.http.filter.{
  DashboardPermissionFilter,
  DirectoryPermissionFilter,
  PermissionValidator,
  ShareTokenParser
}
import co.datainsider.bi.service.{DashboardService, DeletedDirectoryService, DirectoryService}
import co.datainsider.caas.user_profile.client.{CaasClientService, OrgAuthorizationClientService}
import co.datainsider.caas.user_profile.controller.http.filter.parser.MockUserContext
import co.datainsider.common.client.domain.permission.{PermissionResult, Permitted, UnPermitted}
import co.datainsider.share.service.{DirectoryPermissionServiceImplV2, InMemoryPermissionTokens}
import com.twitter.util.{Await, Future}
import org.mockito.Mockito.{mock, when}
import org.scalatest.FunSuite

/** Dashboard 5 is in folder 12, whose parents are 1 and 8. */
class TokenPermissionFilterTest extends FunSuite {
  private val tokenKey = "Token-Id"

  private val directories: DirectoryService = mock(classOf[DirectoryService])
  when(directories.listParentIds(1L, 12L)).thenReturn(Future.value(Array(1L, 8L, 12L)))

  private val dashboards: DashboardService = mock(classOf[DashboardService])
  when(dashboards.getDirectoryId(1L, 5L)).thenReturn(Future.value(12L))

  private val permissions = DirectoryPermissionServiceImplV2(
    directories,
    mock(classOf[OrgAuthorizationClientService]),
    InMemoryPermissionTokens(
      "edit-8" -> Seq("1:directory:view:8", "1:directory:edit:8"),
      "view-9" -> Seq("1:directory:view:9")
    )
  )

  private val dashboardFilter =
    new DashboardPermissionFilter(mock(classOf[CaasClientService]), dashboards, tokenKey, permissions)
  private val directoryFilter = new DirectoryPermissionFilter(
    mock(classOf[CaasClientService]),
    directories,
    mock(classOf[DeletedDirectoryService]),
    tokenKey,
    permissions
  )

  private def check(validator: PermissionValidator, id: Long, token: Option[String]): PermissionResult = {
    val request = MockUserContext.getLoggedInRequest(1L, ShareTokenParser.getAnonymousUserProfile().username)
    request.uri = s"/resource?id=$id"
    token.foreach(request.headerMap.set(tokenKey, _))
    Await.result(validator.isPermitted(request))
  }

  Seq[(String, String => PermissionValidator, Long, Class[_])](
    ("dashboard", dashboardFilter.requireTokenPermission(_, "id"), 5L, classOf[DashboardPermissionFilter]),
    ("directory", directoryFilter.requireTokenPermission(_, "id"), 12L, classOf[DirectoryPermissionFilter])
  ).foreach {
    case (name, requireToken, id, filterClass) =>
      test(s"$name: a token on a parent folder is enough to view") {
        assert(check(requireToken("view"), id, Some("edit-8")) == Permitted())
      }

      test(s"$name: a token on a parent folder is not enough to edit") {
        assert(check(requireToken("edit"), id, Some("edit-8")).isInstanceOf[UnPermitted])
      }

      test(s"$name: a token on another folder is refused and not written to the log") {
        val messages = logsOf(filterClass) {
          assert(check(requireToken("view"), id, Some("view-9")).isInstanceOf[UnPermitted])
        }
        assert(messages.exists(_.contains("view on directory 12")))
        assert(!messages.exists(_.contains("view-9")))
      }

      test(s"$name: a request without a token is refused") {
        assert(check(requireToken("view"), id, None) == UnPermitted("Token is required"))
      }
  }
}
