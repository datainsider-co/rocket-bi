package co.datainsider.share.service

import co.datainsider.bi.domain.Ids.DirectoryId
import co.datainsider.bi.domain.DirectoryType
import co.datainsider.bi.service.DirectoryService
import com.google.inject.Inject
import com.twitter.util.Future
import com.twitter.util.logging.Logging
import co.datainsider.common.authorization.domain.PermissionProviders
import co.datainsider.caas.user_profile.client.OrgAuthorizationClientService

import scala.concurrent.ExecutionContext.Implicits.global

/**
  * @author tvc12 - Thien Vi
  * @created 03/22/2021 - 6:02 PM
  */
trait DirectoryPermissionService {
  def isPermitted(
      orgId: Long,
      username: String,
      directoryId: DirectoryId,
      action: String
  ): Future[Boolean]
  def isPermitted(
      orgId: Long,
      username: String,
      directoryId: DirectoryId,
      actions: Seq[String]
  ): Future[Map[String, Boolean]]

  /**
    * True when the token has the action on the directory itself or, only for an action of
    * [[DirectoryPermissionService.InheritedTokenActions]], on one of its parents.
    */
  def isPermitted(tokenId: String, orgId: Long, directoryId: DirectoryId, action: String): Future[Boolean]
  def isPermitted(
      tokenId: String,
      orgId: Long,
      directoryId: DirectoryId,
      actions: Seq[String]
  ): Future[Map[String, Boolean]]
}

object DirectoryPermissionService {

  /** Actions that a token on a directory also has on everything inside it. Any other action, `*` included, is not. */
  val InheritedTokenActions: Set[String] = Set("view", "download")
}

@deprecated
case class DirectoryPermissionServiceImpl @Inject() (
    directoryService: DirectoryService,
    orgAuthService: OrgAuthorizationClientService,
    permissionTokenService: PermissionTokenService
) extends DirectoryPermissionService {
  override def isPermitted(
      orgId: Long,
      username: String,
      directoryId: DirectoryId,
      action: String
  ): Future[Boolean] = {
    for {
      permissions <- buildPermissions(orgId, directoryId, action)
      results <- orgAuthService.isPermitted(orgId, username, permissions: _*)
    } yield results.exists(_._2)
  }

  private def buildPermissions(orgId: Long, id: DirectoryId, action: String): Future[Seq[String]] = {
    val basePermissions = Seq(
      PermissionProviders.permissionBuilder.perm(orgId, DirectoryType.Directory.toString, action, id.toString)
    )
    for {
      parentIds <- directoryService.listParentIds(orgId, id)
      parentPermissions =
        parentIds
          .map(parentId =>
            PermissionProviders.permissionBuilder
              .perm(orgId, DirectoryType.Directory.toString, action, parentId.toString)
          )
    } yield (basePermissions ++ parentPermissions).distinct
  }

  override def isPermitted(
      tokenId: String,
      orgId: DirectoryId,
      directoryId: DirectoryId,
      action: String
  ): Future[Boolean] = {
    for {
      permissions <- buildPermissions(orgId, directoryId, action)
      results <- permissionTokenService.isPermitted(tokenId, permissions)
    } yield results.exists(result => result)
  }

  override def isPermitted(
      orgId: DirectoryId,
      username: String,
      directoryId: DirectoryId,
      actions: Seq[String]
  ): Future[Map[String, Boolean]] = {
    val fn = actions
      .map(action => {
        action -> isPermitted(orgId, username, directoryId, action)
      })
      .toMap
    Future.collect(fn)
  }

  override def isPermitted(
      tokenId: String,
      orgId: DirectoryId,
      directoryId: DirectoryId,
      actions: Seq[String]
  ): Future[Map[String, Boolean]] = {
    val fn = actions
      .map(action => {
        action -> isPermitted(tokenId, orgId, directoryId, action)
      })
      .toMap
    Future.collect(fn)
  }
}

case class DirectoryPermissionServiceImplV2 @Inject() (
    directoryService: DirectoryService,
    orgAuthService: OrgAuthorizationClientService,
    permissionTokenService: PermissionTokenService
) extends DirectoryPermissionService
    with Logging {
  override def isPermitted(
      orgId: Long,
      username: String,
      directoryId: DirectoryId,
      action: String
  ): Future[Boolean] = {
    val permission =
      PermissionProviders.permissionBuilder.perm(
        orgId,
        DirectoryType.Directory.toString,
        action,
        directoryId.toString
      )
    orgAuthService.isPermitted(orgId, username, permission)
  }

  override def isPermitted(
      tokenId: String,
      orgId: DirectoryId,
      directoryId: DirectoryId,
      action: String
  ): Future[Boolean] = {
    permissionTokenService.isPermitted(tokenId, buildPermission(orgId, directoryId, action)).flatMap {
      case false if DirectoryPermissionService.InheritedTokenActions.contains(action) =>
        isPermittedByParent(tokenId, orgId, directoryId, action)
      case isPermitted => Future.value(isPermitted)
    }
  }

  private def isPermittedByParent(
      tokenId: String,
      orgId: Long,
      directoryId: DirectoryId,
      action: String
  ): Future[Boolean] = {
    directoryService
      .listParentIds(orgId, directoryId)
      .map(_.toSeq)
      .rescue {
        case ex: Throwable =>
          logger.error(s"Can't list the parents of directory $directoryId to check $action of a token", ex)
          Future.value(Seq.empty)
      }
      .flatMap(parentIds => {
        val permissions = parentIds.map(parentId => buildPermission(orgId, parentId, action))
        permissionTokenService.isPermitted(tokenId, permissions)
      })
      .map(_.contains(true))
  }

  private def buildPermission(orgId: Long, directoryId: DirectoryId, action: String): String =
    PermissionProviders.permissionBuilder.perm(orgId, DirectoryType.Directory.toString, action, directoryId.toString)

  override def isPermitted(
      orgId: DirectoryId,
      username: String,
      directoryId: DirectoryId,
      actions: Seq[String]
  ): Future[Map[String, Boolean]] = {
    val fn = actions
      .map(action => {
        val permission = PermissionProviders.permissionBuilder
          .perm(orgId, DirectoryType.Directory.toString, action, directoryId.toString)
        action -> orgAuthService.isPermitted(orgId, username, permission)
      })
      .toMap
    Future.collect(fn)
  }

  override def isPermitted(
      tokenId: String,
      orgId: DirectoryId,
      directoryId: DirectoryId,
      actions: Seq[String]
  ): Future[Map[String, Boolean]] = {
    val fn = actions
      .map(action => {
        action -> isPermitted(tokenId, orgId, directoryId, action)
      })
      .toMap
    Future.collect(fn)
  }
}
