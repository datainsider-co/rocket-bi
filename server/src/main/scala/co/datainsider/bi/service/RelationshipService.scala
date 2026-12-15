package co.datainsider.bi.service

import co.datainsider.bi.domain.{Relationship, RelationshipInfo}
import co.datainsider.bi.domain.query.QueryView
import co.datainsider.bi.repository.RelationshipRepository
import co.datainsider.semantic.service.CardinalityMerger
import com.google.inject.Inject
import com.twitter.util.Future

trait RelationshipService {

  // global relationships
  def getGlobal(orgId: Long): Future[RelationshipInfo]

  def createOrUpdateGlobal(orgId: Long, relationshipInfo: RelationshipInfo): Future[Boolean]

  def deleteGlobal(orgId: Long): Future[Boolean]

  // dashboard relationship
  def get(orgId: Long, dashboardId: Long): Future[RelationshipInfo]

  def createOrUpdate(orgId: Long, dashboardId: Long, dashboardRelationship: RelationshipInfo): Future[Boolean]

  def delete(orgId: Long, dashboardId: Long): Future[Boolean]

  def cleanup(orgId: Long): Future[Boolean]
}

class RelationshipServiceImpl @Inject() (relationshipRepository: RelationshipRepository) extends RelationshipService {

  override def getGlobal(orgId: Long): Future[RelationshipInfo] = {
    relationshipRepository.get(getOrgKey(orgId)).map {
      case Some(relationship) => relationship
      case None               => RelationshipInfo(Seq.empty, Seq.empty)
    }
  }

  override def createOrUpdateGlobal(orgId: Long, relationshipInfo: RelationshipInfo): Future[Boolean] = {
    getGlobal(orgId).flatMap { stored =>
      relationshipRepository.createOrUpdate(getOrgKey(orgId), CardinalityMerger.keepStored(stored, relationshipInfo))
    }
  }

  override def deleteGlobal(orgId: Long): Future[Boolean] = {
    relationshipRepository.delete(getOrgKey(orgId))
  }

  override def get(orgId: Long, dashboardId: Long): Future[RelationshipInfo] = {
    for {
//      allViews <- dashboardService.get(orgId, dashboardId).map(_.getAllQueryViews)
      currentRelationshipInfo <- relationshipRepository.get(getDashboardKey(orgId, dashboardId))
      globalRelationship <- getGlobal(orgId)
    } yield {
      currentRelationshipInfo match {
        case Some(relationshipInfo) =>
          relationshipInfo.copy(
            views = relationshipInfo.views,
            relationships = (relationshipInfo.relationships ++ globalRelationship.relationships).distinct
          )
        case None => RelationshipInfo(globalRelationship.views, globalRelationship.relationships)
      }
    }
  }

  override def createOrUpdate(
      orgId: Long,
      dashboardId: Long,
      dashboardRelationship: RelationshipInfo
  ): Future[Boolean] = {
    relationshipRepository.createOrUpdate(getDashboardKey(orgId, dashboardId), dashboardRelationship)
  }

  override def delete(orgId: Long, dashboardId: Long): Future[Boolean] = {
    relationshipRepository.delete(getDashboardKey(orgId, dashboardId))
  }

  private def populateWithGlobalRelationship(
      queryViews: Seq[QueryView],
      globalRelationship: RelationshipInfo
  ): Seq[Relationship] = {
    globalRelationship.relationships.filter(relationship => {
      queryViews.exists(view => {
        val curViewName = view.aliasName
        val firstViewName = relationship.firstView.aliasName
        val secondViewName = relationship.secondView.aliasName

        curViewName == firstViewName || curViewName == secondViewName
      })
    })
  }

  private def getDashboardKey(orgId: Long, dashboardId: Long): String = {
    s"org_${orgId}_dashboard_${dashboardId}"
  }

  private def getOrgKey(orgId: Long): String = {
    s"org_${orgId}_global"
  }

  override def cleanup(orgId: Long): Future[Boolean] = {
    deleteGlobal(orgId)
    // fixme: can't delete all relationship of organization
  }
}
