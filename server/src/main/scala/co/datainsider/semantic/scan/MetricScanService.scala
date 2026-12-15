package co.datainsider.semantic.scan

import co.datainsider.bi.domain.Dashboard
import co.datainsider.bi.domain.chart.Widget
import co.datainsider.bi.repository.{DashboardRepository, DirectoryRepository}
import co.datainsider.common.client.exception.BadRequestError
import co.datainsider.semantic.domain._
import co.datainsider.semantic.repository.MetricRepository
import co.datainsider.semantic.service.{MetricService, SchemaLookup}
import com.twitter.inject.Logging
import com.twitter.util.Future

import java.util.concurrent.ConcurrentHashMap
import scala.collection.mutable

case class ScanReport(
    created: Int,
    evidenceUpdated: Int,
    broken: Int,
    recovered: Int,
    cardinalitiesInferred: Int,
    skippedWidgets: Int
)

trait MetricScanService {

  /** Turns the org's widgets and measures into draft metrics, refreshes metric health and infers cardinalities. */
  def scan(orgId: Long, user: String): Future[ScanReport]
}

/**
  * Writes straight to the repository rather than through MetricService.create: a scan is not an editor, so it never
  * touches definition, name, status, certification, updatedBy/updatedAt or userModified of an existing metric; on a
  * match it only rewrites evidence. Every definition still goes through MetricValidator before it is written.
  */
