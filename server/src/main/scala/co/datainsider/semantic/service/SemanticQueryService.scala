package co.datainsider.semantic.service

import co.datainsider.bi.domain.RelationshipInfo
import co.datainsider.bi.domain.chart.{ChartSetting, TableChartSetting, TableColumn}
import co.datainsider.bi.domain.query._
import co.datainsider.bi.domain.request.ChartRequest
import co.datainsider.bi.engine.clickhouse.DataTable
import co.datainsider.bi.service.{QueryService, RelationshipService}
import co.datainsider.bi.util.{MonthNumFormatter, QuarterNumFormatter, WeekNumFormatter}
import co.datainsider.common.client.exception.{
  BadRequestError,
  DbExecuteError,
  DbNotFoundError,
  InternalError,
  NotFoundError,
  TableNotFoundError
}
import co.datainsider.semantic.compiler.{DimensionResolver, MetricExpander, TimeRange}
import co.datainsider.semantic.controller.request.{DimensionRequest, SemanticPreviewRequest, SemanticQueryRequest}
import co.datainsider.semantic.domain.{
  ChartTypes,
  Grains,
  Metric,
  MetricDefinition,
  MetricSources,
  MetricStatuses,
  RatioDefinition,
  SimpleDefinition
}
import co.datainsider.semantic.service.SemanticResultMerger.{GroupRow, OutputColumn, RatioOf, ValueOf}
import com.twitter.util.Future

import scala.util.Try

/**
  * @param querySetting    the widget setting to save the query as: it references metrics and keeps the time range as
  *                        a filter of the metrics' time field. None when the query cannot be saved as one widget.
  * @param unsavableReason why querySetting is None; set exactly when it is
  */
case class SemanticQueryResponse(
    headers: Seq[String],
    records: Seq[Seq[Any]],
    querySetting: Option[ChartSetting],
    unsavableReason: Option[String] = None
)

trait SemanticQueryService {
  def query(req: SemanticQueryRequest): Future[SemanticQueryResponse]

  /** Runs an unsaved definition as a metric named "preview"; the response has no savable setting. */
  def preview(req: SemanticPreviewRequest): Future[SemanticQueryResponse]
}

