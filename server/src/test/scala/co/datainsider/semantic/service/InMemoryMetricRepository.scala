package co.datainsider.semantic.service

import co.datainsider.semantic.domain._
import co.datainsider.semantic.repository.MetricRepository
import co.datainsider.share.domain.response.PageResult
import com.twitter.util.Future

import scala.collection.mutable

class InMemoryMetricRepository extends MetricRepository {
  private val metrics = mutable.LinkedHashMap.empty[Long, Metric]
  private val versions = mutable.LinkedHashMap.empty[Long, MetricVersion]
  private val dismissed = mutable.Set.empty[(Long, String)]
  private var nextId = 1L

  private def newId(): Long = synchronized { val id = nextId; nextId += 1; id }

  override def create(m: Metric): Future[Long] = synchronized {
    val id = newId()
    metrics(id) = m.copy(id = id)
    Future.value(id)
  }

  override def get(orgId: Long, id: Long): Future[Option[Metric]] =
    Future.value(metrics.get(id).filter(_.orgId == orgId))

  override def getByName(orgId: Long, name: String): Future[Option[Metric]] =
    Future.value(metrics.values.find(m => m.orgId == orgId && m.name == name))

  override def list(
      orgId: Long,
      statuses: Set[String],
      keyword: Option[String],
      from: Int,
      size: Int,
      sort: String
  ): Future[PageResult[Metric]] = {
    val matching = metrics.values.filter(m => m.orgId == orgId && (statuses.isEmpty || statuses.contains(m.status))).toSeq
    val all =
      if (sort == MetricSorts.WidgetCount) matching.sortBy(m => (-m.evidence.map(_.widgetCount).getOrElse(0), m.name, m.id))
      else matching
    Future.value(PageResult(all.size, all.slice(from, from + size)))
  }

  override def listAll(orgId: Long): Future[Seq[Metric]] =
    Future.value(metrics.values.filter(_.orgId == orgId).toSeq)

  override def update(m: Metric): Future[Boolean] = synchronized {
    val exists = metrics.get(m.id).exists(_.orgId == m.orgId)
    if (exists) metrics(m.id) = m.copy(targets = metrics(m.id).targets, scanKey = metrics(m.id).scanKey)
    Future.value(exists)
  }

  override def updateHealth(
      orgId: Long,
      id: Long,
      status: String,
      brokenReason: Option[String],
      expectedStatus: String
  ): Future[Boolean] = synchronized {
    val matches = metrics.get(id).exists(m => m.orgId == orgId && m.status == expectedStatus)
    if (matches) metrics(id) = metrics(id).copy(status = status, brokenReason = brokenReason)
    Future.value(matches)
  }

  override def updateEvidence(orgId: Long, id: Long, evidence: MetricEvidence): Future[Boolean] = synchronized {
    val matches = metrics.get(id).exists(_.orgId == orgId)
    if (matches) metrics(id) = metrics(id).copy(evidence = Some(MetricEvidence.truncated(evidence)))
    Future.value(matches)
  }

  override def delete(orgId: Long, id: Long): Future[Boolean] = synchronized {
    val exists = metrics.get(id).exists(_.orgId == orgId)
    if (exists) {
      metrics(id).scanKey.foreach(key => dismissed += orgId -> key)
      metrics.remove(id)
      versions.retain((_, v) => v.metricId != id)
    }
    Future.value(exists)
  }

  override def listDismissedScanKeys(orgId: Long): Future[Set[String]] = synchronized {
    Future.value(dismissed.collect { case (`orgId`, key) => key }.toSet)
  }

  override def createVersion(v: MetricVersion): Future[Long] = synchronized {
    val id = newId()
    versions(id) = v.copy(id = id)
    Future.value(id)
  }

  override def getVersion(id: Long): Future[Option[MetricVersion]] = Future.value(versions.get(id))

  override def listVersions(metricId: Long): Future[Seq[MetricVersion]] =
    Future.value(versions.values.filter(_.metricId == metricId).toSeq)

  override def getVersions(ids: Seq[Long]): Future[Seq[MetricVersion]] =
    Future.value(ids.flatMap(versions.get))

  override def replaceTargets(metricId: Long, targets: Seq[MetricTarget]): Future[Boolean] = synchronized {
    metrics.get(metricId).foreach(m => metrics(metricId) = m.copy(targets = targets))
    Future.True
  }
}
