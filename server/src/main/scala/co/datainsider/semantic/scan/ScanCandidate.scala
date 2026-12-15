package co.datainsider.semantic.scan

import co.datainsider.bi.domain.query.{And, Condition}
import co.datainsider.bi.util.Serializer
import co.datainsider.semantic.domain._
import com.fasterxml.jackson.databind.JsonNode
import com.fasterxml.jackson.databind.node.{JsonNodeFactory, ObjectNode}

import java.nio.charset.StandardCharsets
import java.text.Normalizer
import java.util.Locale
import java.security.MessageDigest
import scala.collection.JavaConverters._

/** A draft metric proposed by a scan, with the evidence it was found from. */
case class ScanCandidate(
    definition: SimpleDefinition,
    suggestedName: String,
    displayName: String,
    source: String,
    evidence: MetricEvidence
)

/**
  * Canonical form of a definition: two definitions with the same meaning get the same key.
  * Filters are flattened out of nested `And`s, normalized and sorted; db, table and column names are lower-cased.
  * `timeField` is left out: it only says which column time ranges apply to, not what is measured.
  */
object CandidateKey {
  private val factory = JsonNodeFactory.instance
  private val FieldClassNames = Set("table_field", "expression_field", "calculated_field")
  private val LowerCasedFieldKeys = Seq("db_name", "tbl_name", "field_name", "field_type")

  def of(d: MetricDefinition): String = {
    val node = factory.objectNode()
    d match {
      case s: SimpleDefinition =>
        node.put("class_name", "simple")
        node.put("db_name", s.dbName.toLowerCase)
        node.put("tbl_name", s.tblName.toLowerCase)
        node.put("aggregation", s.aggregation.toUpperCase)
        node.set(
          "measure",
          Serializer.mapper.underlying.valueToTree[JsonNode](normalizeMeasure(s.measure): MeasureExpr)
        )
        val filters = factory.arrayNode()
        s.filters.flatMap(flatten).map(normalizeCondition).distinct.sorted.foreach(filters.add)
        node.set("filters", filters)
      case r: RatioDefinition =>
        node.put("class_name", "ratio")
        node.put("numerator_id", r.numeratorId)
        node.put("denominator_id", r.denominatorId)
    }
    node.toString
  }

  private[scan] def flatten(c: Condition): Seq[Condition] =
    c match {
      case And(conditions) => conditions.toSeq.flatMap(flatten)
      case other           => Seq(other)
    }

  private def normalizeMeasure(e: MeasureExpr): MeasureExpr =
    e match {
      case ColumnRef(column)     => ColumnRef(column.toLowerCase)
      case NumberLit(value)      => NumberLit(BigDecimal(value.bigDecimal.stripTrailingZeros()))
      case BinaryOp(op, l, r)    => BinaryOp(op, normalizeMeasure(l), normalizeMeasure(r))
    }

  private def normalizeCondition(c: Condition): String = {
    val tree = Serializer.mapper.underlying.valueToTree[JsonNode](c)
    normalizeFields(tree)
    tree.toString
  }

  /** Lower-cases names of every field in the tree and drops table aliases. */
  private def normalizeFields(node: JsonNode): Unit = {
    node match {
      case obj: ObjectNode =>
        if (FieldClassNames.contains(obj.path("class_name").asText())) {
          LowerCasedFieldKeys.foreach { key =>
            val value = obj.get(key)
            if (value != null && value.isTextual) obj.put(key, value.asText().toLowerCase)
          }
          obj.remove("tbl_alias_name")
        }
        obj.elements().asScala.foreach(normalizeFields)
      case other if other.isArray => other.elements().asScala.foreach(normalizeFields)
      case _                      => ()
    }
  }
}

/**
  * Stable, fixed-length form of a `CandidateKey`: the SHA-256 hex of it. Stored in `metric.scan_key` and
  * `metric_scan_dismissed.scan_key`, where a full key (filters included) could exceed an index's length limit.
  */
object ScanKey {
  def of(d: MetricDefinition): String = ofCandidateKey(CandidateKey.of(d))

  def ofCandidateKey(candidateKey: String): String = {
    val digest = MessageDigest.getInstance("SHA-256").digest(candidateKey.getBytes(StandardCharsets.UTF_8))
    digest.map(b => f"${b & 0xff}%02x").mkString
  }
}

object MetricNames {
  private val MaxLength = 63

  /** `<aggregation>_<table>_<measure columns>`, normalized like any other metric name (see `normalize`). */
  def suggest(d: SimpleDefinition): String = {
    val parts = Seq(d.aggregation, d.tblName) ++ columns(d.measure).map(_.toLowerCase(Locale.ROOT)).distinct
    normalize(parts.mkString("_")).getOrElse("m")
  }

  /**
    * Makes a metric name matching `^[a-z][a-z0-9_]{0,62}$`: Vietnamese diacritics are stripped (NFD, combining marks
    * dropped, đ/Đ to d), then lower-case `[a-z0-9_]` with no repeated or edge underscores, starting with a letter
    * (else prefixed `m_`), at most 63 characters. None when nothing is left.
    */
  def normalize(raw: String): Option[String] = {
    val ascii = Normalizer
      .normalize(raw, Normalizer.Form.NFD)
      .replaceAll("\\p{M}", "")
      .replace('đ', 'd')
      .replace('Đ', 'D')
      .toLowerCase(Locale.ROOT)
    val cleaned = ascii.replaceAll("[^a-z0-9_]", "_").replaceAll("_+", "_").stripPrefix("_").stripSuffix("_")
    if (cleaned.isEmpty) None
    else {
      val named = if (cleaned.head >= 'a' && cleaned.head <= 'z') cleaned else s"m_$cleaned"
      Some(named.take(MaxLength))
    }
  }

  private def columns(e: MeasureExpr): Seq[String] =
    e match {
      case ColumnRef(column)  => Seq(column)
      case NumberLit(_)       => Seq.empty
      case BinaryOp(_, l, r)  => columns(l) ++ columns(r)
    }
}
