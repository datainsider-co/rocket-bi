package co.datainsider.bi.service

import co.datainsider.bi.domain.Directory.{Shared, getSharedDirectory}
import co.datainsider.bi.domain.Ids.{DashboardId, DirectoryId, OrganizationId, UserId}
import co.datainsider.bi.domain.request._
import co.datainsider.bi.domain.response.{PaginationResponse, ParentDirectoriesResponse}
import co.datainsider.bi.domain.{Dashboard, Directory, DirectoryType}
import co.datainsider.bi.repository.{DashboardRepository, DeletedDirectoryRepository, DirectoryRepository}
import co.datainsider.bi.util.Implicits._
import co.datainsider.bi.util.ZConfig
import co.datainsider.caas.user_profile.client.ProfileClientService
import co.datainsider.share.service.{PermissionAssigner, ShareService}
import com.google.inject.Inject
import com.google.inject.name.Named
import com.twitter.util.Future
import com.twitter.util.logging.Logging
import co.datainsider.caas.user_profile.domain.user.UserProfile
import co.datainsider.common.client.exception.{BadRequestError, InternalError, NotFoundError}
import education.x.commons.SsdbKVS

import scala.concurrent.ExecutionContext.Implicits.global

trait DirectoryService {
  def get(request: GetDirectoryRequest): Future[Directory]

  def get(orgId: Long, dirId: Long): Future[Directory]

  def create(request: CreateDirectoryRequest): Future[Directory]

  def updateDirectory(orgId: Long, id: DirectoryId, data: Option[Map[UserId, Any]]): Future[Directory]

  def getRootDir(request: GetRootDirectoryRequest): Future[Directory]

  def list(request: ListDirectoriesRequest): Future[Array[Directory]]

  def listByDashboardIds(orgId: Long, dashboardIds: Array[DashboardId]): Future[Array[Directory]]

  def quickList(request: ListDirectoriesRequest): Future[PaginationResponse[Directory]]

  def listShared(request: ListDirectoriesRequest): Future[Array[Directory]]

  /** Dashboards the user owns or that are shared with them, whose name contains the keyword. */
  def searchDashboards(request: SearchDashboardsRequest): Future[PaginationResponse[Directory]]

  /** What is in the parent directory: everything for its owner, only what is shared with them for another user. */
  def listSharedDirectories(request: ListDirectoriesRequest): Future[Array[Directory]]

  def listSharedRoot(request: ListDirectoriesRequest): Future[Array[Directory]]

  def listParents(request: GetDirectoryRequest): Future[ParentDirectoriesResponse]

  def listParentsShared(request: GetDirectoryRequest): Future[ParentDirectoriesResponse]

  def rename(request: RenameDirectoryRequest): Future[Boolean]

  def move(organizationId: OrganizationId, fromDirId: DirectoryId, toParentId: DirectoryId): Future[Boolean]

  @throws[NotFoundError]("if directory not found")
  @deprecated("use remove instead of delete")
  def hardDelete(organizationId: OrganizationId, dirId: DirectoryId): Future[Boolean]

  def softDelete(organizationId: OrganizationId, dirId: DirectoryId): Future[Boolean]

  @throws[NotFoundError]("if directory not found")
  def transferData(organizationId: OrganizationId, from: UserId, to: UserId): Future[Boolean]

  @throws[NotFoundError]("if directory not found")
  def copy(organizationId: OrganizationId, fromDirId: DirectoryId, toDirId: DirectoryId): Future[Boolean]

  @throws[NotFoundError]("if directory not found")
  def deleteUserData(organizationId: Long, userId: UserId): Future[Boolean]

  def getOwner(organizationId: Long, directoryId: DirectoryId): Future[UserProfile]

  def isOwner(orgId: Long, directoryId: DirectoryId, username: String): Future[Boolean]

  /** As [[isOwner]], but false instead of a NotFoundError when the directory or the profile of its owner is gone. */
  def isExistingOwner(orgId: Long, directoryId: DirectoryId, username: String): Future[Boolean]

  def listParentIds(orgId: Long, id: DirectoryId): Future[Array[DirectoryId]]

  /**
    * list all children of this directory, it will not include this directory
    */
  def listChildrenIds(orgId: Long, id: DirectoryId): Future[Seq[DirectoryId]]

  // Used by dashboard and directory
  def updateUpdatedDate(orgId: Long, id: DirectoryId): Future[Boolean]

