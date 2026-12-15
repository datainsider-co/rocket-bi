package co.datainsider.semantic.compiler

import co.datainsider.bi.domain.query._
import co.datainsider.schema.domain.column.ColType
import co.datainsider.semantic.domain._

import java.time.format.ResolverStyle
import java.time.{LocalDate, LocalDateTime}
import scala.util.Try

/** @param from inclusive
  * @param to exclusive
  */
case class TimeRange(from: String, to: String)

object TimeRange {
  private val Formats = Seq("yyyy-MM-dd HH:mm:ss", "yyyy-MM-dd").map(p =>
    java.time.format.DateTimeFormatter.ofPattern(p.replace("yyyy", "uuuu")).withResolverStyle(ResolverStyle.STRICT)
  )

  /** Both ends must be yyyy-MM-dd or yyyy-MM-dd HH:mm:ss, and from must be before to. */
  def validate(r: TimeRange): Either[String, Unit] =
    for {
      from <- parse("from", r.from)
      to <- parse("to", r.to)
      _ <- Either.cond(from.isBefore(to), (), s"time range from '${r.from}' must be before to '${r.to}'")
    } yield ()

  private def parse(name: String, value: String): Either[String, LocalDateTime] = {
    val parsed = Option(value).flatMap { v =>
      Try(LocalDateTime.parse(v, Formats.head)).orElse(Try(LocalDate.parse(v, Formats(1)).atStartOfDay())).toOption
    }
    parsed.toRight(s"time range $name '$value' must be yyyy-MM-dd or yyyy-MM-dd HH:mm:ss")
  }
}

/** Renders metric definitions to a single aggregate SQL expression using syntax common to all supported engines. */
object MetricSqlRenderer {
  private val IdentPattern = "^[A-Za-z_][A-Za-z0-9_]*$".r
  private val NumericTypes = Set(
    ColType.Int8, ColType.Int16, ColType.Int32, ColType.Int64,
    ColType.UInt8, ColType.UInt16, ColType.UInt32, ColType.UInt64,
    ColType.Float, ColType.Double
  )

  def renderSimple(d: SimpleDefinition, colTypes: Map[String, String], range: Option[TimeRange]): String = {
    val measure = renderMeasure(d.measure)
    val conditions = d.filters.map(renderCondition(_, colTypes)) ++ range.map(renderRange(d, _))
    if (conditions.isEmpty) aggregate(d.aggregation, measure)
    else aggregate(d.aggregation, s"CASE WHEN (${conditions.mkString(" AND ")}) THEN $measure END")
  }

  def renderRatio(
      num: SimpleDefinition,
      den: SimpleDefinition,
      colTypes: Map[String, String],
      range: Option[TimeRange]
  ): String =
    s"(${renderSimple(num, colTypes, range)}) / NULLIF((${renderSimple(den, colTypes, range)}), 0)"

  def referencedColumns(d: SimpleDefinition): Set[String] =
    measureColumns(d.measure) ++ d.filters.flatMap(conditionColumns) ++ d.timeField

  private def aggregate(aggregation: String, arg: String): String = aggregation match {
    case "COUNT_DISTINCT"                         => s"COUNT(DISTINCT $arg)"
    case "SUM" | "COUNT" | "AVG" | "MIN" | "MAX" => s"$aggregation($arg)"
    case other                                    => throw new IllegalArgumentException(s"unsupported aggregation '$other'")
  }

  private def renderRange(d: SimpleDefinition, r: TimeRange): String = {
    val col = ident(d.timeField.getOrElse(throw new IllegalArgumentException("metric has no time field")))
    s"$col >= ${quote(r.from)} AND $col < ${quote(r.to)}"
  }

  private def renderMeasure(e: MeasureExpr): String = e match {
    case ColumnRef(c)        => ident(c)
    case NumberLit(v)        => v.bigDecimal.toPlainString
    case BinaryOp(op, l, r) =>
      require(Set("+", "-", "*", "/").contains(op), s"unsupported operator '$op'")
      s"(${renderMeasure(l)} $op ${renderMeasure(r)})"
  }

  private def renderCondition(c: Condition, colTypes: Map[String, String]): String = {
    def col(f: Field): String = f match {
      case t: TableField => ident(t.fieldName)
      case _             => throw new IllegalArgumentException("filter must be on a table field")
    }
    def lit(f: Field, v: String): String = {
      val name = col(f)
      if (colTypes.get(name).exists(NumericTypes.contains)) number(name, v) else quote(v)
    }
    def values(f: Field, vs: Set[String]): String = {
      require(vs.nonEmpty, s"${col(f)}: value list must not be empty")
      vs.toSeq.sorted.map(lit(f, _)).mkString("(", ", ", ")")
    }
    def compare(f: Field, op: String, v: String) = s"${col(f)} $op ${lit(f, v)}"

    c match {
      case And(cs)                     => cs.map(renderCondition(_, colTypes)).mkString("(", " AND ", ")")
      case Or(cs)                      => cs.map(renderCondition(_, colTypes)).mkString("(", " OR ", ")")
      case Equal(f, v, None)           => compare(f, "=", v)
      case NotEqual(f, v, None)        => compare(f, "<>", v)
      case GreaterThan(f, v, None)     => compare(f, ">", v)
      case GreaterThanOrEqual(f, v, None) => compare(f, ">=", v)
      case LessThan(f, v, None)        => compare(f, "<", v)
      case LessThanOrEqual(f, v, None) => compare(f, "<=", v)
      case In(f, vs, false, None)      => s"${col(f)} IN ${values(f, vs)}"
      case NotIn(f, vs, false, None)   => s"${col(f)} NOT IN ${values(f, vs)}"
      case Null(f, None)               => s"${col(f)} IS NULL"
      case NotNull(f, None)            => s"${col(f)} IS NOT NULL"
      case Between(f, min, max, None)  => s"${col(f)} BETWEEN ${lit(f, min)} AND ${lit(f, max)}"
      case other =>
        throw new IllegalArgumentException(s"unsupported filter condition ${other.getClass.getSimpleName}")
    }
  }

  private def measureColumns(e: MeasureExpr): Set[String] = e match {
    case ColumnRef(c)       => Set(c)
    case _: NumberLit       => Set.empty
    case BinaryOp(_, l, r) => measureColumns(l) ++ measureColumns(r)
  }

  private def conditionColumns(c: Condition): Set[String] = c match {
    case And(cs)                    => cs.flatMap(conditionColumns).toSet
    case Or(cs)                     => cs.flatMap(conditionColumns).toSet
    case r: FieldRelatedCondition   => r.field match {
        case t: TableField => Set(t.fieldName)
        case _             => Set.empty
      }
    case _ => Set.empty
  }

  private def ident(name: String): String = {
    if (!IdentPattern.pattern.matcher(name).matches()) throw new IllegalArgumentException(s"invalid column name '$name'")
    name
  }

  /** Backslashes are escapes in ClickHouse and MySQL, so they are doubled too; otherwise \' would close the literal. */
  private def quote(v: String): String = "'" + v.replace("\\", "\\\\").replace("'", "''") + "'"

  private def number(col: String, v: String): String =
    try BigDecimal(v.trim).bigDecimal.toPlainString
    catch {
      case _: NumberFormatException => throw new IllegalArgumentException(s"$col is numeric but value '$v' is not a number")
    }
}
