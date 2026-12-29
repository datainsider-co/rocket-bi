package co.datainsider.bi.service

import co.datainsider.bi.domain.Directory
import co.datainsider.bi.domain.request.{
  CreateDirectoryRequest,
  GetDirectoryRequest,
  GetRootDirectoryRequest,
  ListDirectoriesRequest
}
import co.datainsider.bi.domain.response.ParentDirectoriesResponse
import co.datainsider.bi.module.{TestBIClientModule, TestCommonModule, TestContainerModule, TestModule}
import co.datainsider.bi.repository.SchemaManager
import co.datainsider.caas.user_profile.controller.http.filter.parser.MockUserContext
import com.twitter.inject.app.TestInjector
import com.twitter.inject.{Injector, IntegrationTest}

class DirectoryServiceTest extends IntegrationTest {
  override protected def injector: Injector =
    TestInjector(TestModule, TestBIClientModule, TestContainerModule, TestCommonModule).newInstance()
  private val directoryService = injector.instance[DirectoryService]
  private val deletedDirectoryService = injector.instance[DeletedDirectoryService]
  private val fromUsername = "tvc12"
  private val toUsername = "tvc13"
  private val orgId = 1L
  private var newDir: Directory = _
  override def beforeAll(): Unit = {
    super.beforeAll()
    val schemaManager = injector.instance[SchemaManager]
    await(schemaManager.ensureSchema())
  }

  private def getCreateDirectoryRequest(): CreateDirectoryRequest = {
    val baseRequest = MockUserContext.getLoggedInRequest(orgId, fromUsername)
    val parentDir: Directory = await(directoryService.getRootDir(GetRootDirectoryRequest(baseRequest)))
    CreateDirectoryRequest(
      name = "test",
      parentId = parentDir.id,
      request = baseRequest
    )
  }

  test("create directory") {
    val request = getCreateDirectoryRequest()
    newDir = await(directoryService.create(request))
    assert(newDir.name == request.name)
    assert(newDir.parentId == request.parentId)
    assert(newDir.ownerId == fromUsername)
    assert(newDir.creatorId == fromUsername)
  }

  private def listParents(id: Long): ParentDirectoriesResponse = {
    val baseRequest = MockUserContext.getLoggedInRequest(orgId, fromUsername)
    await(directoryService.listParents(GetDirectoryRequest(id, baseRequest)))
  }

  test("list parents goes from the root down to the directory") {
    val response = listParents(newDir.id)
    assert(response.isAll)
    assert(response.parentDirectories.map(_.id).toSeq == Seq(newDir.parentId, newDir.id))
  }

  test("list parents keeps the nearest ones when the directory is too deep") {
    val request = getCreateDirectoryRequest()
    val chain = (1 to 5).scanLeft(newDir)((parent, _) =>
      await(directoryService.create(request.copy(parentId = parent.id)))
    )
    val response = listParents(chain.last.id)
    assert(!response.isAll)
    assert(response.parentDirectories.map(_.id).toSeq == chain.map(_.id).takeRight(4))
  }

  test("transfer directory") {
    val isSuccess = await(directoryService.transferData(orgId, fromUsername, toUsername))
    assert(isSuccess)

    val listToUserRequest = ListDirectoriesRequest(
      request = MockUserContext.getLoggedInRequest(orgId, toUsername)
    )
    val toDirs: Array[Directory] = await(directoryService.list(listToUserRequest))
//    assert(toDirs.length == 3)
    toDirs.foreach { dir =>
//      assert(dir.ownerId == toUsername)
//      assert(dir.creatorId == toUsername)
    }
  }

  test("delete user data") {
    val isSuccess = await(directoryService.deleteUserData(orgId, toUsername))
    assert(isSuccess)
    val baseRequest = MockUserContext.getLoggedInRequest(orgId, toUsername)
    val listToUserRequest = ListDirectoriesRequest(request = baseRequest)
    val toDirs: Array[Directory] = await(directoryService.list(listToUserRequest))
//    assert(toDirs.length == 0)
    val deletedDir = await(deletedDirectoryService.listRootDirectories(ListDirectoriesRequest(request = baseRequest)))
//    assert(deletedDir.length == 0)
  }
}
