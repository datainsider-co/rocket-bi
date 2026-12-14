package co.datainsider.semantic.service

import co.datainsider.bi.domain.RelationshipInfo
import co.datainsider.bi.domain.chart.{ChartSetting, TableChartSetting, TableColumn}
import co.datainsider.bi.domain.query._
import co.datainsider.bi.domain.request.ChartRequest
import co.datainsider.bi.domain.response.JsonTableResponse
import co.datainsider.bi.service.{QueryService, RelationshipService}
import co.datainsider.common.client.exception.{BadRequestError, InternalError}
import co.datainsider.semantic.compiler.{DimensionResolver, MetricExpander}
import co.datainsider.semantic.controller.request.{DimensionRequest, SemanticQueryRequest}
import co.datainsider.semantic.domain.{Grains, Metric, RatioDefinition, SimpleDefinition}
import co.datainsider.semantic.service.SemanticResultMerger.{GroupRow, OutputColumn, RatioOf, ValueOf}
import com.twitter.util.Future

import scala.util.Try

/** @param querySetting set only when every metric shares one base table; it references metrics and has no time range */
case class SemanticQueryResponse(headers: Seq[String], records: Seq[Seq[Any]], querySetting: Option[ChartSetting])

trait SemanticQueryService {
  def query(req: SemanticQueryRequest): Future[SemanticQueryResponse]
}

