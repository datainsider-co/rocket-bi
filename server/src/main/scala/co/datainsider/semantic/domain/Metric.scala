package co.datainsider.semantic.domain

import co.datainsider.bi.domain.query.Condition
import com.fasterxml.jackson.annotation.JsonSubTypes.Type
import com.fasterxml.jackson.annotation.{JsonSubTypes, JsonTypeInfo, JsonUnwrapped}

/** Expression tree of a measure: columns, constants and + - * / over a single base table. */
@JsonTypeInfo(use = JsonTypeInfo.Id.NAME, include = JsonTypeInfo.As.PROPERTY, property = "class_name")
@JsonSubTypes(
  Array(
    new Type(value = classOf[ColumnRef], name = "column"),
    new Type(value = classOf[NumberLit], name = "number"),
    new Type(value = classOf[BinaryOp], name = "binary")
  )
)
sealed trait MeasureExpr

case class ColumnRef(column: String) extends MeasureExpr

case class NumberLit(value: BigDecimal) extends MeasureExpr

/** @param op one of + - * / */
case class BinaryOp(op: String, left: MeasureExpr, right: MeasureExpr) extends MeasureExpr

@JsonTypeInfo(use = JsonTypeInfo.Id.NAME, include = JsonTypeInfo.As.PROPERTY, property = "class_name")
@JsonSubTypes(
  Array(
    new Type(value = classOf[SimpleDefinition], name = "simple"),
    new Type(value = classOf[RatioDefinition], name = "ratio")
  )
)
sealed trait MetricDefinition

case class SimpleDefinition(
    dbName: String,
    tblName: String,
    measure: MeasureExpr,
    aggregation: String,
    filters: Seq[Condition],
    timeField: Option[String]
) extends MetricDefinition

case class RatioDefinition(numeratorId: Long, denominatorId: Long) extends MetricDefinition

case class MetricTarget(grain: String, value: Double, validFrom: Option[String], validTo: Option[String])

case class MetricVersion(
    id: Long,
    metricId: Long,
    definition: MetricDefinition,
    createdBy: String,
    createdAt: Long
)

/**
  * Where a metric is used and which measure it came from.
  * @param widgetIds    at most 50 ids
  * @param dashboardIds at most 50 ids
  * @param measure      `db.tbl.column` of the source measure
  */
case class MetricEvidence(widgetCount: Int, widgetIds: Seq[Long], dashboardIds: Seq[Long], measure: Option[String])

object MetricEvidence {
  val MaxIds = 50

  /** Keeps at most MaxIds widget and dashboard ids, in insertion order. widgetCount is left as is. */
  def truncated(e: MetricEvidence): MetricEvidence =
    e.copy(widgetIds = e.widgetIds.take(MaxIds), dashboardIds = e.dashboardIds.take(MaxIds))
}

object MetricSources {
  val Manual = "manual"
  val ScanWidget = "scan_widget"
  val ScanMeasure = "scan_measure"
}

/**
  * @param draftDefinition current definition of a metric that has never been certified
  * @param scanKey         `ScanKey` of the definition a scan created the metric from; None for metrics made by hand.
  *                        Set only on create and never changed by edits, so the scan keeps recognizing the metric.
  */
case class Metric(
    id: Long,
    orgId: Long,
    name: String,
    displayName: String,
    description: String,
    synonyms: Seq[String],
    format: Option[String],
    direction: String,
    status: String,
    publishedVersionId: Option[Long],
    pendingVersionId: Option[Long],
    draftDefinition: Option[MetricDefinition],
    targets: Seq[MetricTarget],
    source: String,
    userModified: Boolean,
    certifiedBy: Option[String],
    certifiedAt: Option[Long],
    updatedBy: String,
    updatedAt: Long,
    evidence: Option[MetricEvidence] = None,
    brokenReason: Option[String] = None,
    scanKey: Option[String] = None
)

object Aggregations {
  val All = Set("SUM", "COUNT", "COUNT_DISTINCT", "AVG", "MIN", "MAX")
}

object MetricStatuses {
  val Draft = "draft"
  val Certified = "certified"
  val Broken = "broken"
  val All = Set(Draft, Certified, Broken)
}

object Directions {
  val All = Set("up_is_good", "down_is_good", "neutral")
}

object Grains {
  val All = Set("day", "week", "month", "quarter", "year")
}

object Cardinalities {
  val All = Set("many_to_one", "one_to_many", "one_to_one", "many_to_many")
}

object MetricSorts {
  val Name = "name"
  val WidgetCount = "widget_count"
  val All = Set(Name, WidgetCount)
}

/**
  * A metric of the list, with its definitions. `definition` is the one in effect (published, else the draft);
  * `pendingDefinition` is the edit waiting for approval.
  */
case class MetricListItem(
    @JsonUnwrapped metric: Metric,
    definition: Option[MetricDefinition],
    pendingDefinition: Option[MetricDefinition]
)
