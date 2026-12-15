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

  /**
    * Re-checks the effective definition against the schema: marks the metric broken (with a reason) or restores it
    * (certified when it has a published version, otherwise draft). A system change: updatedBy, updatedAt and
    * userModified are left alone.
    */
  def refreshHealth(orgId: Long, id: Long): Future[Metric]

  /** Like `refreshHealth`, reading the schema through `schema` (for example a run-scoped, cached lookup). */
  def refreshHealth(orgId: Long, id: Long, schema: SchemaLookup): Future[Metric]

  def list(
      orgId: Long,
      statuses: Set[String],
      keyword: Option[String],
      from: Int,
      size: Int
  ): Future[PageResult[Metric]]

  /** Like `list`, each metric with its effective definition and its pending one, versions loaded in one batch. */
  def listItems(
      orgId: Long,
      statuses: Set[String],
      keyword: Option[String],
      from: Int,
      size: Int,
      sort: String
  ): Future[PageResult[MetricListItem]]

  /** Metrics of the org whose draft, published or pending definition is a ratio over the metric. */
  def ratiosUsing(orgId: Long, id: Long): Future[Seq[Metric]]

  /** The definition that serves queries: the published version, else the draft. */
  def effectiveDefinition(orgId: Long, id: Long): Future[(Metric, MetricDefinition)]

  /**
    * Checks a definition that belongs to no saved metric (for example one being previewed): fails with a
    * BadRequestError when it is invalid or a ratio component is missing, broken or not simple.
    */
  def validate(orgId: Long, definition: MetricDefinition): Future[Unit]
}

