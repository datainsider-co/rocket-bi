package co.datainsider.semantic.scan

import co.datainsider.semantic.domain.{BinaryOp, ColumnRef, MeasureExpr, NumberLit}

import scala.util.Try

case class ParsedAggregate(aggregation: String, measure: MeasureExpr)

sealed trait ParsedMeasure
case class ParsedSimple(agg: ParsedAggregate) extends ParsedMeasure
case class ParsedRatio(numerator: ParsedAggregate, denominator: ParsedAggregate) extends ParsedMeasure

/** Parses a SQL measure expression into a metric definition. Anything outside the supported grammar yields None. */
object MeasureParser {

  private sealed trait Token
  private case class Ident(name: String, quoted: Boolean) extends Token
  private case class Num(value: BigDecimal) extends Token
  private case class Sym(char: Char) extends Token

  private val AggregateFunctions = Map(
    "SUM" -> "SUM",
    "AVG" -> "AVG",
    "MIN" -> "MIN",
    "MAX" -> "MAX",
    "COUNT" -> "COUNT"
  )

  /** Longer expressions are not parsed. */
  val MaxLength = 10000

  /** Deepest nesting of parentheses and aggregates the parser follows; deeper input yields None. */
  val MaxDepth = 100

  def parseArithmetic(sql: String): Option[MeasureExpr] =
    tokenizeBounded(sql).flatMap { tokens =>
      val parser = new Parser(tokens)
      parser.arithmetic().filter(e => parser.atEnd && shallow(e))
    }

  def parseMeasure(sql: String): Option[ParsedMeasure] =
    tokenizeBounded(sql).flatMap { tokens =>
      val parser = new Parser(tokens)
      parser.measure().filter(m => parser.atEnd && shallow(m))
    }

  /** Long operator chains build deep trees without nesting; later code recurses over them, so cap their depth too. */
  private def shallow(e: MeasureExpr): Boolean = treeDepth(e) <= MaxDepth

  private def shallow(m: ParsedMeasure): Boolean =
    m match {
      case ParsedSimple(agg)     => shallow(agg.measure)
      case ParsedRatio(num, den) => shallow(num.measure) && shallow(den.measure)
    }

  private def treeDepth(e: MeasureExpr): Int =
    e match {
      case BinaryOp(_, l, r) => 1 + math.max(treeDepth(l), treeDepth(r))
      case _                 => 1
    }

  private def tokenizeBounded(sql: String): Option[Seq[Token]] =
    if (sql == null || sql.length > MaxLength) None else tokenize(sql)

  private def tokenize(sql: String): Option[Seq[Token]] = {
    val tokens = Seq.newBuilder[Token]
    var i = 0
    val n = sql.length
    while (i < n) {
      val c = sql.charAt(i)
      if (c.isWhitespace) {
        i += 1
      } else if (c.isLetter && c < 128 || c == '_') {
        val start = i
        while (i < n && isIdentPart(sql.charAt(i))) i += 1
        tokens += Ident(sql.substring(start, i), quoted = false)
      } else if (c == '`' || c == '"') {
        val end = sql.indexOf(c, i + 1)
        if (end < 0) return None
        val name = sql.substring(i + 1, end)
        if (!isPlainIdentifier(name)) return None
        tokens += Ident(name, quoted = true)
        i = end + 1
      } else if (c.isDigit) {
        val start = i
        while (i < n && sql.charAt(i).isDigit) i += 1
        if (i + 1 < n && sql.charAt(i) == '.' && sql.charAt(i + 1).isDigit) {
          i += 1
          while (i < n && sql.charAt(i).isDigit) i += 1
        }
        tokens += Num(BigDecimal(sql.substring(start, i)))
      } else if ("+-*/(),.".indexOf(c) >= 0) {
        tokens += Sym(c)
        i += 1
      } else {
        return None
      }
    }
    Some(tokens.result())
  }

  private def isIdentPart(c: Char): Boolean = (c.isLetterOrDigit && c < 128) || c == '_'

  private def isPlainIdentifier(name: String): Boolean =
    name.nonEmpty && (name.charAt(0).isLetter && name.charAt(0) < 128 || name.charAt(0) == '_') && name.forall(isIdentPart)

