package co.datainsider.semantic.service

import scala.util.Try

/** Merges per-base-table query results into one table keyed by the dimension values (pure). */
object SemanticResultMerger {

  /** One result row of a group: its dimension values and the non-null metric values by metric id. */
  case class GroupRow(dimensions: Seq[String], values: Map[Long, Double])

  sealed trait OutputColumn
  case class ValueOf(metricId: Long) extends OutputColumn

  /** numerator / denominator; a missing numerator, or a missing or zero denominator, gives null */
  case class RatioOf(numeratorId: Long, denominatorId: Long) extends OutputColumn

  /**
    * Outer joins the groups on the dimension tuple and sorts rows by it.
    * @param sortKeys per dimension, maps a non-null value to the value it sorts by (default: itself)
    * @return rows of dimension values followed by one value per column, null where a value is missing
    */
  def merge(
      groups: Seq[Seq[GroupRow]],
      columns: Seq[OutputColumn],
      sortKeys: Seq[String => String] = Seq.empty
  ): Seq[Seq[Any]] = {
    def key(dimensions: Seq[String]): Seq[String] = dimensions.zipWithIndex.map {
      case (null, _) => null
      case (v, i)    => sortKeys.lift(i).fold(v)(_(v))
    }
    val byDimensions = groups.flatten.groupBy(_.dimensions).mapValues(_.map(_.values).reduce(_ ++ _))
    byDimensions.toSeq
      .sortWith((a, b) => compareTuples(key(a._1), key(b._1)) < 0)
      .map {
        case (dimensions, values) => dimensions ++ columns.map(cell(values, _))
      }
  }

  private def cell(values: Map[Long, Double], column: OutputColumn): Any = column match {
    case ValueOf(id) => values.get(id).map(v => v: Any).orNull
    case RatioOf(numeratorId, denominatorId) =>
      (values.get(numeratorId), values.get(denominatorId)) match {
        case (Some(num), Some(den)) if den != 0 => num / den
        case _                                  => null
      }
  }

  private def compareTuples(a: Seq[String], b: Seq[String]): Int =
    a.zip(b).iterator.map { case (x, y) => compareValues(x, y) }.find(_ != 0).getOrElse(a.size - b.size)

  private def compareValues(a: String, b: String): Int = (a, b) match {
    case (null, null) => 0
    case (null, _)    => -1
    case (_, null)    => 1
    case _ =>
      (Try(BigDecimal(a)).toOption, Try(BigDecimal(b)).toOption) match {
        case (Some(x), Some(y)) => x.compare(y)
        case (Some(_), None)    => -1
        case (None, Some(_))    => 1
        case _                  => a.compareTo(b)
      }
  }
}