class SemanticQueryServiceImpl(
    queryService: QueryService,
    metricService: MetricService,
    metricExpander: MetricExpander,
    relationshipService: RelationshipService
) extends SemanticQueryService {

  private type Table = (String, String)

  /**
    * QueryService joins tables only with the relationships of the request's dashboard, merged with the org's global
    * ones. No dashboard has this id, so the query joins through the global relationships only.
    */
  private val GlobalRelationshipsOnly: Long = -1L

  /** A simple metric queried as one column of its base table's group. */
  private case class QueryColumn(metric: Metric, base: Table)

  /**
    * How one requested metric is computed: from columns of the groups, then one output column.
    * @param definitions every simple definition it is computed from (for time range checks)
    */
  private case class Plan(
      metric: Metric,
      columns: Seq[QueryColumn],
      output: OutputColumn,
      definitions: Seq[SimpleDefinition]
  )

  override def query(req: SemanticQueryRequest): Future[SemanticQueryResponse] = {
    for {
      orgId <- Future(req.getOrganizationId())
      _ = validateRequest(req)
      plans <- Future.collect(req.metricIds.distinct.map(plan(orgId, _)))
      info <- relationshipService.getGlobal(orgId)
      _ = plans.foreach(p => checkDimensions(p, req.dimensions, info))
      _ = if (req.timeRange.isDefined) plans.foreach(checkTimeField)
      groups = plans.flatMap(_.columns).groupBy(_.metric.id).values.map(_.head).toSeq.groupBy(_.base).values.toSeq
      rows <- Future.collect(groups.map(queryGroup(orgId, req, _)))
    } yield {
      val records = SemanticResultMerger.merge(rows, plans.map(_.output))
      val oneBaseTable = groups.size == 1 && plans.forall(_.output.isInstanceOf[ValueOf])
      SemanticQueryResponse(
        headers = req.dimensions.map(dimensionName) ++ plans.map(_.metric.name),
        records = req.limit.fold(records)(records.take),
        querySetting = if (oneBaseTable) Some(savableSetting(req, plans)) else None
      )
    }
  }

  private def validateRequest(req: SemanticQueryRequest): Unit = {
    if (req.metricIds.isEmpty) throw BadRequestError("at least one metric is required")
    req.limit.filter(_ <= 0).foreach(l => throw BadRequestError(s"limit must be positive, got $l"))
    req.dimensions.flatMap(_.timeGrain).filterNot(Grains.All.contains).foreach { grain =>
      val expected = Grains.All.toSeq.sorted.mkString(", ")
      throw BadRequestError(s"unsupported time grain '$grain', expected one of $expected")
    }
  }

  private def plan(orgId: Long, id: Long): Future[Plan] = {
    metricService.effectiveDefinition(orgId, id).flatMap {
      case (metric, d: SimpleDefinition) =>
        Future.value(Plan(metric, Seq(QueryColumn(metric, table(d))), ValueOf(metric.id), Seq(d)))
      case (metric, r: RatioDefinition) =>
        for {
          numerator <- component(orgId, metric, r.numeratorId)
          denominator <- component(orgId, metric, r.denominatorId)
        } yield {
          val (num, numDef) = numerator
          val (den, denDef) = denominator
          if (table(numDef) == table(denDef)) {
            // MetricExpander renders a same-table ratio as one expression.
            Plan(metric, Seq(QueryColumn(metric, table(numDef))), ValueOf(metric.id), Seq(numDef, denDef))
          } else {
            val columns = Seq(QueryColumn(num, table(numDef)), QueryColumn(den, table(denDef)))
            Plan(metric, columns, RatioOf(num.id, den.id), Seq(numDef, denDef))
          }
        }
    }
  }

  private def component(orgId: Long, ratio: Metric, id: Long): Future[(Metric, SimpleDefinition)] = {
    metricService.effectiveDefinition(orgId, id).map {
      case (metric, d: SimpleDefinition) => (metric, d)
      case (metric, _) =>
        throw BadRequestError(s"metric '${ratio.name}': component '${metric.name}' must be simple")
    }
  }

  private def table(d: SimpleDefinition): Table = (d.dbName, d.tblName)

  private def checkDimensions(plan: Plan, dimensions: Seq[DimensionRequest], info: RelationshipInfo): Unit = {
    plan.columns.map(_.base).distinct.foreach { base =>
      val reachable = DimensionResolver.reachableTables(base, info)
      dimensions.map(_.field).filterNot(f => reachable.contains((f.dbName, f.tblName))).foreach { f =>
        throw BadRequestError(
          s"metric '${plan.metric.name}' cannot be grouped by ${f.dbName}.${f.tblName}.${f.fieldName}: " +
            s"the table is not reachable from ${base._1}.${base._2} through many-to-one relationships"
        )
      }
    }
  }

  private def checkTimeField(plan: Plan): Unit = {
    if (plan.definitions.exists(_.timeField.isEmpty)) {
      throw BadRequestError(s"metric '${plan.metric.name}' has no time field, so it cannot be filtered by a time range")
    }
  }

  private def queryGroup(orgId: Long, req: SemanticQueryRequest, columns: Seq[QueryColumn]): Future[Seq[GroupRow]] = {
    val metricFunctions = columns.map(c => MetricFunction(c.metric.id, c.metric.name))
    Future
      .collect(metricFunctions.map(metricExpander.toFunction(orgId, _, req.timeRange)))
      .flatMap { expanded =>
        val metricColumns = columns.zip(expanded).map { case (c, fn) => TableColumn(c.metric.name, fn) }
        val setting = TableChartSetting(
          columns = dimensionColumns(req) ++ metricColumns,
          filters = filters(req)
        )
        queryService.query(
          ChartRequest(
            querySetting = setting,
            dashboardId = Some(GlobalRelationshipsOnly),
            from = if (req.limit.isDefined) 0 else -1,
            size = req.limit.getOrElse(-1),
            request = req.request
          )
        )
      }
      .map {
        case r: JsonTableResponse => toRows(r, req.dimensions.size, columns.map(_.metric.id))
        case other =>
          throw InternalError(s"unexpected response ${other.getClass.getSimpleName} for a table query")
      }
  }

  private def toRows(response: JsonTableResponse, dimensionCount: Int, metricIds: Seq[Long]): Seq[GroupRow] = {
    def text(record: com.fasterxml.jackson.databind.JsonNode, index: Int): Option[String] =
      Option(record.get(index.toString)).filterNot(_.isNull).map(_.asText())

    (0 until response.records.size()).map { i =>
      val record = response.records.get(i)
      GroupRow(
        dimensions = (0 until dimensionCount).map(text(record, _).orNull),
        values = metricIds.zipWithIndex.flatMap {
          case (id, j) => text(record, dimensionCount + j).flatMap(v => Try(v.toDouble).toOption).map(id -> _)
        }.toMap
      )
    }
  }

  private def dimensionColumns(req: SemanticQueryRequest): Array[TableColumn] =
    req.dimensions.map(d => TableColumn(dimensionName(d), GroupBy(d.field, d.timeGrain.map(grainFunction)))).toArray

  private def dimensionName(d: DimensionRequest): String =
    d.timeGrain.fold(d.field.fieldName)(grain => s"${d.field.fieldName}_$grain")

  private def grainFunction(grain: String): ScalarFunction = grain match {
    case "day"     => ToDate()
    case "week"    => ToWeek()
    case "month"   => ToMonth()
    case "quarter" => ToQuarter()
    case "year"    => ToYear()
  }

  /** TableChartSetting ORs its filters; the request's filters must all hold. */
  private def filters(req: SemanticQueryRequest): Array[Condition] =
    if (req.filters.isEmpty) Array.empty else Array(And(req.filters.toArray))

  private def savableSetting(req: SemanticQueryRequest, plans: Seq[Plan]): TableChartSetting =
    TableChartSetting(
      columns = dimensionColumns(req) ++
        plans.map(p => TableColumn(p.metric.name, MetricFunction(p.metric.id, p.metric.name))),
      filters = filters(req)
    )
}
