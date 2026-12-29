package co.datainsider.share.service

import co.datainsider.bi.LogCapture.logsOf
import co.datainsider.bi.domain.Directory
import co.datainsider.bi.domain.Ids.DirectoryId
import co.datainsider.bi.repository.DirectoryRepository
import co.datainsider.bi.service.{DirectoryService, DirectoryServiceImpl}
import co.datainsider.caas.user_profile.client.OrgAuthorizationClientService
import com.twitter.util.{Await, Duration, Future, FuturePool}
import org.mockito.Matchers.anyLong
import org.mockito.Mockito.{mock, verifyZeroInteractions, when}
import org.scalatest.FunSuite

class DirectoryPermissionServiceV2Test extends FunSuite {
  private val orgId = 1L

  /** The tree 1 -> 8 -> 12, with 9 next to 8. */
  private val tree: Map[DirectoryId, DirectoryId] = Map(1L -> -1L, 8L -> 1L, 9L -> 1L, 12L -> 8L)

  private val tokens = InMemoryPermissionTokens(
    "view-8" -> Seq("1:directory:view:8"),
    "edit-8" -> Seq("1:directory:view:8", "1:directory:edit:8", "1:directory:delete:8"),
    "download-8" -> Seq("1:directory:view:8", "1:directory:download:8"),
    "all-8" -> Seq("1:directory:*:8"),
    "view-12" -> Seq("1:directory:view:12"),
    "other-org" -> Seq("2:directory:view:8")
  )

  private def repositoryOf(parents: Map[DirectoryId, DirectoryId]): DirectoryRepository = {
    val repository = mock(classOf[DirectoryRepository])
    when(repository.get(anyLong(), anyLong())).thenReturn(Future.None)
    parents.foreach {
      case (id, parentId) =>
        val directory = Directory(orgId, id, s"dir-$id", "owner@gmail.com", "owner@gmail.com", 0L, parentId)
        when(repository.get(orgId, id)).thenReturn(Future.value(Some(directory)))
    }
    repository
  }

  private def brokenRepository(): DirectoryRepository = {
    val repository = repositoryOf(tree)
    when(repository.get(orgId, 8L)).thenReturn(Future.exception(new RuntimeException("database is down")))
    repository
  }

  private def directoriesOf(repository: DirectoryRepository): DirectoryService =
    new DirectoryServiceImpl(repository, null, null, null, null, null, null)

  private def serviceOf(repository: DirectoryRepository): DirectoryPermissionService =
    DirectoryPermissionServiceImplV2(directoriesOf(repository), mock(classOf[OrgAuthorizationClientService]), tokens)

  /** Off the calling thread, so that a walk that never ends fails the test instead of blocking the run. */
  private def await[T](f: => Future[T]): T =
    Await.result(FuturePool.unboundedPool(f).flatten, Duration.fromSeconds(5))

  private def isPermitted(token: String, id: DirectoryId, action: String): Boolean =
    await(serviceOf(repositoryOf(tree)).isPermitted(token, orgId, id, action))

  test("a view token on a folder covers viewing what is inside it") {
    assert(isPermitted("view-8", 8, "view"))
    assert(isPermitted("view-8", 12, "view"))
  }

  test("a token on a folder covers neither its siblings nor its parent") {
    assert(!isPermitted("view-8", 9, "view"))
    assert(!isPermitted("view-8", 1, "view"))
  }

  test("download is inherited only from a token that has it") {
    assert(isPermitted("download-8", 12, "download"))
    assert(!isPermitted("view-8", 12, "download"))
  }

  test("write actions hold on the folder itself but are not inherited") {
    Seq("view", "edit", "delete").foreach(action => assert(isPermitted("edit-8", 8, action), action))
    assert(isPermitted("edit-8", 12, "view"))
    Seq("edit", "delete").foreach(action => assert(!isPermitted("edit-8", 12, action), action))
  }

  test("a wildcard token on a folder passes on view and download only") {
    Seq("view", "download").foreach(action => assert(isPermitted("all-8", 12, action), action))
    Seq("*", "edit", "delete", "create", "copy", "share", "view,edit", "unknown").foreach { action =>
      assert(isPermitted("all-8", 8, action), action)
      assert(!isPermitted("all-8", 12, action), action)
    }
  }

  test("a token of another organization is not inherited") {
    assert(!isPermitted("other-org", 12, "view"))
  }

  test("several actions are decided the same way as one") {
    val actions = Seq("*", "view", "download", "edit", "delete")
    val result = await(serviceOf(repositoryOf(tree)).isPermitted("edit-8", orgId, 12L, actions))
    assert(result == Map("*" -> false, "view" -> true, "download" -> false, "edit" -> false, "delete" -> false))
  }

  test("the parents are not read when the token is on the folder itself") {
    val repository = repositoryOf(tree)
    assert(await(serviceOf(repository).isPermitted("view-12", orgId, 12L, "view")))
    verifyZeroInteractions(repository)
  }

  test("the folder itself is still checked when no parents are found") {
    val service = serviceOf(repositoryOf(Map.empty))
    assert(await(service.isPermitted("view-12", orgId, 12L, "view")))
    assert(!await(service.isPermitted("view-8", orgId, 12L, "view")))
  }

  test("listParentIds goes from the root to the folder itself") {
    assert(await(directoriesOf(repositoryOf(tree)).listParentIds(orgId, 12L)).toSeq == Seq(1L, 8L, 12L))
  }

  test("listParentIds ends with the error of the repository") {
    val error = intercept[RuntimeException](await(directoriesOf(brokenRepository()).listParentIds(orgId, 12L)))
    assert(error.getMessage == "database is down")
  }

  test("listParentIds ends when folders are each other's parent") {
    val loop = repositoryOf(Map(8L -> 12L, 12L -> 8L))
    assert(await(directoriesOf(loop).listParentIds(orgId, 12L)).toSeq == Seq(8L, 12L))
  }

  test("nothing is inherited when the parents cannot be read, and the token is not written to the log") {
    val service = serviceOf(brokenRepository())
    val messages = logsOf(classOf[DirectoryPermissionServiceImplV2]) {
      assert(!await(service.isPermitted("view-8", orgId, 12L, "view")))
    }
    assert(messages.exists(_.contains("12")))
    assert(!messages.exists(_.contains("view-8")))
  }
}