class MetricServiceImpl(repository: MetricRepository, usageFinder: MetricUsageFinder, healthChecker: MetricHealthChecker)
    extends MetricService {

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
        updatedAt = now,
        evidence = None,
        brokenReason = None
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
      result <-
        if (metric.status == MetricStatuses.Broken) refreshHealth(orgId, id)
        else get(orgId, id)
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
        validateDefinition(orgId, definition, selfId = Some(metric.id)).flatMap { _ =>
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
    // Resolve and validate everything first so a bad id does not leave a half-certified batch. Each definition is
    // validated against the state after the batch, so the batch cannot certify ratios of ratios (or cycles).
    for {
      metrics <- Future.collect(ids.distinct.map(get(orgId, _)))
      certifying <- Future.collect(metrics.map(m => definitionToCertify(m).map(m -> _)))
      afterBatch = certifying.map { case (m, d) => m.id -> d }.toMap
      _ <- Future.collect(certifying.map {
        case (m, d) => validateDefinition(orgId, d, selfId = Some(m.id), overrides = afterBatch)
      })
      // A metric whose definition no longer matches the schema cannot be certified; nothing is written for the batch.
      health <- Future.collect(certifying.map { case (m, d) => healthChecker.check(orgId, d).map(m -> _) })
      _ = health.collectFirst { case (m, Some(reason)) => m -> reason }.foreach {
        case (m, reason) => throw BadRequestError(s"metric '${m.name}' cannot be certified: $reason")
      }
      plans = metrics.map(prepareCertify)
      certified <- plans.foldLeft(Future.value(Seq.empty[Metric])) { (acc, plan) =>
        acc.flatMap(done => plan(user).map(done :+ _))
      }
    } yield certified
  }

  private def definitionToCertify(metric: Metric): Future[MetricDefinition] = {
    (metric.pendingVersionId, metric.publishedVersionId, metric.draftDefinition) match {
      case (Some(pendingId), _, _)   => loadVersion(metric, pendingId).map(_.definition)
      case (None, None, Some(draft)) => Future.value(draft)
      case _                         => Future.exception(BadRequestError(s"metric '${metric.name}' has nothing to certify"))
    }
  }

  /** Only called after definitionToCertify succeeded for the metric. */
  private def prepareCertify(metric: Metric): String => Future[Metric] = { user =>
    val now = System.currentTimeMillis()
    val certified = metric.copy(
      status = MetricStatuses.Certified,
      certifiedBy = Some(user),
      certifiedAt = Some(now),
      brokenReason = None,
      updatedBy = user,
      updatedAt = now
    )
    (metric.pendingVersionId, metric.publishedVersionId, metric.draftDefinition) match {
      case (Some(pendingId), _, _) =>
        save(certified.copy(publishedVersionId = Some(pendingId), pendingVersionId = None))
      case (None, None, Some(draft)) =>
        repository.createVersion(MetricVersion(0, metric.id, draft, user, now)).flatMap { versionId =>
          save(certified.copy(publishedVersionId = Some(versionId), draftDefinition = None))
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
      ratios <- if (force) Future.value(Seq.empty) else ratiosUsing(orgId, id)
      _ = if (ratios.nonEmpty) {
        val names = ratios.map(r => s"'${r.name}'").mkString(", ")
        throw BadRequestError(
          s"metric '${metric.name}' is a component of ratio metric(s) $names; delete with force to remove it"
        )
      }
      deleted <- repository.delete(orgId, id)
    } yield deleted
  }

  override def ratiosUsing(orgId: Long, id: Long): Future[Seq[Metric]] = {
    def uses(d: MetricDefinition): Boolean = d match {
      case r: RatioDefinition => r.numeratorId == id || r.denominatorId == id
      case _                  => false
    }
    def definitions(m: Metric): Future[Seq[MetricDefinition]] =
      Future
        .collect((m.publishedVersionId.toSeq ++ m.pendingVersionId).map(repository.getVersion))
        .map(_.flatten.filter(_.metricId == m.id).map(_.definition) ++ m.draftDefinition)
    listAll(orgId, from = 0, found = Seq.empty).flatMap { metrics =>
      Future
        .collect(metrics.filter(_.id != id).map(m => definitions(m).map(ds => m -> ds.exists(uses))))
        .map(_.collect { case (m, true) => m })
    }
  }

  private def listAll(orgId: Long, from: Int, found: Seq[Metric], pageSize: Int = 200): Future[Seq[Metric]] = {
    repository.list(orgId, Set.empty, None, from, pageSize).flatMap { page =>
      val all = found ++ page.data
      if (page.data.size < pageSize) Future.value(all) else listAll(orgId, from + pageSize, all, pageSize)
    }
  }

  override def get(orgId: Long, id: Long): Future[Metric] = {
    repository.get(orgId, id).map(_.getOrElse(throw NotFoundError(s"metric $id not found")))
  }

  override def refreshHealth(orgId: Long, id: Long): Future[Metric] =
    refreshHealthWith(orgId, id, healthChecker.check(orgId, _))

  override def refreshHealth(orgId: Long, id: Long, schema: SchemaLookup): Future[Metric] =
    refreshHealthWith(orgId, id, healthChecker.check(orgId, _, schema))

  private def refreshHealthWith(
      orgId: Long,
      id: Long,
      check: MetricDefinition => Future[Option[String]]
  ): Future[Metric] = {
    get(orgId, id).flatMap { metric =>
      effectiveDefinitionOf(metric).flatMap {
        case None => Future.value(metric)
        case Some(definition) =>
          check(definition).flatMap { result =>
            val target: Option[(String, Option[String])] = result match {
              case Some(reason) =>
                if (metric.status == MetricStatuses.Broken && metric.brokenReason.contains(reason)) None
                else Some(MetricStatuses.Broken -> Some(reason))
              case None if metric.status == MetricStatuses.Broken =>
                val restored =
                  if (metric.publishedVersionId.isDefined) MetricStatuses.Certified else MetricStatuses.Draft
                Some(restored -> None)
              case None if metric.brokenReason.isDefined => Some(metric.status -> None)
              case None                                  => None
            }
            target match {
              case None => Future.value(metric)
              // Only status and broken_reason are written, guarded by the status we read: a concurrent edit of
              // anything else is kept, and a concurrent status change makes this a no-op that returns the new row.
              case Some((status, reason)) =>
                repository.updateHealth(orgId, id, status, reason, metric.status).flatMap(_ => get(orgId, id))
            }
          }
      }
    }
  }

  private def effectiveDefinitionOf(metric: Metric): Future[Option[MetricDefinition]] = {
    metric.publishedVersionId match {
      case Some(versionId) => loadVersion(metric, versionId).map(v => Some(v.definition))
      case None            => Future.value(metric.draftDefinition)
    }
  }

  override def list(
      orgId: Long,
      statuses: Set[String],
      keyword: Option[String],
      from: Int,
      size: Int
  ): Future[PageResult[Metric]] = repository.list(orgId, statuses, keyword, from, size)

  override def listItems(
      orgId: Long,
      statuses: Set[String],
      keyword: Option[String],
      from: Int,
      size: Int,
      sort: String
  ): Future[PageResult[MetricListItem]] = {
    repository.list(orgId, statuses, keyword, from, size, sort).flatMap { page =>
      val versionIds = page.data.flatMap(m => m.publishedVersionId.toSeq ++ m.pendingVersionId).distinct
      repository.getVersions(versionIds).map { versions =>
        val definitions = versions.map(v => v.id -> v).toMap
        def definitionOf(m: Metric, versionId: Long): Option[MetricDefinition] =
          definitions.get(versionId).filter(_.metricId == m.id).map(_.definition)
        val items = page.data.map { m =>
          val effective = m.publishedVersionId.flatMap(definitionOf(m, _)).orElse(m.draftDefinition)
          MetricListItem(m, effective, m.pendingVersionId.flatMap(definitionOf(m, _)))
        }
        PageResult(page.total, items)
      }
    }
  }

  override def effectiveDefinition(orgId: Long, id: Long): Future[(Metric, MetricDefinition)] = {
    get(orgId, id).flatMap { metric =>
      if (metric.status == MetricStatuses.Broken) {
        Future.exception(
          BadRequestError(s"metric '${metric.name}' is broken: ${metric.brokenReason.getOrElse("unknown reason")}")
        )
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

  override def validate(orgId: Long, definition: MetricDefinition): Future[Unit] =
    validateDefinition(orgId, definition, selfId = None)

  /**
    * Validates a definition; ratio components resolve to their effective definition in the same org.
    * @param selfId the metric the definition belongs to; a ratio may not use it as a component
    * @param overrides definitions that components will have once a certify batch is applied
    */
  private def validateDefinition(
      orgId: Long,
      definition: MetricDefinition,
      selfId: Option[Long] = None,
      overrides: Map[Long, MetricDefinition] = Map.empty
  ): Future[Unit] = {
    val componentIds = definition match {
      case r: RatioDefinition => Seq(r.numeratorId, r.denominatorId).distinct
      case _                  => Seq.empty
    }
    if (selfId.exists(componentIds.contains)) {
      return Future.exception(BadRequestError("a ratio metric cannot use itself as a component; components must be other, simple metrics"))
    }
    Future
      .collect(componentIds.map {
        case cid if overrides.contains(cid) => Future.value(Option(cid -> overrides(cid)))
        case cid =>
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
