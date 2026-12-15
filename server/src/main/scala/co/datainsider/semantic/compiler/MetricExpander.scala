package co.datainsider.semantic.compiler

import co.datainsider.bi.domain.chart.ChartSetting
import co.datainsider.bi.domain.query.{ExpressionField, MetricFunction, SelectExpression}
import co.datainsider.bi.util.Serializer
import co.datainsider.common.client.exception.{BadRequestError, NotFoundError}
import co.datainsider.schema.client.SchemaClientService
import co.datainsider.schema.domain.column._
import co.datainsider.semantic.domain.{Metric, MetricDefinition, RatioDefinition, SimpleDefinition}
import co.datainsider.semantic.service.MetricService
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.node.{ArrayNode, ObjectNode}
import com.twitter.util.Future

import scala.collection.JavaConverters._

trait MetricExpander {

  /** Replaces every MetricFunction in the setting by the SelectExpression of its effective definition. */
  def expand(orgId: Long, setting: ChartSetting): Future[ChartSetting]

  /** The SelectExpression of the metric's effective definition. */
  def toFunction(orgId: Long, fn: MetricFunction, range: Option[TimeRange]): Future[SelectExpression]

  /**
    * The SelectExpression of `definition`, named after `metric`; the definition need not be saved (a preview).
    * Ratio components resolve to their effective definitions.
    */
  def toFunction(
      orgId: Long,
      metric: Metric,
      definition: MetricDefinition,
      aliasName: Option[String],
      range: Option[TimeRange]
  ): Future[SelectExpression]
}

class MetricExpanderImpl(metricService: MetricService, schemaClientService: SchemaClientService)
    extends MetricExpander {

  private val mapper = Serializer.mapper.underlying

  override def expand(orgId: Long, setting: ChartSetting): Future[ChartSetting] = {
    val root = mapper.valueToTree[JsonNode](setting)
    val slots = metricSlots(root)
    if (slots.isEmpty) Future.value(setting)
    else {
      val functions = slots.map(slot => slot -> Serializer.fromJson[MetricFunction](slot.node.toString))
      Future
        .collect(functions.map(_._2).distinct.map(fn => toFunction(orgId, fn, None).map(fn -> _)))
        .map { expanded =>
          val byFunction: Map[MetricFunction, SelectExpression] = expanded.toMap
          functions.foreach { case (slot, fn) => slot.replace(mapper.valueToTree[JsonNode](byFunction(fn))) }
          Serializer.fromJson[ChartSetting](root.toString)
        }
    }
  }

  override def toFunction(orgId: Long, fn: MetricFunction, range: Option[TimeRange]): Future[SelectExpression] = {
    metricService
      .effectiveDefinition(orgId, fn.metricId)
      .rescue {
        case e: NotFoundError =>
          Future.exception(NotFoundError(s"metric '${fn.metricName}' (id ${fn.metricId}): ${e.getMessage}", e))
      }
      .flatMap { case (metric, definition) => toFunction(orgId, metric, definition, fn.aliasName, range) }
  }

  override def toFunction(
      orgId: Long,
      metric: Metric,
      definition: MetricDefinition,
      aliasName: Option[String],
      range: Option[TimeRange]
  ): Future[SelectExpression] = {
    render(orgId, metric, definition, range).map {
      case (base, sql) =>
        val field = ExpressionField(
          expression = sql,
          dbName = base.dbName,
          tblName = base.tblName,
          fieldName = "metric_" + metric.name,
          fieldType = ColType.Double
        )
        SelectExpression(field, aliasName = aliasName)
    }
  }

  /** @return the base-table definition (for db and table names) and the rendered SQL */
  private def render(
      orgId: Long,
      metric: Metric,
      definition: MetricDefinition,
      range: Option[TimeRange]
  ): Future[(SimpleDefinition, String)] = {
    definition match {
      case d: SimpleDefinition =>
        colTypes(orgId, d).map(types => (d, MetricSqlRenderer.renderSimple(d, types, range)))
      case r: RatioDefinition =>
        for {
          num <- component(orgId, metric, r.numeratorId)
          den <- component(orgId, metric, r.denominatorId)
          _ = if (num.dbName != den.dbName || num.tblName != den.tblName) {
            throw BadRequestError(
              s"metric '${metric.name}': ratio across tables is only supported in /semantic/query"
            )
          }
          types <- colTypes(orgId, num)
        } yield (num, MetricSqlRenderer.renderRatio(num, den, types, range))
    }
  }

  private def component(orgId: Long, metric: Metric, id: Long): Future[SimpleDefinition] = {
    metricService
      .effectiveDefinition(orgId, id)
      .rescue {
        case e: NotFoundError =>
          Future.exception(NotFoundError(s"metric '${metric.name}': component metric $id not found", e))
      }
      .map {
        case (_, d: SimpleDefinition) => d
        case (c, _)                   => throw BadRequestError(s"metric '${metric.name}': component '${c.name}' must be simple")
      }
  }

  private def colTypes(orgId: Long, d: SimpleDefinition): Future[Map[String, String]] = {
    schemaClientService.getTable(orgId, d.dbName, d.tblName).map(_.columns.map(c => c.name -> colType(c)).toMap)
  }

  private def colType(column: Column): String = column match {
    case _: BoolColumn       => ColType.Bool
    case _: Int8Column       => ColType.Int8
    case _: Int16Column      => ColType.Int16
    case _: Int32Column      => ColType.Int32
    case _: Int64Column      => ColType.Int64
    case _: UInt8Column      => ColType.UInt8
    case _: UInt16Column     => ColType.UInt16
    case _: UInt32Column     => ColType.UInt32
    case _: UInt64Column     => ColType.UInt64
    case _: FloatColumn      => ColType.Float
    case _: DoubleColumn     => ColType.Double
    case _: StringColumn     => ColType.String
    case _: DateColumn       => ColType.Date
    case _: DateTimeColumn   => ColType.DateTime
    case _: DateTime64Column => ColType.DateTime64
    case _: ArrayColumn      => ColType.Array
    case _: NestedColumn     => ColType.Nested
  }

  /** A metric node in the setting's JSON tree and how to put another node in its place. */
  private case class Slot(node: JsonNode, replace: JsonNode => Unit)

  private def metricSlots(node: JsonNode): Seq[Slot] = node match {
    case obj: ObjectNode =>
      obj.fields().asScala.toList.flatMap { entry =>
        val key = entry.getKey
        slotOrChildren(entry.getValue, obj.set[JsonNode](key, _))
      }
    case arr: ArrayNode =>
      arr.elements().asScala.toList.zipWithIndex.flatMap {
        case (child, i) => slotOrChildren(child, arr.set(i, _))
      }
    case _ => Seq.empty
  }

  private def slotOrChildren(child: JsonNode, replace: JsonNode => Unit): Seq[Slot] = {
    if (child.isObject && child.path("class_name").asText() == "metric") Seq(Slot(child, n => replace(n)))
    else metricSlots(child)
  }
}
