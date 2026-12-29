package co.datainsider.bi.controller.filter

import co.datainsider.bi.controller.http.filter.{DirectoryPermissionFilter, ShareTokenParser}
import co.datainsider.bi.domain.Directory
import co.datainsider.bi.service.{DeletedDirectoryService, DirectoryService}
import co.datainsider.caas.user_profile.client.CaasClientService
import co.datainsider.caas.user_profile.controller.http.filter.parser.MockUserContext
import co.datainsider.common.client.domain.permission.{PermissionResult, Permitted, UnPermitted}
import co.datainsider.share.service.PermissionTokenService
import com.twitter.util.Await
import org.mockito.Mockito.mock
import org.scalatest.FunSuite

class DirectoryPermissionFilterTest extends FunSuite {
  private val filter = new DirectoryPermissionFilter(
    mock(classOf[CaasClientService]),
    mock(classOf[DirectoryService]),
    mock(classOf[DeletedDirectoryService]),
    "Token-Id",
    mock(classOf[PermissionTokenService])
  )

  private def checkOwner(username: String, parentId: Long): PermissionResult = {
    val request = MockUserContext.getLoggedInRequest(1L, username)
    request.uri = s"/directories/create?parent_id=$parentId"
    Await.result(filter.requireDirectoryOwner("parent_id").isPermitted(request))
  }

  Seq("My Data" -> Directory.MyData, "Shared" -> Directory.Shared).foreach {
    case (name, rootId) =>
      test(s"the anonymous user does not own the $name root") {
        assert(checkOwner(ShareTokenParser.getAnonymousUserProfile().username, rootId).isInstanceOf[UnPermitted])
      }

      test(s"a user with an account owns the $name root") {
        assert(checkOwner("member@gmail.com", rootId) == Permitted())
      }
  }
}
