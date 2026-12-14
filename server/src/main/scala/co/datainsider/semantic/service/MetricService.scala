package co.datainsider.semantic.service

import co.datainsider.bi.util.Serializer
import co.datainsider.common.client.exception.{BadRequestError, NotFoundError}
import co.datainsider.semantic.controller.request.{CreateMetricRequest, UpdateMetricRequest}
import co.datainsider.semantic.domain._
import co.datainsider.semantic.repository.MetricRepository
import co.datainsider.share.domain.response.PageResult
import com.twitter.util.Future

trait MetricService {
  def create(orgId: Long, user: String, req: CreateMetricRequest): Future[Metric]

  def update(orgId: Long, user: String, id: Long, req: UpdateMetricRequest): Future[Metric]

  def certify(orgId: Long, user: String, ids: Seq[Long]): Future[Seq[Metric]]

  def discardPending(orgId: Long, id: Long): Future[Metric]

  def delete(orgId: Long, id: Long, force: Boolean): Future[Boolean]

  def get(orgId: Long, id: Long): Future[Metric]

  def list(
      orgId: Long,
      statuses: Set[String],
      keyword: Option[String],
      from: Int,
      size: Int
  ): Future[PageResult[Metric]]

  /** The definition that serves queries: the published version, else the draft. */
  def effectiveDefinition(orgId: Long, id: Long): Future[(Metric, MetricDefinition)]
}

class MetricServiceImpl(repository: MetricRepository, usageFinder: MetricUsageFinder) extends MetricService {

  override def create(orgId: Long, user: String, req: CreateMetricRequest): Future[Metric] = {
    for {
      _ <- check(MetricValidator.validateName(req.name))
      _ <- check(validateDirection(req.direction))
      _ <- check(validateTargets(req.targets))
      existing <- repository.getByName(orgId, req.name)
      _ = if (existing.isDefined) throw BadRequestError(s"metric '${req.name}' already exists")
      _ <- validateDefinition(orgId, req.definition)
      now = System.currentTimeMillis()
      metric = Metric(
        id = 0,
        orgId = orgId,
        name = req.name,
        displayName = req.displayName,
        description = req.description,
        synonyms = req.synonyms,
        format = req.format,
        direction = req.direction,
        status = MetricStatuses.Draft,
        publishedVersionId = None,
        pendingVersionId = None,
        draftDefinition = Some(req.definition),
        targets = Seq.empty,
        source = req.source,
        userModified = false,
        certifiedBy = None,
        certifiedAt = None,
        updatedBy = user,
        updatedAt = now
      )
      id <- repository.create(metric)
      _ <- if (req.targets.nonEmpty) repository.replaceTargets(id, req.targets) else Future.True
      created <- get(orgId, id)
    } yield created
  }

  override def update(orgId: Long, user: String, id: Long, req: UpdateMetricRequest): Future[Metric] = {
    for {
      metric <- get(orgId, id)
      _ <- check(req.direction.map(validateDirection).getOrElse(Right(())))
      _ <- check(req.targets.map(validateTargets).getOrElse(Right(())))
      withDefinition <- applyDefinition(orgId, user, metric, req.definition)
      updated = withDefinition.copy(
        displayName = req.displayName.getOrElse(metric.displayName),
        description = req.description.getOrElse(metric.description),
        synonyms = req.synonyms.getOrElse(metric.synonyms),
        format = req.format.orElse(metric.format),
        direction = req.direction.getOrElse(metric.direction),
        userModified = true,
        updatedBy = user,
        updatedAt = System.currentTimeMillis()
      )
      _ <- repository.update(updated)
      _ <- req.targets.map(repository.replaceTargets(id, _)).getOrElse(Future.True)
      result <- get(orgId, id)
    } yield result
  }

  /** Certified metrics keep serving the published version: a changed definition goes to a pending version. */
  private def applyDefinition(
      orgId: Long,
      user: String,
      metric: Metric,
      newDefinition: Option[MetricDefinition]
  ): Future[Metric] = {
    newDefinition match {
      case None => Future.value(metric)
      case Some(definition) =>
        def same(a: MetricDefinition, b: MetricDefinition) = Serializer.toJson(a) == Serializer.toJson(b)
        validateDefinition(orgId, definition).flatMap { _ =>
          metric.publishedVersionId match {
            case None =>
              Future.value(
                if (metric.draftDefinition.exists(same(_, definition))) metric
                else metric.copy(draftDefinition = Some(definition))
              )
            case Some(publishedId) =>
              for {
                published <- loadVersion(metric, publishedId)
                pending <- metric.pendingVersionId.map(loadVersion(metric, _).map(Some(_))).getOrElse(Future.None)
                result <-
                  if (same(published.definition, definition)) {
                    // Reverting to the published definition leaves nothing pending.
                    Future.value(metric.copy(pendingVersionId = None))
                  } else if (pending.exists(p => same(p.definition, definition))) Future.value(metric)
                  else {
                    // Version rows are immutable history: a superseded pending row is no longer referenced by the
                    // metric but stays in metric_version so listVersions shows every definition that was proposed.
                    repository
                      .createVersion(MetricVersion(0, metric.id, definition, user, System.currentTimeMillis()))
                      .map(versionId => metric.copy(pendingVersionId = Some(versionId)))
                  }
              } yield result
          }
        }
    }
  }