class SemanticQueryServiceImpl(
    queryService: QueryService,
    metricService: MetricService,
    metricExpander: MetricExpander,
    relationshipService: RelationshipService
) extends SemanticQueryService {
  import SemanticQueryServiceImpl.{DifferentBaseTables, PreviewId, previewMetric}

  private type Table = (String, String)

  /** Finds a metric and the definition to compute it from. */
  private type Resolver = Long => Future[(Metric, MetricDefinition)]

  /**
    * A metric queried as one column of its base table's group.
    * @param definition what the column is computed from
    * @param timeFields time fields of the definitions the column is computed from
    */
  private case class QueryColumn(metric: Metric, definition: MetricDefinition, base: Table, timeFields: Set[String])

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
    Future(req.getOrganizationId()).flatMap { orgId =>
      execute(orgId, req, metricService.effectiveDefinition(orgId, _))
    }
  }

  override def preview(req: SemanticPreviewRequest): Future[SemanticQueryResponse] = {
    for {
      orgId <- Future(req.getOrganizationId())
      _ <- metricService.validate(orgId, req.definition)
      resolve: Resolver = {
        case PreviewId => Future.value((previewMetric(orgId), req.definition))
        case id        => metricService.effectiveDefinition(orgId, id)
      }
      queryReq = SemanticQueryRequest(
        Seq(PreviewId),
        req.dimensions,
        Seq.empty,
        req.timeRange,
        req.limit,
        request = req.request
      )
      response <- execute(orgId, queryReq, resolve).rescue {
        // The definition is the caller's input: a table or column it names that cannot be read is a bad request.
        case e @ (_: NotFoundError | _: TableNotFoundError | _: DbNotFoundError | _: DbExecuteError) =>
          Future.exception(BadRequestError(s"cannot preview the definition: ${e.getMessage}", e))
      }
    } yield response.copy(querySetting = None, unsavableReason = None)
  }

  private def execute(orgId: Long, req: SemanticQueryRequest, resolve: Resolver): Future[SemanticQueryResponse] = {
    for {
      _ <- Future(validateRequest(req))
      plans <- Future.collect(req.metricIds.distinct.map(plan(resolve, _)))
      info <- relationshipService.getGlobal(orgId)
      _ = plans.foreach(p => checkReachable(p, req, info))
      _ = if (req.timeRange.isDefined) plans.foreach(checkTimeField)
      groups = plans.flatMap(_.columns).groupBy(_.metric.id).values.map(_.head).toSeq.groupBy(_.base).values.toSeq
      rows <- Future.collect(groups.map(queryGroup(orgId, req, info, _)))
    } yield {
      // Groups are queried in full: a per-group limit would drop rows other groups still need.
      val records = SemanticResultMerger.merge(rows, plans.map(_.output), req.dimensions.map(sortKey))
      val oneBaseTable = groups.size == 1 && plans.forall(_.output.isInstanceOf[ValueOf])
      val savable = if (oneBaseTable) savableSetting(req, plans, groups.head.head.base) else Left(DifferentBaseTables)
      SemanticQueryResponse(
        headers = req.dimensions.map(dimensionName) ++ plans.map(_.metric.name),
        records = req.limit.fold(records)(records.take),
        querySetting = savable.toOption,
        unsavableReason = savable.left.toOption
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
    req.timeRange.map(TimeRange.validate).foreach(_.left.foreach(msg => throw BadRequestError(msg)))
    req.chartType.filterNot(ChartTypes.All.contains).foreach { chartType =>
      val expected = ChartTypes.All.toSeq.sorted.mkString(", ")
      throw BadRequestError(s"unsupported chart type '$chartType', expected one of $expected")
    }
  }

  private def plan(resolve: Resolver, id: Long): Future[Plan] = {
    resolve(id).flatMap {
      case (metric, d: SimpleDefinition) =>
        Future.value(Plan(metric, Seq(QueryColumn(metric, d, table(d), d.timeField.toSet)), ValueOf(metric.id), Seq(d)))
      case (metric, r: RatioDefinition) =>
        for {
          numerator <- component(resolve, metric, r.numeratorId)
          denominator <- component(resolve, metric, r.denominatorId)
        } yield {
          val (num, numDef) = numerator
          val (den, denDef) = denominator
          if (table(numDef) == table(denDef)) {
            // MetricExpander renders a same-table ratio as one expression.
            val timeFields = numDef.timeField.toSet ++ denDef.timeField
            val column = QueryColumn(metric, r, table(numDef), timeFields)
            Plan(metric, Seq(column), ValueOf(metric.id), Seq(numDef, denDef))
          } else {
            val columns = Seq(
              QueryColumn(num, numDef, table(numDef), numDef.timeField.toSet),
              QueryColumn(den, denDef, table(denDef), denDef.timeField.toSet)
            )
            Plan(metric, columns, RatioOf(num.id, den.id), Seq(numDef, denDef))
          }
        }
    }
  }

  private def component(resolve: Resolver, ratio: Metric, id: Long): Future[(Metric, SimpleDefinition)] = {
    resolve(id).map {
      case (metric, d: SimpleDefinition) => (metric, d)
      case (metric, _) =>
        throw BadRequestError(s"metric '${ratio.name}': component '${metric.name}' must be simple")
    }
  }

  private def table(d: SimpleDefinition): Table = (d.dbName, d.tblName)

  /** Dimensions and filters may only use tables reached from every base table of the metric through many_to_one. */
  private def checkReachable(plan: Plan, req: SemanticQueryRequest, info: RelationshipInfo): Unit = {
    val uses = req.dimensions.map(d => ("grouped", fieldColumn(d.field))) ++
      req.filters.flatMap(filterColumns).map(("filtered", _))
    plan.columns.map(_.base).distinct.foreach { base =>
      val reachable = DimensionResolver.reachableTables(base, info)
      uses.filterNot { case (_, (db, tbl, _)) => reachable.contains((db, tbl)) }.foreach {
        case (verb, (db, tbl, column)) =>
          throw BadRequestError(
            s"metric '${plan.metric.name}' cannot be $verb by $db.$tbl.$column: " +
              s"the table is not reachable from ${base._1}.${base._2} through many-to-one relationships"
          )
      }
    }
  }

  /** @return (db, table, column) of every field a filter reads */
  private def filterColumns(c: Condition): Seq[(String, String, String)] = c match {
    case And(cs)                  => cs.toSeq.flatMap(filterColumns)
    case Or(cs)                   => cs.toSeq.flatMap(filterColumns)
    case f: FieldRelatedCondition => Seq(fieldColumn(f.field))
    case f: EqualField            => Seq(fieldColumn(f.leftField), fieldColumn(f.rightField))
    case f: NotEqualField         => Seq(fieldColumn(f.leftField), fieldColumn(f.rightField))
    case other                    => throw BadRequestError(s"unsupported filter ${other.getClass.getSimpleName}")
  }

  private def fieldColumn(f: Field): (String, String, String) = f match {
    case t: TableField      => (t.dbName, t.tblName, t.fieldName)
    case e: ExpressionField => (e.dbName, e.tblName, e.fieldName)
    case c: CalculatedField => (c.dbName, c.tblName, c.fieldName)
    case other              => throw BadRequestError(s"unsupported field ${other.getClass.getSimpleName}")
  }

  private def checkTimeField(plan: Plan): Unit = {
    if (plan.definitions.exists(_.timeField.isEmpty)) {
      throw BadRequestError(s"metric '${plan.metric.name}' has no time field, so it cannot be filtered by a time range")
    }
  }

  private def queryGroup(
      orgId: Long,
      req: SemanticQueryRequest,
      relationships: RelationshipInfo,
      columns: Seq[QueryColumn]
  ): Future[Seq[GroupRow]] = {
    Future
      .collect(columns.map(c => metricExpander.toFunction(orgId, c.metric, c.definition, None, req.timeRange)))
      .flatMap { expanded =>
        val metricColumns = columns.zip(expanded).map { case (c, fn) => TableColumn(c.metric.name, fn) }
        val setting = TableChartSetting(
          columns = dimensionColumns(req) ++ metricColumns,
          filters = filters(req.filters ++ req.timeRange.map(rangeCondition(columns, _)))
        )
        // Raw values (no rounding), joined through the org's global relationships only.
        queryService.queryUnformatted(ChartRequest(querySetting = setting, request = req.request), relationships)
      }
      .map(toRows(_, req.dimensions.size, columns.map(_.metric.id)))
  }

  /**
    * Keeps only rows inside the range for at least one metric of the group, so out-of-range periods are neither
    * scanned nor returned. Each metric still applies the range to its own time field in its CASE WHEN.
    */
  private def rangeCondition(columns: Seq[QueryColumn], range: TimeRange): Condition = {
    val (db, tbl) = columns.head.base
    val perField: Seq[Condition] = columns.flatMap(_.timeFields).distinct.sorted.map { timeField =>
      val field = TableField(db, tbl, timeField, "String")
      And(Array[Condition](GreaterThanOrEqual(field, range.from), LessThan(field, range.to)))
    }
    perField match {
      case Seq(one) => one
      case many     => Or(many.toArray)
    }
  }

  private def toRows(table: DataTable, dimensionCount: Int, metricIds: Seq[Long]): Seq[GroupRow] = {
    table.records.toSeq.map { record =>
      def value(index: Int): Option[Object] = if (index < record.length) Option(record(index)) else None
      GroupRow(
        dimensions = (0 until dimensionCount).map(value(_).map(_.toString).orNull),
        values = metricIds.zipWithIndex.flatMap {
          case (id, j) => value(dimensionCount + j).map(v => id -> number(v.toString))
        }.toMap
      )
    }
  }

  private def number(value: String): Double =
    Try(value.toDouble).getOrElse(throw InternalError(s"metric value '$value' is not a number"))

  private def dimensionColumns(req: SemanticQueryRequest): Array[TableColumn] =
    req.dimensions.map(d => TableColumn(dimensionName(d), GroupBy(d.field, d.timeGrain.map(grainFunction)))).toArray

  private def dimensionName(d: DimensionRequest): String =
    d.timeGrain.fold(d.field.fieldName)(grain => s"${d.field.fieldName}_$grain")

  private def grainFunction(grain: String): ScalarFunction = grain match {
    case "day"     => ToDate()
    case "week"    => ToWeekNum()
    case "month"   => ToMonthNum()
    case "quarter" => ToQuarterNum()
    case "year"    => ToYear()
  }

  /** Week, month and quarter come back as labels (2024-W1, 2024-Jan, 2024-Q1); sort them by period number. */
  private def sortKey(d: DimensionRequest): String => String = d.timeGrain match {
    case Some("week")    => WeekNumFormatter.deformat(_).toString
    case Some("month")   => MonthNumFormatter.deformat(_).toString
    case Some("quarter") => QuarterNumFormatter.deformat(_).toString
    case _               => identity
  }

  /** TableChartSetting ORs its filters; every condition must hold. */
  private def filters(conditions: Seq[Condition]): Array[Condition] =
    if (conditions.isEmpty) Array.empty else Array(And(conditions.toArray))

  private def savableSetting(req: SemanticQueryRequest, plans: Seq[Plan], base: Table): Either[String, ChartSetting] = {
    val metrics = plans.map { p =>
      val timeFields = p.columns.flatMap(_.timeFields).distinct
      SavableMetric(p.metric.id, p.metric.name, if (timeFields.size == 1) timeFields.headOption else None)
    }
    SavableSettingBuilder.build(
      req.chartType.getOrElse(ChartTypes.Table),
      dimensionColumns(req),
      metrics,
      base,
      req.filters,
      req.timeRange
    )
  }
}

object SemanticQueryServiceImpl {

  val DifferentBaseTables =
    "metrics from different base tables cannot be saved as one widget; save them as separate widgets"

  /** The id a previewed definition is planned under: no saved metric has id 0. */
  private val PreviewId = 0L

  private def previewMetric(orgId: Long): Metric =
    Metric(
      id = PreviewId,
      orgId = orgId,
      name = "preview",
      displayName = "Preview",
      description = "",
      synonyms = Seq.empty,
      format = None,
      direction = "neutral",
      status = MetricStatuses.Draft,
      publishedVersionId = None,
      pendingVersionId = None,
      draftDefinition = None,
      targets = Seq.empty,
      source = MetricSources.Manual,
      userModified = false,
      certifiedBy = None,
      certifiedAt = None,
      updatedBy = "",
      updatedAt = 0L
    )
}
