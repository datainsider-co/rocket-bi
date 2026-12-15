package co.datainsider.semantic.service

import co.datainsider.semantic.compiler.MetricSqlRenderer
import co.datainsider.semantic.domain._
import co.datainsider.semantic.repository.MetricRepository
import com.twitter.util.Future

trait MetricHealthChecker {

  /** None when the definition is healthy, otherwise the reason it is broken. */
  def check(orgId: Long, definition: MetricDefinition): Future[Option[String]]
}

/**
  * Ratio components are resolved straight from the repository (published version, else draft) rather than through
  * MetricService, which itself depends on the checker.
  */
class MetricHealthCheckerImpl(repository: MetricRepository, schema: SchemaLookup) extends MetricHealthChecker {

  override def check(orgId: Long, definition: MetricDefinition): Future[Option[String]] =
    check(orgId, definition, Set.empty)

  private def check(orgId: Long, definition: MetricDefinition, visiting: Set[Long]): Future[Option[String]] =
    definition match {
      case d: SimpleDefinition => checkSimple(orgId, d)
      case r: RatioDefinition =>
        checkComponent(orgId, r.numeratorId, visiting).flatMap {
          case broken @ Some(_) => Future.value(broken)
          case None             => checkComponent(orgId, r.denominatorId, visiting)
        }
    }

  private def checkSimple(orgId: Long, d: SimpleDefinition): Future[Option[String]] = {
    schema.getTable(orgId, d.dbName, d.tblName).map {
      case None => Some(s"table ${d.dbName}.${d.tblName} not found")
      case Some(table) =>
        val existing = table.columns.map(_.name.toLowerCase).toSet
        MetricSqlRenderer.referencedColumns(d).toSeq.sorted.find(c => !existing.contains(c.toLowerCase)).map { c =>
          s"column ${d.dbName}.${d.tblName}.$c not found"
        }
    }
  }

  private def checkComponent(orgId: Long, id: Long, visiting: Set[Long]): Future[Option[String]] = {
    if (visiting.contains(id)) return Future.value(Some(s"component metric id $id is part of a cycle"))
    repository.get(orgId, id).flatMap {
      case None => Future.value(Some(s"component metric id $id not found"))
      case Some(m) if m.status == MetricStatuses.Broken =>
        Future.value(Some(s"component metric '${m.name}' is broken: ${m.brokenReason.getOrElse("unknown reason")}"))
      case Some(m) =>
        effectiveDefinition(m).flatMap {
          case None => Future.value(Some(s"component metric '${m.name}' has no definition"))
          case Some(d) =>
            check(orgId, d, visiting + id).map(_.map(reason => s"component metric '${m.name}' is broken: $reason"))
        }
    }
  }

  private def effectiveDefinition(m: Metric): Future[Option[MetricDefinition]] = m.publishedVersionId match {
    case Some(versionId) => repository.getVersion(versionId).map(_.filter(_.metricId == m.id).map(_.definition))
    case None            => Future.value(m.draftDefinition)
  }
}