  private class Parser(tokens: Seq[Token]) {
    private var pos = 0
    private var depth = 0

    /** Runs one nesting level; past MaxDepth gives None instead of recursing further. */
    private def nested[T](body: => Option[T]): Option[T] =
      if (depth >= MaxDepth) None
      else {
        depth += 1
        try body
        finally depth -= 1
      }

    def atEnd: Boolean = pos >= tokens.length

    private def peek: Option[Token] = tokens.lift(pos)
    private def peekAt(offset: Int): Option[Token] = tokens.lift(pos + offset)

    private def accept(char: Char): Boolean =
      if (peek.contains(Sym(char))) { pos += 1; true } else false

    def arithmetic(): Option[MeasureExpr] = nested(additive())

    private def additive(): Option[MeasureExpr] = binaryChain(multiplicative _, Seq('+', '-'))

    private def multiplicative(): Option[MeasureExpr] = binaryChain(primary _, Seq('*', '/'))

    private def binaryChain(next: () => Option[MeasureExpr], ops: Seq[Char]): Option[MeasureExpr] =
      next().flatMap { first =>
        var left: Option[MeasureExpr] = Some(first)
        var continue = true
        while (continue && left.isDefined) {
          peek match {
            case Some(Sym(op)) if ops.contains(op) =>
              pos += 1
              left = next().flatMap(right => left.map(l => BinaryOp(op.toString, l, right)))
            case _ => continue = false
          }
        }
        left
      }

    private def primary(): Option[MeasureExpr] =
      peek match {
        case Some(Num(value)) =>
          pos += 1
          Some(NumberLit(value))
        case Some(Sym('(')) =>
          pos += 1
          arithmetic().filter(_ => accept(')'))
        case Some(Ident(_, _)) => column()
        case _ => None
      }

    /** column := ident ('.' ident)? ; the table prefix is dropped. A function call is rejected. */
    private def column(): Option[MeasureExpr] =
      peek match {
        case Some(Ident(first, _)) =>
          pos += 1
          peek match {
            case Some(Sym('(')) => None
            case Some(Sym('.')) =>
              pos += 1
              peek match {
                case Some(Ident(name, _)) if !peekAt(1).contains(Sym('(')) && !peekAt(1).contains(Sym('.')) =>
                  pos += 1
                  Some(ColumnRef(name))
                case _ => None
              }
            case _ => Some(ColumnRef(first))
          }
        case _ => None
      }

    /** aggregate := (SUM|AVG|MIN|MAX|COUNT) '(' [DISTINCT] arithmetic ')' */
    private def aggregate(): Option[ParsedAggregate] =
      peek match {
        case Some(Ident(name, false)) if peekAt(1).contains(Sym('(')) =>
          AggregateFunctions.get(name.toUpperCase).flatMap { function =>
            pos += 2
            val distinct = function == "COUNT" && (peek match {
              case Some(Ident(word, false)) if word.equalsIgnoreCase("distinct") =>
                peekAt(1) match {
                  case Some(Ident(_, _)) | Some(Num(_)) | Some(Sym('(')) => pos += 1; true
                  case _ => false
                }
              case _ => false
            })
            arithmetic().filter(_ => accept(')')).map { measure =>
              ParsedAggregate(if (distinct) "COUNT_DISTINCT" else function, measure)
            }
          }
        case _ => None
      }

    /** operand := aggregate | '(' measure ')' */
    private def operand(): Option[ParsedMeasure] =
      if (peek.contains(Sym('('))) {
        pos += 1
        measure().filter(_ => accept(')'))
      } else aggregate().map(ParsedSimple)

    /** measure := operand ('/' operand)? ; a ratio needs two simple aggregates, so ratios never nest. */
    def measure(): Option[ParsedMeasure] = nested(measureChain())

    private def measureChain(): Option[ParsedMeasure] =
      operand().flatMap { first =>
        if (accept('/')) {
          (first, operand()) match {
            case (ParsedSimple(numerator), Some(ParsedSimple(denominator))) =>
              Some(ParsedRatio(numerator, denominator))
            case _ => None
          }
        } else Some(first)
      }
  }
}
