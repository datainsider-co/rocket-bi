package co.datainsider.share.service

import co.datainsider.bi.domain.TokenFullInfo
import co.datainsider.bi.service.{DashboardService, DirectoryService}
import co.datainsider.caas.user_profile.client.{OrgAuthorizationClientService, ProfileClientService}
import co.datainsider.share.repository.ShareRepository
import com.twitter.util.{Await, Future}
import org.mockito.Matchers.{any, anyBoolean, anyLong, anyString}
import org.mockito.Mockito.{mock, never, verify, verifyZeroInteractions, when}
import org.scalatest.FunSuite

/** The tree 1 -> 8 -> 12, with 9 next to 8. The token is on 8. */
class InviteByTokenTest extends FunSuite {
  private val orgId = 1L
  private val creator = "owner@gmail.com"
  private val member = "member@gmail.com"

  private class Fixture(objectType: String = "directory") {
    val directories: DirectoryService = mock(classOf[DirectoryService])
    when(directories.listParentIds(orgId, 8L)).thenReturn(Future.value(Array(1L, 8L)))
    when(directories.listParentIds(orgId, 9L)).thenReturn(Future.value(Array(1L, 9L)))
    when(directories.listParentIds(orgId, 12L)).thenReturn(Future.value(Array(1L, 8L, 12L)))
    when(directories.listChildrenIds(orgId, 8L)).thenReturn(Future.value(Seq(12L)))
    when(directories.isExistingOwner(orgId, 12L, member)).thenReturn(Future.False)

    val tokens: PermissionTokenService = mock(classOf[PermissionTokenService])
    when(tokens.getFullInfo("edit-8")).thenReturn(
      Future.value(
        Some(TokenFullInfo(objectType, "8", "edit-8", creator, Seq("1:directory:view:8", "1:directory:edit:8")))
      )
    )

    val shares: ShareRepository = mock(classOf[ShareRepository])
    when(shares.shareWithUsers(anyLong(), anyString(), anyString(), any[Seq[String]](), anyString(), anyBoolean()))
      .thenReturn(Future.True)
    when(shares.isShared(orgId, "directory", Seq("12"), member)).thenReturn(Future.value(Map("12" -> false)))

    val permissions: OrgAuthorizationClientService = mock(classOf[OrgAuthorizationClientService])
    when(permissions.isPermittedAll(anyLong(), anyString(), any[Seq[String]](): _*)).thenReturn(Future.False)

    val assigner: PermissionAssigner = mock(classOf[PermissionAssigner])
    when(assigner.assignRecurPermissions(orgId, 8L, Map(member -> Seq("view", "edit"))))
      .thenReturn(Future.value(Map(member -> true)))
    when(assigner.assignRecurPermissions(orgId, 8L, Map.empty[String, Seq[String]]))
      .thenReturn(Future.value(Map.empty[String, Boolean]))

    private val service = DirectoryShareServiceImpl(
      directories,
      mock(classOf[DashboardService]),
      shares,
      mock(classOf[ProfileClientService]),
      tokens,
      permissions,
      assigner
    )

    def invite(directoryId: String, username: String = member, token: String = "edit-8"): Map[String, Boolean] =
      Await.result(service.invite(orgId, "directory", directoryId, Seq(username), token))

    /** The member has the actions of the token on 12, from the token or from elsewhere. */
    def permitMember(): Unit =
      when(permissions.isPermittedAll(orgId, member, Seq("1:directory:view:12", "1:directory:edit:12"): _*))
        .thenReturn(Future.True)

    def assertTokenDirectoryIsShared(): Unit = {
      verify(shares).shareWithUsers(orgId, "directory", "8", Seq(member), creator, isRoot = true)
      verify(shares).shareWithUsers(orgId, "directory", "12", Seq(member), creator, isRoot = false)
      verify(shares, never()).shareWithUsers(orgId, "directory", "12", Seq(member), creator, isRoot = true)
    }

    def assertNothingIsShared(): Unit = {
      verifyZeroInteractions(assigner)
      verify(shares, never())
        .shareWithUsers(anyLong(), anyString(), anyString(), any[Seq[String]](), anyString(), anyBoolean())
    }
  }

  test("a token on the requested directory shares that directory") {
    val fixture = new Fixture
    assert(fixture.invite("8") == Map(member -> true))
    fixture.assertTokenDirectoryIsShared()
  }

  test("a token on the requested directory does not depend on what the user already has") {
    val fixture = new Fixture
    fixture.invite("8")
    verifyZeroInteractions(fixture.permissions)
    verify(fixture.directories, never()).listParentIds(anyLong(), anyLong())
  }

  test("a token on a parent shares the directory of the token, not the requested one") {
    val fixture = new Fixture
    assert(fixture.invite("12") == Map(member -> true))
    fixture.assertTokenDirectoryIsShared()
    // Only a user who has the actions needs a closer look.
    verify(fixture.directories, never()).isExistingOwner(anyLong(), anyLong(), anyString())
    verify(fixture.shares, never()).isShared(anyLong(), anyString(), any[Seq[String]](), anyString())
  }

  test("a token on another directory shares nothing") {
    val fixture = new Fixture
    assert(fixture.invite("9") == Map.empty)
    fixture.assertNothingIsShared()
  }

  test("a token that is not on a directory shares nothing") {
    val fixture = new Fixture(objectType = "dashboard")
    assert(fixture.invite("12") == Map.empty)
    fixture.assertNothingIsShared()
  }

  test("the creator of the token is not invited to what is below it") {
    val fixture = new Fixture
    assert(fixture.invite("12", username = creator) == Map.empty)
    fixture.assertNothingIsShared()
  }

  test("a user who has the actions of the token, but whom nothing is shared with, is invited") {
    val fixture = new Fixture
    fixture.permitMember()
    assert(fixture.invite("12") == Map(member -> true))
    fixture.assertTokenDirectoryIsShared()
  }

  test("a user who has the actions of the token and the share is not invited again") {
    val fixture = new Fixture
    fixture.permitMember()
    when(fixture.shares.isShared(orgId, "directory", Seq("12"), member))
      .thenReturn(Future.value(Map("12" -> true)))
    assert(fixture.invite("12") == Map.empty)
    fixture.assertNothingIsShared()
  }

  test("the owner of the requested directory is not invited to it") {
    val fixture = new Fixture
    fixture.permitMember()
    when(fixture.directories.isExistingOwner(orgId, 12L, member)).thenReturn(Future.True)
    assert(fixture.invite("12") == Map.empty)
    fixture.assertNothingIsShared()
  }

  test("a failed share lookup shares nothing") {
    val fixture = new Fixture
    fixture.permitMember()
    when(fixture.shares.isShared(orgId, "directory", Seq("12"), member))
      .thenReturn(Future.exception(new RuntimeException("database is down")))
    intercept[RuntimeException](fixture.invite("12"))
    fixture.assertNothingIsShared()
  }

  test("a failed parent lookup shares nothing") {
    val fixture = new Fixture
    when(fixture.directories.listParentIds(orgId, 12L))
      .thenReturn(Future.exception(new RuntimeException("database is down")))
    intercept[RuntimeException](fixture.invite("12"))
    fixture.assertNothingIsShared()
  }
}
