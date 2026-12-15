package co.datainsider.semantic.scan

import co.datainsider.schema.domain.TableSchema
import java.text.Normalizer
import java.util.Locale

import co.datainsider.semantic.domain._

/** A ratio measure such as `sum(a) / count(b)`: two component candidates and the ratio's own name. */
case class RatioCandidate(
    suggestedName: String,
    displayName: String,
    numerator: ScanCandidate,
    denominator: ScanCandidate,
    evidence: MetricEvidence
)

case class MeasureHarvest(simples: Seq[ScanCandidate], ratios: Seq[RatioCandidate])

/**
  * Turns the measures of tables (`TableSchema.expressionColumns`) into draft metric candidates.
  * The SQL of a measure is `defaultExpression.expr`. Pure; a measure that cannot be parsed is skipped.
  */
object MeasureMetricHarvester {
  private val MaxNameLength = 63

  def harvest(tables: Seq[TableSchema]): MeasureHarvest = {
    val simples = Seq.newBuilder[ScanCandidate]
    val ratios = Seq.newBuilder[RatioCandidate]

    for {
      table <- tables
      column <- table.expressionColumns
      sql <- Option(column.defaultExpression).flatten.map(_.expr)
      parsed <- MeasureParser.parseMeasure(sql)
    } {
      val evidence = MetricEvidence(0, Seq.empty, Seq.empty, Some(s"${table.dbName}.${table.name}.${column.name}"))
      parsed match {
        case ParsedSimple(aggregate) =>
          val def_ = definition(table, aggregate)
          if (valid(def_)) {
            val name = normalizeName(column.name).getOrElse(MetricNames.suggest(def_))
            simples += candidate(def_, name, column.displayName, evidence)
          }
        case ParsedRatio(num, den) =>
          val numerator = component(table, num, evidence)
          val denominator = component(table, den, evidence)
          if (valid(numerator.definition) && valid(denominator.definition)) {
            simples += numerator += denominator
            val name = normalizeName(column.name)
              .getOrElse(s"${numerator.suggestedName}_per_${denominator.suggestedName}".take(MaxNameLength))
            ratios += RatioCandidate(name, column.displayName, numerator, denominator, evidence)
          }
      }
    }
    MeasureHarvest(simples.result(), ratios.result())
  }

  /** A measure the metric rules (column names included) cannot express is skipped. */
  private def valid(d: SimpleDefinition): Boolean = MetricValidator.validate(d, _ => None).isRight

  private def component(table: TableSchema, aggregate: ParsedAggregate, evidence: MetricEvidence): ScanCandidate = {
    val d = definition(table, aggregate)
    val name = MetricNames.suggest(d)
    candidate(d, name, name, evidence)
  }

  private def candidate(d: SimpleDefinition, name: String, displayName: String, evidence: MetricEvidence): ScanCandidate =
    ScanCandidate(d, name, displayName, MetricSources.ScanMeasure, evidence)

  private def definition(table: TableSchema, aggregate: ParsedAggregate): SimpleDefinition =
    SimpleDefinition(table.dbName, table.name, aggregate.measure, aggregate.aggregation, Seq.empty, onlyDateColumn(table))

  /** The table's only date/time column, if there is exactly one and its name can be written into SQL. */
  private def onlyDateColumn(table: TableSchema): Option[String] =
    table.columns.filter(WidgetMetricHarvester.isTimeFieldCandidate) match {
      case Seq(only) => Some(only.name)
      case _         => None
    }

  /** Lower-case `[a-z0-9_]`, no repeated or edge underscores, starts with a letter, at most 63 chars. */
  private[scan] def normalizeName(raw: String): Option[String] = {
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
      Some(named.take(MaxNameLength))
    }
  }
}
