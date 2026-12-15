package co.datainsider.semantic.scan

import co.datainsider.bi.domain.Dashboard
import co.datainsider.bi.domain.chart.{Chart, Widget}
import co.datainsider.bi.domain.query._
import co.datainsider.bi.util.Serializer
import co.datainsider.schema.domain.TableSchema
import co.datainsider.schema.domain.column.{Column, DateColumn, DateTime64Column, DateTimeColumn}
import co.datainsider.semantic.domain._
import com.fasterxml.jackson.databind.JsonNode

import scala.collection.JavaConverters._
import scala.collection.mutable.ArrayBuffer
import scala.util.Try

/**
  * Turns the aggregates used by existing chart widgets into draft metric candidates.
  * Pure: everything it needs is passed in. A widget it cannot read is skipped, never fails the harvest.
  */
object WidgetMetricHarvester {

  private val Aggregations = Map(
    "sum" -> "SUM",
    "count" -> "COUNT",
    "count_distinct" -> "COUNT_DISTINCT",
    "avg" -> "AVG",
    "min" -> "MIN",
    "max" -> "MAX"
  )
  private val GroupByClassName = "group"

  /**
    * Subtrees that are not the chart's output columns: conditions (WHERE, HAVING, joins), orderings and nested
    * queries, whose aggregates are computed under their own conditions.
    */
  private val SkippedKeys =
    Set("filters", "sorts", "aggregate_conditions", "join_conditions", "views", "sql_views", "query_views")

  /** One aggregate of one widget. `definition.timeField` is always None here; it is decided per group. */
  private case class Occurrence(
      definition: SimpleDefinition,
      label: Option[String],
      widgetId: Long,
      dashboardId: Long,
      timeColumns: Set[String]
  )

  private case class AggregateNode(node: JsonNode, label: Option[String])
  private case class GroupedColumn(dbName: String, tblName: String, column: String)

  def isTemporal(column: Column): Boolean =
    column match {
      case _: DateColumn | _: DateTimeColumn | _: DateTime64Column => true
      case _                                                       => false
    }

  /** Candidates merged by `CandidateKey`, one per key, most used first. */
  def harvest(dashboards: Seq[Dashboard], tables: Map[(String, String), TableSchema]): Seq[ScanCandidate] =
    harvestWithStats(dashboards, tables)._1

  /**
    * Like `harvest`, plus the number of skipped widgets: charts that have aggregates (or cannot be read at all) but
    * yield no candidate. Charts without aggregates and non-chart widgets are not counted.
    */
  def harvestWithStats(
      dashboards: Seq[Dashboard],
      tables: Map[(String, String), TableSchema]
  ): (Seq[ScanCandidate], Int) = {
    val perWidget = for {
      dashboard <- dashboards
      widget <- dashboard.widgets.getOrElse(Array.empty[Widget]).toSeq
    } yield harvestWidget(dashboard.id, widget, tables)

    val candidates = perWidget
      .flatMap(_.occurrences)
      .groupBy(o => CandidateKey.of(o.definition))
      .toSeq
      .map { case (key, group) => key -> toCandidate(group, tables) }
      .sortBy { case (key, candidate) => (-candidate.evidence.widgetCount, key) }
      .map(_._2)
    (candidates, perWidget.count(_.skipped))
  }

  private case class WidgetHarvest(occurrences: Seq[Occurrence], skipped: Boolean)

  private def harvestWidget(dashboardId: Long, widget: Widget, tables: Map[(String, String), TableSchema]): WidgetHarvest =
    widget match {
      case chart: Chart =>
        Try(harvestChart(dashboardId, chart, tables))
          .map { case (occurrences, hasAggregates) => WidgetHarvest(occurrences, hasAggregates && occurrences.isEmpty) }
          .getOrElse(WidgetHarvest(Seq.empty, skipped = true))
      case _ => WidgetHarvest(Seq.empty, skipped = false)
    }

