package co.datainsider.semantic.service

import co.datainsider.bi.service.RelationshipService
import co.datainsider.common.client.exception.{BadRequestError, NotFoundError}
import co.datainsider.schema.client.SchemaClientService
import co.datainsider.semantic.compiler.DimensionResolver
import co.datainsider.semantic.domain._
import com.twitter.util.Future

/** description is empty when the schema has none */
case class CatalogColumn(name: String, `type`: String, description: String)

case class CatalogTable(dbName: String, tblName: String, columns: Seq[CatalogColumn])

/** @param tables tables whose columns can be used as dimensions of the metric (its base table included) */
case class CatalogMetric(
    id: Long,
    name: String,
    displayName: String,
    description: String,
    synonyms: Seq[String],
    format: Option[String],
    direction: String,
    tables: Seq[CatalogTable]
)

trait SemanticCatalogService {

  /** Certified metrics with the tables and columns they can be grouped by. */
  def catalog(orgId: Long): Future[Seq[CatalogMetric]]
}

class SemanticCatalogServiceImpl(
    metricService: MetricService,
    relationshipService: RelationshipService,
    schemaClientService: SchemaClientService,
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
    Future
      .collect(tables.toSeq.map { table =>
        schemaClientService
          .getTable(orgId, table._1, table._2)
          .map(schema => table -> schema.columns.map(c => CatalogColumn(c.name, c.getColumnType, c.description.getOrElse(""))))
          .handle { case _: NotFoundError => table -> Seq.empty[CatalogColumn] }
      })
      .map(_.toMap)
  }
}