  def cleanup(organizationId: OrganizationId): Future[Boolean]
}

class DirectoryServiceImpl @Inject() (
    directoryRepository: DirectoryRepository,
    dashboardRepository: DashboardRepository,
    profileService: ProfileClientService,
    shareService: ShareService,
    @Named("root_dir") rootDirKvs: SsdbKVS[String, Long],
    deletedDirectoryService: DeletedDirectoryService,
    permissionAssigner: PermissionAssigner
) extends DirectoryService
    with Logging {

  override def get(request: GetDirectoryRequest): Future[Directory] = {
    val orgId: Long = getOrgId(request.currentOrganizationId)
    get(orgId, request.id)
  }

  override def getRootDir(request: GetRootDirectoryRequest): Future[Directory] = {
    val orgId: Long = getOrgId(request.currentOrganizationId)
    val userId = request.currentUser.username
    for {
      id <- getOrCreateRootDir(request.currentOrganizationId.get, userId)
      directory <- get(orgId, id)
    } yield directory
  }

  override def create(request: CreateDirectoryRequest): Future[Directory] = {
    val orgId: Long = getOrgId(request.currentOrganizationId)
    for {
      parentDir <- get(orgId, request.parentId)
      createdId <- directoryRepository.create(orgId, request, parentDir.ownerId, request.currentUser.username)
      _ <- shareService.copyPermissionFromParent(
        request.currentOrganizationId.get,
        createdId.toString,
        request.parentId.toString,
        DirectoryType.Directory.toString,
        request.currentUser.username,
        parentDir.ownerId
      )
      directory <- get(orgId, createdId)
    } yield directory
  }

  override def list(request: ListDirectoriesRequest): Future[Array[Directory]] = {
    val orgId: Long = getOrgId(request.currentOrganizationId)
    directoryRepository.list(orgId, request)
  }

  override def listByDashboardIds(orgId: DashboardId, dashboardIds: Array[DashboardId]): Future[Array[Directory]] = {
    directoryRepository.listByDashboardIds(orgId, dashboardIds)
  }

  override def quickList(request: ListDirectoriesRequest): Future[PaginationResponse[Directory]] = {
    val orgId: Long = getOrgId(request.currentOrganizationId)
    for {
      directories <-
        directoryRepository.list(orgId = orgId, request = request.copy(ownerId = Some(request.currentUser.username)))
      dirCount <- directoryRepository.count(orgId = orgId, request = request)
    } yield PaginationResponse(data = directories, total = dirCount)
  }

  private def listSharedDirs(request: ListDirectoriesRequest): Future[Array[Directory]] = {
    val orgId: Long = getOrgId(request.currentOrganizationId)
    for {
      directoryIds <-
        shareService
          .listResourceIdSharing(
            request.currentOrganizationId.get,
            DirectoryType.Directory.toString,
            request.currentUsername,
            Some(request.from),
            Some(request.size)
          )
          .map(_.data.map(_.toLong).toArray)
      directories <- directoryRepository.list(orgId, directoryIds)
    } yield directories
  }

  def listDashboardSharedAsDirectories(request: ListDirectoriesRequest): Future[Array[Directory]] = {
    val orgId: Long = getOrgId(request.currentOrganizationId)
    for {
      dashboardIds <-
        shareService
          .listResourceIdSharing(
            request.currentOrganizationId.get,
            DirectoryType.Dashboard.toString,
            request.currentUsername,
            Some(request.from),
            Some(request.size)
          )
          .map(_.data.map(_.toLong).toArray)
      directories <- directoryRepository.listByDashboardIds(orgId, dashboardIds)
    } yield directories
  }

  override def listShared(request: ListDirectoriesRequest): Future[Array[Directory]] = {
    // TODO: fix paging here
    for {
      directories <- listSharedDirs(request)
      directories2 <- listDashboardSharedAsDirectories(request)
    } yield (directories ++ directories2)
  }

  override def searchDashboards(request: SearchDashboardsRequest): Future[PaginationResponse[Directory]] = {
    val orgId: Long = getOrgId(request.currentOrganizationId)
    if (request.from < 0) throw BadRequestError(s"from must not be negative, got ${request.from}")
    if (request.size <= 0) throw BadRequestError(s"size must be positive, got ${request.size}")
    val all = ListDirectoriesRequest(isRemoved = Some(false), from = 0, size = Int.MaxValue, request = request.request)
    for {
      owned <- directoryRepository.list(
        orgId,
        all.copy(ownerId = Some(request.currentUsername), directoryType = Some(DirectoryType.Dashboard))
      )
      shared <- listShared(all)
    } yield DashboardSearch.select(
      owned,
      shared,
      request.keyword,
      request.from,
      math.min(request.size, SearchDashboardsRequest.MaxSize)
    )
  }

  override def listParents(request: GetDirectoryRequest): Future[ParentDirectoriesResponse] = {
    val orgId: Long = getOrgId(request.currentOrganizationId)
    val maxDepth = ZConfig.getInt("directory.parent_depth")
    val userId = request.currentUser.username
    for {
      rootId <- getOrCreateRootDir(request.currentOrganizationId.get, userId)
      rootDir <- get(orgId, rootId)
      parents <- getParentDirectories(orgId, request.id, Some(maxDepth))
      isAll = parents.contains(rootDir)
    } yield ParentDirectoriesResponse(rootDir, isAll, parents)
  }

  private def getParentIdSharedFromRoot(
      parentIds: Array[DirectoryId],
      idsShared: Map[String, Boolean],
      maxDepth: Int = 4
  ): (Boolean, Seq[DirectoryId]) = {
    val ids = parentIds.dropWhile(id => !idsShared.getOrElse(id.toString, false))
    if (ids.length > maxDepth) {
      (false, ids.slice(ids.length - maxDepth, ids.length))
    } else {
      (true, ids)
    }
  }

  private def getDirectories(orgId: Long, directoryIds: Seq[DirectoryId]): Future[Array[Directory]] = {
    directoryRepository.list(orgId, directoryIds.toArray)
  }

  private def listParentsShared(
      request: GetDirectoryRequest,
      rootDir: Directory,
      maxDepth: Int
  ): Future[ParentDirectoriesResponse] = {
    val username = request.currentUser.username
    val orgId: Long = getOrgId(request.currentOrganizationId)
    for {
      parentIds <- listParentIds(orgId, request.id)
      resourceIds = parentIds.map(_.toString)
      idsShared <- shareService.isShared(
        request.currentOrganizationId.get,
        DirectoryType.Directory.toString,
        resourceIds,
        username
      )
      (isAll, parentIdsShared) = getParentIdSharedFromRoot(parentIds, idsShared, maxDepth)
      parents <- getDirectories(orgId, parentIdsShared)
    } yield {
      ParentDirectoriesResponse(rootDir, isAll, Array(rootDir) ++ parents)
    }
  }

  override def listParentsShared(request: GetDirectoryRequest): Future[ParentDirectoriesResponse] = {
    val username = request.currentUser.username
    val orgId = request.currentOrganizationId.get
    val maxDepth = ZConfig.getInt("directory.parent_depth")
    val rootDir = getSharedDirectory(orgId, username)

    request.id match {
      case id if (id >= 0) => listParentsShared(request, rootDir, maxDepth)
      case Shared          => Future.value(ParentDirectoriesResponse(rootDir, true, Array(rootDir)))
      case _               => Future.exception(InternalError(s"can not list parents of id ${request.id}"))
    }

  }

  override def hardDelete(organizationId: OrganizationId, dirId: DirectoryId): Future[Boolean] = {
    Future.False
  }

  override def rename(request: RenameDirectoryRequest): Future[Boolean] = {
    val orgId: Long = getOrgId(request.currentOrganizationId)

    get(orgId, request.id)
      .map(dir => {
        dir.directoryType match {
          case DirectoryType.Dashboard | DirectoryType.Queries =>
            for {
              okDir <- directoryRepository.rename(orgId, dir.id, request.toName)
              okDash <- dashboardRepository.rename(orgId, dir.dashboardId.get, request.toName)
            } yield okDir && okDash
          case DirectoryType.Directory | DirectoryType.RetentionAnalysis | DirectoryType.FunnelAnalysis |
              DirectoryType.EventAnalysis | DirectoryType.PathExplorer =>
            directoryRepository.rename(orgId, dir.id, request.toName)
        }
      })
      .flatten
  }

  override def move(
      organizationId: OrganizationId,
      fromDirId: DirectoryId,
      toParentId: DirectoryId
  ): Future[Boolean] = {

    for {
      fromDir <- get(organizationId, fromDirId)
      toDir <- get(organizationId, toParentId)
      response <- moveDirectory(organizationId, fromDir, toDir)
    } yield response
  }

  private def moveDirectory(orgId: Long, fromDir: Directory, toDir: Directory): Future[Boolean] = {
    for {
      canMove <- isDestinationDirValid(orgId, fromDir, toDir)
      isOk <- canMove match {
        case true  => directoryRepository.move(orgId, fromDir.id, toDir.id)
        case false => Future.exception(BadRequestError("can not move directory to itself"))
      }
    } yield isOk
  }

  override def softDelete(organizationId: OrganizationId, id: Long): Future[Boolean] = {
    for {
      directory <- get(organizationId, id)
      isDeleted <- moveToTrash(organizationId, directory)
    } yield isDeleted
  }

  /**
    * move directory to trash and all its children, don't hard delete them
    */
  private def moveToTrash(organizationId: OrganizationId, directory: Directory): Future[Boolean] = {
    for {
      subDirectories <- directoryRepository.listSubDirectories(organizationId, directory.id)
      directories = directory +: subDirectories
      isInserted <- deletedDirectoryService.multiAdd(organizationId, directories)
      isDeleted <- directoryRepository.multiDelete(organizationId, directories.map(_.id))
    } yield isInserted && isDeleted
  }

  override def copy(organizationId: OrganizationId, fromId: DirectoryId, toId: DirectoryId): Future[Boolean] = {
    for {
      fromDir <- fetch(organizationId, fromId)
      toDir <- fetch(organizationId, toId)
      newDirIds <- copyRecursion(organizationId, fromDir, toDir)
      isOk <- permissionAssigner.assignPermissions(organizationId, newDirIds, toDir.ownerId, Set("*"))
    } yield isOk
  }

  override def transferData(
      organizationId: OrganizationId,
      fromUsername: String,
      toUsername: String
  ): Future[Boolean] = {
    val isTransferSuccess = for {
      isTransferRootDir <- transferRootDir(organizationId, fromUsername, toUsername)
      isUpdatedDirOwner <- directoryRepository.updateOwnerId(organizationId, fromUsername, toUsername)
      isUpdatedDirCreator <- directoryRepository.updateCreatorId(organizationId, fromUsername, toUsername)
      isUpdatedDashOwner <- dashboardRepository.updateOwnerId(organizationId, fromUsername, toUsername)
      isUpdatedDashCreator <- dashboardRepository.updateCreatorId(organizationId, fromUsername, toUsername)
      _ <- deleteRootDir(organizationId, fromUsername)
    } yield isTransferRootDir || isUpdatedDirOwner || isUpdatedDirCreator || isUpdatedDashOwner || isUpdatedDashCreator
    isTransferSuccess.rescue {
      case ex: Exception =>
        logger.error(s"transfer data from $fromUsername to $toUsername failed", ex)
        Future.False
    }
  }

  private def transferRootDir(
      organizationId: OrganizationId,
      fromUsername: String,
      toUsername: String
  ): Future[Boolean] = {
    for {
      fromDirId <- getOrCreateRootDir(organizationId, fromUsername)
      toDirId <- getOrCreateRootDir(organizationId, toUsername)
      fromDir <- fetch(organizationId, fromDirId)
      toDir <- fetch(organizationId, toDirId)
      isMoved <- moveDirectory(organizationId, fromDir, toDir)
    } yield isMoved
  }

  override def deleteUserData(organizationId: OrganizationId, userId: UserId): Future[Boolean] = {
    for {
      rootDirId <- getOrCreateRootDir(organizationId, userId)
      rootDirectory <- fetch(organizationId, rootDirId)
      isDeleted <- moveToTrash(organizationId, rootDirectory)
      _ <- deletedDirectoryService.permanentDeleteDirectory(organizationId, rootDirId)
      _ <- deleteRootDir(organizationId, userId)
    } yield isDeleted
  }

  private def copyRecursion(orgId: Long, fromDir: Directory, toDir: Directory): Future[Array[DirectoryId]] = {
    for {
      newDirId <- createCopyInstance(orgId, fromDir, toDir)
      newDir <- fetch(orgId, newDirId)
      subDirectories <- directoryRepository.listSubDirectories(orgId, fromDir.id)
      newSubDirIds <- Future.collect(subDirectories.map(childDir => copyRecursion(orgId, childDir, newDir)))
    } yield Array(newDirId) ++ newSubDirIds.flatten
  }

  @throws[NotFoundError]("when dashboard not found")
  private def createCopyInstance(orgId: Long, fromDir: Directory, toDir: Directory): Future[DirectoryId] = {
    fromDir.directoryType match {
      case DirectoryType.Directory | DirectoryType.RetentionAnalysis | DirectoryType.FunnelAnalysis |
          DirectoryType.EventAnalysis | DirectoryType.PathExplorer => {
        val createReq: CreateDirectoryRequest = fromDir.toCreateDirRequest(parentId = toDir.id)
        directoryRepository.create(orgId, createReq, toDir.ownerId, toDir.ownerId)
      }
      case DirectoryType.Dashboard | DirectoryType.Queries => {
        for {
          dashboardId <- createCopyDashboardInstance(orgId, fromDir, toDir)
          createDirRequest = fromDir.toCreateDirRequest(parentId = toDir.id).copy(dashboardId = Some(dashboardId))
          newDirId <- directoryRepository.create(orgId, createDirRequest, toDir.ownerId, toDir.ownerId)
        } yield newDirId
      }
    }
  }

  @throws[NotFoundError]("when dashboard not found")
  private def createCopyDashboardInstance(orgId: Long, fromDir: Directory, toDir: Directory): Future[DashboardId] = {
    val dashboardId = fromDir.dashboardId.getOrElseThrow(NotFoundError("dashboard id not found"))
    for {
      dashboardOpt: Option[Dashboard] <- dashboardRepository.get(orgId, dashboardId)
      dashboard = dashboardOpt.getOrElseThrow(NotFoundError(s"dashboard ${dashboardId} not found"))
      newDashboardId <- dashboardRepository.create(orgId, dashboard.copy(ownerId = toDir.ownerId))
    } yield newDashboardId
  }

  /**
    * return order: [root, child1, child2]. The walk up ends at the root, at a missing directory,
    * at a directory that was already visited, or with the error of the repository.
    */
  private def getParentDirectories(
      orgId: Long,
      id: DirectoryId,
      maxDepth: Option[Int] = None
  ): Future[Array[Directory]] = {
    def walkUp(curId: DirectoryId, visited: List[Directory]): Future[List[Directory]] = {
      val isFinish = curId == -1 || visited.exists(_.id == curId) || maxDepth.exists(visited.size > _)
      if (isFinish) {
        Future.value(visited)
      } else {
        directoryRepository.get(orgId, curId).flatMap {
          case Some(directory) => walkUp(directory.parentId, directory :: visited)
          case None            => Future.value(visited)
        }
      }
    }

    walkUp(id, List.empty).map(_.toArray)
  }

  /*
   * root directory of user is stored in ssdb in key value pair: (username,dirId)
   * if user already have rootDirId => return
   * else create new directory and save to ssdb
   */
  private def getOrCreateRootDir(organizationId: OrganizationId, userId: UserId): Future[DirectoryId] = {
    rootDirKvs
      .get(userId)
      .asTwitterFuture
      .map {
        case Some(id) => Future.value(id)
        case None     => createRootDir(organizationId, userId)
      }
      .flatten
  }

  private def createRootDir(organizationId: OrganizationId, userId: UserId): Future[DirectoryId] = {
    val createRequest = CreateDirectoryRequest(
      name = s"root-$userId",
      parentId = -1
    )
    for {
      dirId <- directoryRepository.create(organizationId, createRequest, userId, userId)
      _ <- rootDirKvs.add(userId, dirId).asTwitterFuture
      _ <- permissionAssigner.assignRecurPermissions(organizationId, dirId, userId, Set("*"))
    } yield dirId
  }

  private def deleteRootDir(organizationId: OrganizationId, userId: UserId): Future[Boolean] = {
    rootDirKvs.remove(userId).asTwitterFuture
  }

  private def isDestinationDirValid(orgId: Long, toBeMovedDir: Directory, toParentDir: Directory): Future[Boolean] = {
    for {
      childDirs <- listChildrenIds(orgId, toBeMovedDir.id)
    } yield {
      val allDirs = childDirs :+ toBeMovedDir.id
      !allDirs.contains(toParentDir.id)
    }
  }

  private def fetch(orgId: Long, id: DirectoryId): Future[Directory] = {
    directoryRepository.get(orgId, id).map {
      case Some(x) => x
      case None    => throw NotFoundError(s"no directory is found for id $id")
    }
  }

  override def get(orgId: Long, dirId: DirectoryId): Future[Directory] = {
    for {
      dir <- directoryRepository.get(orgId, dirId).map {
        case Some(x) => x
        case None    => throw NotFoundError(s"no directory is found for id $dirId")
      }
      checkOrg <- profileService.getUserProfile(orgId, dir.ownerId).map {
        case Some(user) =>
        case None       => throw NotFoundError(s"this directory does not belongs to your organization")
      }
    } yield dir
  }

  override def getOwner(organizationId: Long, directoryId: DirectoryId): Future[UserProfile] = {
    for {
      directory <- get(organizationId, directoryId)
      maybeUserProfile <- profileService.getUserProfile(organizationId, directory.ownerId)
    } yield {
      maybeUserProfile match {
        case Some(ownerProfile) => ownerProfile
        case _                  => throw NotFoundError("fail to load profile of owner")
      }
    }
  }

  override def isOwner(orgId: Long, directoryId: DirectoryId, username: String): Future[Boolean] = {
    for {
      directory <- get(orgId, directoryId)
    } yield username.equals(directory.ownerId)
  }

  override def isExistingOwner(orgId: Long, directoryId: DirectoryId, username: String): Future[Boolean] = {
    isOwner(orgId, directoryId, username).rescue {
      case _: NotFoundError => Future.False
    }
  }

  // NOTE: [root, child1, child2]
  override def listParentIds(orgId: Long, id: DirectoryId): Future[Array[DirectoryId]] =
    getParentDirectories(orgId, id, None).map(_.map(_.id))

  override def listChildrenIds(orgId: Long, id: DirectoryId): Future[Seq[DirectoryId]] = {
    for {
      subDirectories <- directoryRepository.listSubDirectories(orgId, id)
    } yield subDirectories.map(_.id).distinct
  }

  override def listSharedRoot(request: ListDirectoriesRequest): Future[Array[Directory]] = {
    val orgId: Long = getOrgId(request.currentOrganizationId)
    for {
      directoryIds <-
        shareService
          .listSharedRootIds(
            request.currentOrganizationId.get,
            DirectoryType.Directory.toString,
            request.currentUsername,
            Some(request.from),
            Some(request.size)
          )
          .map(_.data.map(_.toLong).toArray)
      directories <- directoryRepository.list(orgId, directoryIds)
    } yield directories
  }

  override def listSharedDirectories(request: ListDirectoriesRequest): Future[Array[Directory]] = {
    for {
      directories <- list(request)
      isParentOwner <- isParentOwner(request)
      sharedDirectories <-
        if (isParentOwner) Future.value(directories) else filterShared(request, directories)
    } yield sharedDirectories
  }

  private def isParentOwner(request: ListDirectoriesRequest): Future[Boolean] = {
    request.parentId match {
      case Some(parentId) =>
        // what is shared from a directory is still listed when its owner no longer exists
        isExistingOwner(getOrgId(request.currentOrganizationId), parentId, request.currentUsername)
      case None => Future.False
    }
  }

  private def filterShared(request: ListDirectoriesRequest, directories: Array[Directory]): Future[Array[Directory]] = {
    val orgId: Long = getOrgId(request.currentOrganizationId)
    for {
      sharedDirectoryIds <-
        shareService
          .isShared(
            request.currentOrganizationId.get,
            DirectoryType.Directory.toString,
            directories.map(_.id.toString),
            request.currentUsername
          )
          .map(_.filter(_._2.equals(true)).keys.toArray)
      sharedDirectory <- directoryRepository.list(orgId, sharedDirectoryIds.map(_.toLong))
    } yield sharedDirectory
  }

  override def updateUpdatedDate(orgId: Long, id: DirectoryId): Future[Boolean] = {
    for {
      parentIds <- listParentIds(orgId, id)
      isOk <- directoryRepository.refreshUpdatedDate(parentIds)
    } yield isOk
  }

  private def getOrgId(orgId: Option[Long]): Long = {
    orgId match {
      case Some(id) => id
      case None     => throw BadRequestError("Your request has not been authorized.")
    }
  }

  override def updateDirectory(orgId: Long, id: DirectoryId, data: Option[Map[UserId, Any]]): Future[Directory] = {
    for {
      directory <- get(orgId, id)
      newDirectory = directory.copy(data = data, updatedDate = Some(System.currentTimeMillis()))
      _ <- directoryRepository.update(orgId, newDirectory)
    } yield newDirectory
  }

  override def cleanup(organizationId: OrganizationId): Future[Boolean] = {
    directoryRepository.deleteByOrgId(organizationId)
  }
}