  private def loadVersion(metric: Metric, versionId: Long): Future[MetricVersion] = {
    repository.getVersion(versionId).map {
      case Some(v) if v.metricId == metric.id => v
      case _ => throw NotFoundError(s"version $versionId of metric '${metric.name}' not found")
    }
  }

  override def certify(orgId: Long, user: String, ids: Seq[Long]): Future[Seq[Metric]] = {
    // Resolve and validate everything first so a bad id does not leave a half-certified batch.
    Future.collect(ids.map(id => get(orgId, id).flatMap(prepareCertify(orgId, _)))).flatMap { plans =>
      plans.foldLeft(Future.value(Seq.empty[Metric])) { (acc, plan) =>
        acc.flatMap(done => plan(user).map(done :+ _))
      }
    }
  }

  private def prepareCertify(orgId: Long, metric: Metric): Future[String => Future[Metric]] = {
    (metric.pendingVersionId, metric.publishedVersionId, metric.draftDefinition) match {
      case (Some(pendingId), _, _) =>
        loadVersion(metric, pendingId).flatMap(v => validateDefinition(orgId, v.definition)).map { _ => user =>
          val now = System.currentTimeMillis()
          save(
            metric.copy(
              publishedVersionId = Some(pendingId),
              pendingVersionId = None,
              status = MetricStatuses.Certified,
              certifiedBy = Some(user),
              certifiedAt = Some(now),
              updatedBy = user,
              updatedAt = now
            )
          )
        }
      case (None, None, Some(draft)) =>
        validateDefinition(orgId, draft).map { _ => user =>
          val now = System.currentTimeMillis()
          repository.createVersion(MetricVersion(0, metric.id, draft, user, now)).flatMap { versionId =>
            save(
              metric.copy(
                publishedVersionId = Some(versionId),
                draftDefinition = None,
                status = MetricStatuses.Certified,
                certifiedBy = Some(user),
                certifiedAt = Some(now),
                updatedBy = user,
                updatedAt = now
              )
            )
          }
        }
      case _ => Future.exception(BadRequestError(s"metric '${metric.name}' has nothing to certify"))
    }
  }

  private def save(metric: Metric): Future[Metric] = {
    repository.update(metric).flatMap(_ => get(metric.orgId, metric.id))
  }

  override def discardPending(orgId: Long, id: Long): Future[Metric] = {
    get(orgId, id).flatMap { metric =>
      if (metric.pendingVersionId.isEmpty) Future.value(metric)
      else save(metric.copy(pendingVersionId = None, updatedAt = System.currentTimeMillis()))
    }
  }

  override def delete(orgId: Long, id: Long, force: Boolean): Future[Boolean] = {
    for {
      metric <- get(orgId, id)
      usages <- if (force) Future.value(Seq.empty) else usageFinder.find(orgId, id)
      _ = if (usages.nonEmpty) {
        throw BadRequestError(s"metric '${metric.name}' is used by ${usages.size} widget(s); delete with force to remove it")
      }
      deleted <- repository.delete(orgId, id)
    } yield deleted
  }

  override def get(orgId: Long, id: Long): Future[Metric] = {
    repository.get(orgId, id).map(_.getOrElse(throw NotFoundError(s"metric $id not found")))
  }

  override def list(
      orgId: Long,
      statuses: Set[String],
      keyword: Option[String],
      from: Int,
      size: Int
  ): Future[PageResult[Metric]] = repository.list(orgId, statuses, keyword, from, size)

  override def effectiveDefinition(orgId: Long, id: Long): Future[(Metric, MetricDefinition)] = {
    get(orgId, id).flatMap { metric =>
      if (metric.status == MetricStatuses.Broken) {
        Future.exception(BadRequestError(s"metric '${metric.name}' is broken"))
      } else {
        metric.publishedVersionId match {
          case Some(versionId) => loadVersion(metric, versionId).map(v => (metric, v.definition))
          case None =>
            metric.draftDefinition match {
              case Some(d) => Future.value((metric, d))
              case None    => Future.exception(NotFoundError(s"metric '${metric.name}' has no definition"))
            }
        }
      }
    }
  }

  /** Validates a definition; ratio components resolve to their effective definition in the same org. */
  private def validateDefinition(orgId: Long, definition: MetricDefinition): Future[Unit] = {
    val componentIds = definition match {
      case r: RatioDefinition => Seq(r.numeratorId, r.denominatorId).distinct
      case _                  => Seq.empty
    }
    Future
      .collect(componentIds.map { cid =>
        // A missing or broken component is "unresolved" (reported by the validator); other failures propagate.
        // A never-certified draft component is allowed: its effective definition is its draft definition.
        effectiveDefinition(orgId, cid).map(r => Option(cid -> r._2)).handle {
          case _: NotFoundError | _: BadRequestError => None
        }
      })
      .flatMap { resolved =>
        val byId = resolved.flatten.toMap
        check(MetricValidator.validate(definition, byId.get))
      }
  }

  private def validateDirection(direction: String): Either[String, Unit] =
    Either.cond(Directions.All.contains(direction), (), s"unsupported direction '$direction'")

  private def validateTargets(targets: Seq[MetricTarget]): Either[String, Unit] =
    targets.find(t => !Grains.All.contains(t.grain)) match {
      case Some(t) => Left(s"unsupported target grain '${t.grain}'")
      case None    => Right(())
    }

  private def check(result: Either[String, Unit]): Future[Unit] = result match {
    case Right(_)  => Future.Unit
    case Left(msg) => Future.exception(BadRequestError(msg))
  }
}
