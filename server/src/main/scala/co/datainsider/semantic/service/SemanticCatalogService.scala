package co.datainsider.semantic.service

import co.datainsider.bi.service.RelationshipService
import co.datainsider.common.client.exception.{BadRequestError, NotFoundError}
import co.datainsider.schema.client.SchemaClientService
import co.datainsider.schema.domain.column.Column
import co.datainsider.semantic.compiler.DimensionResolver
import co.datainsider.semantic.domain._
import co.datainsider.semantic.repository.ColumnSemanticRepository
import com.twitter.util.Future

/**
  * name is always the warehouse column name, the one queries use; displayName is the label set by an admin, if any.
  * description is empty when neither the schema nor the admin gave one.
  */
case class CatalogColumn(
    name: String,
    `type`: String,
    description: String,
    displayName: Option[String] = None,
    synonyms: Seq[String] = Seq.empty
)

case class CatalogTable(dbName: String, tblName: String, columns: Seq[CatalogColumn])

/**
  * @param targets every target of the metric, whatever its grain and validity; clients pick the one that applies
  * @param tables  tables whose columns can be used as dimensions of the metric (its base table included)
  */
case class CatalogMetric(
    id: Long,
    name: String,
    displayName: String,
    description: String,
    synonyms: Seq[String],
    format: Option[String],
    direction: String,
    targets: Seq[MetricTarget] = Seq.empty,
    tables: Seq[CatalogTable] = Seq.empty
)

trait SemanticCatalogService {

  /** Certified metrics with the tables and columns they can be grouped by. */
  def catalog(orgId: Long): Future[Seq[CatalogMetric]]
}

class SemanticCatalogServiceImpl(
    metricService: MetricService,
    relationshipService: RelationshipService,
    schemaClientService: SchemaClientService,
    columnSemanticRepository: ColumnSemanticRepository,
    pageSize: Int = 200
) extends SemanticCatalogService {

  private type Table = (String, String)

  override def catalog(orgId: Long): Future[Seq[CatalogMetric]] = {
    for {
      metrics <- listCertified(orgId, from = 0, found = Seq.empty)
      info <- relationshipService.getGlobal(orgId)
      reachable <- Future.collect(metrics.map(reachableTables(orgId, _, info)))
      tableColumns <- loadColumns(orgId, reachable.flatten.toSet)
    } yield {
      metrics.zip(reachable).map {
        case (metric, tables) =>
          CatalogMetric(
            id = metric.id,
            name = metric.name,
            displayName = metric.displayName,
            description = metric.description,
            synonyms = metric.synonyms,
            format = metric.format,
            direction = metric.direction,
            targets = metric.targets,
            tables = tables.toSeq.sorted.map { case table @ (db, tbl) =>
              CatalogTable(db, tbl, tableColumns.getOrElse(table, Seq.empty))
            }
          )
      }
    }
  }

  private def listCertified(orgId: Long, from: Int, found: Seq[Metric]): Future[Seq[Metric]] = {
    metricService.list(orgId, Set(MetricStatuses.Certified), None, from, pageSize).flatMap { page =>
      val all = found ++ page.data
      if (page.data.size < pageSize) Future.value(all) else listCertified(orgId, from + pageSize, all)
    }
  }

  /**
    * A ratio can be grouped only by what both of its components can be grouped by. Components resolve one level
    * only, as in queries: a component that is not simple leaves the ratio with no tables, so cycles terminate.
    */
  private def reachableTables(
      orgId: Long,
      metric: Metric,
      info: co.datainsider.bi.domain.RelationshipInfo
  ): Future[Set[Table]] = {
    def fromSimple(d: SimpleDefinition): Set[Table] = DimensionResolver.reachableTables((d.dbName, d.tblName), info)
    val unresolved: PartialFunction[Throwable, Set[Table]] = { case _: NotFoundError | _: BadRequestError => Set.empty }

    metricService
      .effectiveDefinition(orgId, metric.id)
      .flatMap {
        case (_, d: SimpleDefinition) => Future.value(fromSimple(d))
        case (_, r: RatioDefinition) =>
          Future
            .collect(Seq(r.numeratorId, r.denominatorId).map { id =>
              metricService.effectiveDefinition(orgId, id).map {
                case (_, d: SimpleDefinition) => fromSimple(d)
                case _                        => Set.empty[Table]
              }.handle(unresolved)
            })
            .map(_.reduce(_ intersect _))
      }
      .handle(unresolved)
  }

  private def loadColumns(orgId: Long, tables: Set[Table]): Future[Map[Table, Seq[CatalogColumn]]] = {
    for {
      settings <- loadColumnSemantics(orgId, tables)
      loaded <- Future.collect(tables.toSeq.map { table =>
        schemaClientService
          .getTable(orgId, table._1, table._2)
          .map { schema =>
            val tableSettings = settings.getOrElse(table, Map.empty)
            table -> schema.columns.flatMap(c => toCatalogColumn(c, tableSettings.get(c.name)))
          }
          .handle { case _: NotFoundError => table -> Seq.empty[CatalogColumn] }
      })
    } yield loaded.toMap
  }

  /** Hidden columns are left out; an admin's description replaces the schema's. */
  private def toCatalogColumn(column: Column, settings: Option[ColumnSemantic]): Option[CatalogColumn] = {
    if (settings.exists(_.hidden)) None
    else
      Some(
        CatalogColumn(
          name = column.name,
          `type` = column.getColumnType,
          description = settings.flatMap(_.description).orElse(column.description).getOrElse(""),
          displayName = settings.flatMap(_.displayName),
          synonyms = settings.map(_.synonyms).getOrElse(Seq.empty)
        )
      )
  }

  private def loadColumnSemantics(orgId: Long, tables: Set[Table]): Future[Map[Table, Map[String, ColumnSemantic]]] = {
    Future
      .collect(tables.map(_._1).toSeq.map(db => columnSemanticRepository.list(orgId, db, None)))
      .map(_.flatten.groupBy(c => (c.dbName, c.tblName)).mapValues(_.map(c => c.columnName -> c).toMap))
  }
}