class MetricScanServiceImpl(
    repository: MetricRepository,
    schemaLookup: SchemaLookup,
    dashboardRepository: DashboardRepository,
    directoryRepository: DirectoryRepository,
    metricService: MetricService,
    cardinalityInferrer: CardinalityInferrer,
    pageSize: Int = 100
) extends MetricScanService
    with Logging {

  private val MaxNameLength = 63
  private val running = ConcurrentHashMap.newKeySet[Long]()

  /** An existing metric with every definition it holds (draft and every version, superseded ones included). */
  private case class Known(metric: Metric, definitions: Seq[MetricDefinition], effective: Option[MetricDefinition])

  /**
    * Mutable state of one scan run. `byKey` maps a `ScanKey` to the metric holding it: through any definition the
    * metric holds or has held, or through the key it was created from (kept through admin edits).
    * `dismissed` holds the keys of deleted scan-created metrics, which are never created again.
    */
  private class Run(val orgId: Long, val user: String, known: Seq[Known], val dismissed: Set[String]) {
    val byKey: mutable.Map[String, Long] = mutable.Map.empty
    val definitions: mutable.Map[Long, MetricDefinition] = mutable.Map.empty
    val usedNames: mutable.Set[String] = mutable.Set(known.map(_.metric.name): _*)
    val evidence: mutable.LinkedHashMap[Long, MetricEvidence] = mutable.LinkedHashMap.empty
    var created = 0

    // smallest id wins when two metrics share a key, so matching is deterministic
    known.sortBy(_.metric.id).foreach { k =>
      k.definitions.foreach(d => if (!byKey.contains(ScanKey.of(d))) byKey(ScanKey.of(d)) = k.metric.id)
      k.effective.foreach(definitions(k.metric.id) = _)
    }
    known.sortBy(_.metric.id).foreach(k => k.metric.scanKey.foreach(key => if (!byKey.contains(key)) byKey(key) = k.metric.id))

    def uniqueName(base: String): String = {
      val name =
        if (!usedNames.contains(base)) base
        else
          Iterator
            .from(2)
            .map { n =>
              val suffix = s"_$n"
              base.take(MaxNameLength - suffix.length) + suffix
            }
            .find(!usedNames.contains(_))
            .get
      usedNames += name
      name
    }
  }

  override def scan(orgId: Long, user: String): Future[ScanReport] = {
    if (!running.add(orgId)) Future.exception(BadRequestError("a metric scan is already running for this organization"))
    else Future.Unit.flatMap(_ => runScan(orgId, user)).ensure(running.remove(orgId))
  }

  private def runScan(orgId: Long, user: String): Future[ScanReport] = {
    // one schema read per database for the whole run: harvesting and every metric's health check share it
    val schema = schemaLookup.runScoped()
    for {
      inputs <- Future.join(schema.listTables(orgId), listDashboards(orgId), repository.listAll(orgId))
      (tables, dashboards, metrics) = inputs
      known <- Future.collect(metrics.map(loadKnown))
      dismissed <- repository.listDismissedScanKeys(orgId)
      run = new Run(orgId, user, known, dismissed)
      sortedTables = tables.sortBy(t => (t.dbName, t.name))
      harvested = WidgetMetricHarvester.harvestWithStats(
        sortedDashboards(dashboards),
        sortedTables.map(t => (t.dbName, t.name) -> t).toMap
      )
      (widgetCandidates, skippedWidgets) = harvested
      measures = MeasureMetricHarvester.harvest(sortedTables)
      _ <- sequentially(mergeCandidates(widgetCandidates, measures.simples))(processSimple(run, _))
      _ <- sequentially(dedupeRatios(measures.ratios))(processRatio(run, _))
      evidenceUpdated <- writeEvidence(run, known)
      health <- refreshHealth(orgId, schema)
      cardinalities <- inferCardinality(orgId)
    } yield ScanReport(run.created, evidenceUpdated, health._1, health._2, cardinalities, skippedWidgets)
  }

  /**
    * Dashboards that still have a live directory. Moving a dashboard to the trash deletes its directory row (it goes
    * to `deleted_directory`) but keeps the dashboard row, so a trashed dashboard has no live directory.
    */
  private def listDashboards(orgId: Long, from: Int = 0, found: Seq[Dashboard] = Seq.empty): Future[Seq[Dashboard]] = {
    dashboardRepository.list(orgId, from, pageSize).flatMap { page =>
      liveOnly(orgId, page).flatMap { live =>
        val all = found ++ live
        if (page.size < pageSize) Future.value(all) else listDashboards(orgId, from + pageSize, all)
      }
    }
  }

  private def liveOnly(orgId: Long, dashboards: Seq[Dashboard]): Future[Seq[Dashboard]] = {
    if (dashboards.isEmpty) Future.value(dashboards)
    else
      directoryRepository.listByDashboardIds(orgId, dashboards.map(_.id).distinct.toArray).map { directories =>
        val live = directories.flatMap(_.dashboardId).toSet
        dashboards.filter(d => live.contains(d.id))
      }
  }

  /** Dashboards by id, widgets by id: the harvest (and so naming) does not depend on storage order. */
  private def sortedDashboards(dashboards: Seq[Dashboard]): Seq[Dashboard] =
    dashboards.distinctBy(_.id).sortBy(_.id).map { d =>
      d.copy(widgets = d.widgets.map(_.sortBy((w: Widget) => w.id)))
    }

  private implicit class DistinctBy[A](values: Seq[A]) {
    def distinctBy[K](f: A => K): Seq[A] = {
      val seen = mutable.Set.empty[K]
      values.filter(v => seen.add(f(v)))
    }
  }

  private def loadKnown(m: Metric): Future[Known] = {
    repository.listVersions(m.id).map { versions =>
      val published = m.publishedVersionId.flatMap(id => versions.find(_.id == id)).map(_.definition)
      Known(m, (m.draftDefinition.toSeq ++ versions.map(_.definition)).distinct, published.orElse(m.draftDefinition))
    }
  }

  /**
    * One candidate per `CandidateKey`. Widget candidates come first, in harvest order, and keep their source, display
    * name, time field and evidence; a measure with the same key gives its name (a column name chosen by a person beats
    * a generated one) and adds its `measure` to the evidence. Among measures with the same key, the first one with a
    * name of its own wins over generated ones (ratio components), else the first (tables sorted by db and name).
    */
  private[scan] def mergeCandidates(widgets: Seq[ScanCandidate], measures: Seq[ScanCandidate]): Seq[ScanCandidate] = {
    def generated(c: ScanCandidate): Boolean = c.suggestedName == MetricNames.suggest(c.definition)
    val firstMeasure = mutable.LinkedHashMap.empty[String, ScanCandidate]
    measures.foreach { c =>
      val key = CandidateKey.of(c.definition)
      firstMeasure.get(key) match {
        case None                                         => firstMeasure(key) = c
        case Some(prev) if generated(prev) && !generated(c) => firstMeasure(key) = c
        case Some(_)                                      => ()
      }
    }
    val merged = widgets.distinctBy(c => CandidateKey.of(c.definition)).map { w =>
      firstMeasure.remove(CandidateKey.of(w.definition)) match {
        case Some(m) =>
          w.copy(
            suggestedName = m.suggestedName,
            evidence = w.evidence.copy(measure = w.evidence.measure.orElse(m.evidence.measure))
          )
        case None => w
      }
    }
    merged ++ firstMeasure.values
  }

  private def dedupeRatios(ratios: Seq[RatioCandidate]): Seq[RatioCandidate] =
    ratios.distinctBy(r => (CandidateKey.of(r.numerator.definition), CandidateKey.of(r.denominator.definition)))

  private def processSimple(run: Run, c: ScanCandidate): Future[Unit] = {
    val key = ScanKey.of(c.definition)
    run.byKey.get(key) match {
      case Some(id) =>
        recordEvidence(run, id, c.evidence)
        Future.Unit
      case None if run.dismissed.contains(key) => Future.Unit
      case None =>
        create(run, c.definition, c.suggestedName, c.displayName, c.source, c.evidence, _ => None).map {
          _.foreach(id => run.byKey(key) = id)
        }
    }
  }

  private def processRatio(run: Run, r: RatioCandidate): Future[Unit] = {
    val ids = for {
      numId <- run.byKey.get(ScanKey.of(r.numerator.definition))
      denId <- run.byKey.get(ScanKey.of(r.denominator.definition))
    } yield RatioDefinition(numId, denId)
    ids match {
      case None =>
        warn(s"metric scan of org ${run.orgId}: skip ratio '${r.suggestedName}', a component was dismissed or could not be created")
        Future.Unit
      case Some(ratio) =>
        val key = ScanKey.of(ratio)
        run.byKey.get(key) match {
          case Some(id) =>
            recordEvidence(run, id, r.evidence)
            Future.Unit
          case None if run.dismissed.contains(key) => Future.Unit
          case None =>
            create(run, ratio, r.suggestedName, r.displayName, MetricSources.ScanMeasure, r.evidence, run.definitions.get)
              .map(_.foreach(id => run.byKey(key) = id))
        }
    }
  }

  /** Several candidates matching one metric (through different held definitions) add up. */
  private def recordEvidence(run: Run, id: Long, e: MetricEvidence): Unit = {
    val merged = run.evidence.get(id) match {
      case None => e
      case Some(prev) =>
        MetricEvidence(
          prev.widgetCount + e.widgetCount,
          (prev.widgetIds ++ e.widgetIds).distinct,
          (prev.dashboardIds ++ e.dashboardIds).distinct,
          prev.measure.orElse(e.measure)
        )
    }
    run.evidence(id) = MetricEvidence.truncated(merged)
  }

  /** Creates a draft; a candidate that fails validation or the write is logged and skipped, never fails the scan. */
  private def create(
      run: Run,
      definition: MetricDefinition,
      suggestedName: String,
      displayName: String,
      source: String,
      evidence: MetricEvidence,
      resolve: Long => Option[MetricDefinition]
  ): Future[Option[Long]] = {
    val name = run.uniqueName(suggestedName)
    val valid = for {
      _ <- MetricValidator.validateName(name)
      _ <- MetricValidator.validate(definition, resolve)
    } yield ()
    valid match {
      case Left(reason) =>
        warn(s"metric scan of org ${run.orgId}: skip candidate '$name': $reason")
        Future.None
      case Right(_) =>
        val metric = Metric(
          id = 0,
          orgId = run.orgId,
          name = name,
          displayName = displayName,
          description = "",
          synonyms = Seq.empty,
          format = None,
          direction = "neutral",
          status = MetricStatuses.Draft,
          publishedVersionId = None,
          pendingVersionId = None,
          draftDefinition = Some(definition),
          targets = Seq.empty,
          source = source,
          userModified = false,
          certifiedBy = None,
          certifiedAt = None,
          updatedBy = run.user,
          updatedAt = System.currentTimeMillis(),
          evidence = Some(MetricEvidence.truncated(evidence)),
          scanKey = Some(ScanKey.of(definition))
        )
        repository
          .create(metric)
          .map { id =>
            run.created += 1
            run.definitions(id) = definition
            Option(id)
          }
          .handle {
            case e: Throwable =>
              warn(s"metric scan of org ${run.orgId}: failed to create '$name': ${e.getMessage}")
              None
          }
    }
  }

  /**
    * Writes the evidence of matched metrics; a `scan_widget` metric no candidate matched loses its widget evidence
    * (its measure is kept). Unchanged evidence is not rewritten.
    * @return matched metrics plus metrics whose widget evidence was cleared
    */
  private def writeEvidence(run: Run, known: Seq[Known]): Future[Int] = {
    val current = known.map(k => k.metric.id -> k.metric.evidence).toMap
    def changed(update: (Long, MetricEvidence)): Boolean = !current.get(update._1).flatten.contains(update._2)
    val cleared = known.collect {
      case Known(m, _, _) if m.source == MetricSources.ScanWidget && !run.evidence.contains(m.id) =>
        m.id -> MetricEvidence(0, Seq.empty, Seq.empty, m.evidence.flatMap(_.measure))
    }.filter(changed)
    val writes = run.evidence.toSeq.filter(changed) ++ cleared
    sequentially(writes) {
      case (id, e) =>
        repository.updateEvidence(run.orgId, id, e).unit.handle {
          case ex: Throwable =>
            warn(s"metric scan of org ${run.orgId}: failed to update evidence of metric $id: ${ex.getMessage}")
        }
    }.map(_ => run.evidence.size + cleared.size)
  }

  /**
   * Refreshes every metric, simple ones before ratios: a ratio's health depends on its components' status.
   * @return (newly broken, recovered)
   */
  private def refreshHealth(orgId: Long, schema: SchemaLookup): Future[(Int, Int)] = {
    for {
      metrics <- repository.listAll(orgId)
      known <- Future.collect(metrics.map(loadKnown))
      (ratios, simples) = known.partition(_.effective.exists(_.isInstanceOf[RatioDefinition]))
      results <- sequentially(simples.sortBy(_.metric.id) ++ ratios.sortBy(_.metric.id)) { k =>
        metricService
          .refreshHealth(orgId, k.metric.id, schema)
          .map(after => Option(k.metric.status -> after.status))
          .handle {
            case e: Throwable =>
              warn(s"metric scan of org $orgId: failed to refresh health of metric ${k.metric.id}: ${e.getMessage}")
              None
          }
      }
    } yield {
      val transitions = results.flatten
      val broken = transitions.count { case (before, after) => before != MetricStatuses.Broken && after == MetricStatuses.Broken }
      val recovered = transitions.count { case (before, after) => before == MetricStatuses.Broken && after != MetricStatuses.Broken }
      (broken, recovered)
    }
  }

  private def inferCardinality(orgId: Long): Future[Int] =
    cardinalityInferrer.infer(orgId).handle {
      case e: Throwable =>
        warn(s"metric scan of org $orgId: cardinality inference failed: ${e.getMessage}")
        0
    }

  private def sequentially[A, B](items: Seq[A])(f: A => Future[B]): Future[Seq[B]] =
    items.foldLeft(Future.value(Vector.empty[B])) { (acc, item) => acc.flatMap(done => f(item).map(done :+ _)) }
}
