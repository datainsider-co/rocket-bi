package co.datainsider.bi.service

import co.datainsider.bi.domain.Directory
import co.datainsider.bi.domain.request.ListDirectoriesRequest
import co.datainsider.bi.repository.DirectoryRepository
import co.datainsider.caas.user_profile.client.ProfileClientService
import co.datainsider.caas.user_profile.controller.http.filter.parser.MockUserContext
import co.datainsider.caas.user_profile.domain.user.UserProfile
import co.datainsider.share.service.ShareService
import com.twitter.util.{Await, Future}
import org.mockito.Mockito.{mock, when}
import org.scalatest.FunSuite

/** Directory 8 of the owner holds 12 and 13. Only 12 is shared with the member. */
class ListSharedDirectoriesTest extends FunSuite {
  private val orgId = 1L
  private val owner = "owner@gmail.com"
  private val member = "member@gmail.com"
  private val stranger = "stranger@gmail.com"

  private def directory(id: Long, parentId: Long): Directory =
    Directory(orgId, id, s"dir-$id", owner, owner, 0L, parentId)

  private def list(username: String, ownerProfile: Option[UserProfile] = Some(UserProfile(owner))): Seq[Long] = {
    val request =
      ListDirectoriesRequest(parentId = Some(8L), request = MockUserContext.getLoggedInRequest(orgId, username))
    val shared = if (username == member) Array(12L) else Array.empty[Long]

    val repository = mock(classOf[DirectoryRepository])
    when(repository.get(orgId, 8L)).thenReturn(Future.value(Some(directory(8L, 1L))))
    when(repository.list(orgId, request)).thenReturn(Future.value(Array(directory(12L, 8L), directory(13L, 8L))))
    when(repository.list(orgId, shared)).thenReturn(Future.value(shared.map(directory(_, 8L))))

    val profiles = mock(classOf[ProfileClientService])
    when(profiles.getUserProfile(orgId, owner)).thenReturn(Future.value(ownerProfile))

    val shares = mock(classOf[ShareService])
    when(shares.isShared(orgId, "directory", Seq("12", "13"), username))
      .thenReturn(Future.value(Map("12" -> shared.contains(12L), "13" -> false)))

    val service = new DirectoryServiceImpl(repository, null, profiles, shares, null, null, null)
    Await.result(service.listSharedDirectories(request)).map(_.id).toSeq
  }

  test("the owner of a directory gets everything in it") {
    assert(list(owner) == Seq(12L, 13L))
  }

  test("another user gets only what is shared with them") {
    assert(list(member) == Seq(12L))
  }

  test("a user with no share gets nothing") {
    assert(list(stranger) == Seq.empty)
  }

  test("what is shared is still listed when the owner has no profile any more") {
    assert(list(member, ownerProfile = None) == Seq(12L))
  }
}