  /** @return the occurrences and whether the chart has any aggregate output column */
  private def harvestChart(
      dashboardId: Long,
      chart: Chart,
      tables: Map[(String, String), TableSchema]
  ): (Seq[Occurrence], Boolean) = {
    val tree = Serializer.mapper.underlying.valueToTree[JsonNode](chart.setting)
    val aggregates = ArrayBuffer.empty[AggregateNode]
    val groupedColumns = ArrayBuffer.empty[GroupedColumn]
    walk(tree, aggregates, groupedColumns)

    // Filters are OR-ed together: more than one element cannot be a metric's filter.
    val filters = Option(chart.setting.filters).getOrElse(Array.empty[Condition])
    val occurrences =
      if (filters.length > 1) Seq.empty
      else {
        val leaves = filters.toSeq.flatMap(CandidateKey.flatten)
        aggregates.flatMap(aggregate => toOccurrence(aggregate, leaves, groupedColumns, dashboardId, chart.id, tables))
      }
    (occurrences, aggregates.nonEmpty)
  }

  /** Finds the chart's output columns (`TableColumn`s) and reads aggregates and group-bys only from them. */
  private def walk(
      node: JsonNode,
      aggregates: ArrayBuffer[AggregateNode],
      groupedColumns: ArrayBuffer[GroupedColumn]
  ): Unit = {
    if (node.isObject) {
      if (isTableColumn(node)) walkFunction(node.get("function"), labelOf(node), aggregates, groupedColumns)
      else
        node.fields().asScala.foreach { entry =>
          if (!SkippedKeys.contains(entry.getKey)) walk(entry.getValue, aggregates, groupedColumns)
        }
    } else if (node.isArray) {
      node.elements().asScala.foreach(walk(_, aggregates, groupedColumns))
    }
  }

  private def isTableColumn(node: JsonNode): Boolean =
    node.path("name").isTextual && node.path("function").isObject

  /** Walks a column's function; descends through wrappers such as `dynamic_function`. */
  private def walkFunction(
      node: JsonNode,
      label: Option[String],
      aggregates: ArrayBuffer[AggregateNode],
      groupedColumns: ArrayBuffer[GroupedColumn]
  ): Unit = {
    if (node.isObject) {
      val className = node.path("class_name").asText()
      if (Aggregations.contains(className)) {
        if (!hasScalarFunction(node)) aggregates += AggregateNode(node, label)
      } else if (className == GroupByClassName) {
        groupedColumnOf(node).foreach(groupedColumns += _)
      } else {
        node.elements().asScala.foreach(walkFunction(_, label, aggregates, groupedColumns))
      }
    } else if (node.isArray) {
      node.elements().asScala.foreach(walkFunction(_, label, aggregates, groupedColumns))
    }
  }

  private def hasScalarFunction(node: JsonNode): Boolean = {
    val scalar = node.get("scalar_function")
    scalar != null && !scalar.isNull
  }

  /** The label users see: the `TableColumn`'s `name`. */
  private def labelOf(column: JsonNode): Option[String] =
    Option(column.get("name")).filter(_.isTextual).map(_.asText()).filter(_.nonEmpty)

  private def groupedColumnOf(node: JsonNode): Option[GroupedColumn] = {
    val field = node.path("field")
    if (field.path("class_name").asText() == "table_field")
      Some(
        GroupedColumn(
          field.path("db_name").asText(),
          field.path("tbl_name").asText(),
          field.path("field_name").asText()
        )
      )
    else None
  }

  private def toOccurrence(
      aggregate: AggregateNode,
      leaves: Seq[Condition],
      groupedColumns: Seq[GroupedColumn],
      dashboardId: Long,
      widgetId: Long,
      tables: Map[(String, String), TableSchema]
  ): Option[Occurrence] = {
    val fieldNode = aggregate.node.get("field")
    require(fieldNode != null && fieldNode.isObject, "aggregate function without a field")
    val field = Serializer.mapper.underlying.treeToValue(fieldNode, classOf[Field])
    val aggregation = Aggregations(aggregate.node.path("class_name").asText())

    for {
      (dbName, tblName, measure) <- measureOf(field)
      table <- tables.get((dbName, tblName))
      (kept, dateFilterColumns) = splitFilters(leaves, dbName, tblName, table)
      definition = SimpleDefinition(dbName, tblName, measure, aggregation, kept, None)
      if MetricValidator.validate(definition, _ => None).isRight
    } yield {
      val groupedDates = groupedColumns.collect {
        case GroupedColumn(db, tbl, column)
            if db.equalsIgnoreCase(dbName) && tbl.equalsIgnoreCase(tblName) && isTemporalColumn(table, column) =>
          column
      }
      Occurrence(definition, aggregate.label, widgetId, dashboardId, dateFilterColumns ++ groupedDates)
    }
  }

  private def measureOf(field: Field): Option[(String, String, MeasureExpr)] =
    field match {
      case t: TableField      => Some((t.dbName, t.tblName, ColumnRef(t.fieldName)))
      case e: ExpressionField => MeasureParser.parseArithmetic(e.expression).map(m => (e.dbName, e.tblName, m))
      case c: CalculatedField => MeasureParser.parseArithmetic(c.expression).map(m => (c.dbName, c.tblName, m))
      case _                  => None
    }

  /**
    * Drops date conditions on the base table (a time range, not part of the definition) and conditions on other
    * tables (a dimension slice); keeps the rest for validation.
    * @return the kept conditions and the base-table date columns that were filtered on
    */
  private def splitFilters(
      leaves: Seq[Condition],
      dbName: String,
      tblName: String,
      table: TableSchema
  ): (Seq[Condition], Set[String]) = {
    val kept = ArrayBuffer.empty[Condition]
    val dateColumns = Set.newBuilder[String]
    leaves.foreach {
      case c: FieldRelatedCondition =>
        c.field match {
          case t: TableField if t.dbName.equalsIgnoreCase(dbName) && t.tblName.equalsIgnoreCase(tblName) =>
            if (isTemporalColumn(table, t.fieldName)) dateColumns += t.fieldName else kept += c
          case _: TableField => ()
          case _             => kept += c
        }
      case other => kept += other
    }
    (kept, dateColumns.result())
  }

  private def isTemporalColumn(table: TableSchema, name: String): Boolean =
    table.columns.exists(column => column.name == name && isTemporal(column))

  /** A date column that can be a metric's time field: temporal, and a name the SQL renderer can write. */
  private[scan] def isTimeFieldCandidate(column: Column): Boolean =
    isTemporal(column) && SqlIdentifiers.isValid(column.name)

  private def toCandidate(group: Seq[Occurrence], tables: Map[(String, String), TableSchema]): ScanCandidate = {
    val first = group.head.definition
    val widgetIds = group.map(_.widgetId).distinct
    val dashboardIds = group.map(_.dashboardId).distinct
    val definition = first.copy(timeField = timeFieldOf(group, tables.get((first.dbName, first.tblName))))
    val suggestedName = MetricNames.suggest(definition)
    val labels = group.flatMap(o => o.label.map(o.widgetId -> _)).distinct.map(_._2)
    ScanCandidate(
      definition = definition,
      suggestedName = suggestedName,
      displayName = mostCommon(labels).getOrElse(suggestedName),
      source = MetricSources.ScanWidget,
      evidence = MetricEvidence.truncated(MetricEvidence(widgetIds.size, widgetIds, dashboardIds, measure = None))
    )
  }

  /** The base-table date column most widgets group or filter by; else the table's only date column. */
  private def timeFieldOf(group: Seq[Occurrence], table: Option[TableSchema]): Option[String] = {
    val usedPerWidget = group
      .groupBy(_.widgetId)
      .values
      .toSeq
      .flatMap(_.flatMap(_.timeColumns).distinct)
      .filter(SqlIdentifiers.isValid)
    mostCommon(usedPerWidget).orElse {
      table.map(_.columns.filter(isTimeFieldCandidate)) match {
        case Some(Seq(only)) => Some(only.name)
        case _               => None
      }
    }
  }

  /** Most frequent value; ties go to the alphabetically first. */
  private def mostCommon(values: Seq[String]): Option[String] =
    if (values.isEmpty) None
    else Some(values.groupBy(identity).toSeq.minBy { case (value, hits) => (-hits.size, value) }._1)
}
