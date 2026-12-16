package co.datainsider.semantic.scan

import co.datainsider.semantic.domain.{BinaryOp, ColumnRef, MeasureExpr, NumberLit}

import scala.util.Try

case class ParsedAggregate(aggregation: String, measure: MeasureExpr)

/** Why a formula was rejected. `position` is the 0-based index in the input where it went wrong. */
case class ParseFailure(message: String, position: Int)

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

  def parseArithmetic(sql: String): Option[MeasureExpr] = parseArithmeticDetailed(sql).toOption

  def parseArithmeticDetailed(sql: String): Either[ParseFailure, MeasureExpr] =
    tokenizeBounded(sql).flatMap { case (tokens, starts) =>
      val parser = new Parser(tokens)
      parser.arithmetic() match {
        case Some(e) if parser.atEnd && shallow(e) => Right(e)
        case Some(e) if parser.atEnd               => Left(ParseFailure("expression is nested too deeply", 0))
        case _                                     => Left(failureAt(tokens, starts, parser.position, sql.length))
      }
    }

  /** Where `column` first appears as a column (not as a table prefix) in a formula parseArithmeticDetailed accepts. */
  def positionOf(sql: String, column: String): Option[Int] =
    tokenizeBounded(sql).toOption.flatMap { case (tokens, starts) =>
      val index = tokens.indices.find { i =>
        tokens(i) match {
          case Ident(name, _) => name == column && !tokens.lift(i + 1).contains(Sym('.'))
          case _              => false
        }
      }
      index.map(starts(_))
    }

  def parseMeasure(sql: String): Option[ParsedMeasure] =
    tokenizeBounded(sql).toOption.flatMap { case (tokens, _) =>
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

  /** The failure at the token the parser stopped on; the end of input when it ran out of tokens. */
  private def failureAt(tokens: Seq[Token], starts: Seq[Int], index: Int, length: Int): ParseFailure =
    tokens.lift(index) match {
      case None => ParseFailure("unexpected end of expression", length)
      case Some(token) =>
        val text = token match {
          case Ident(name, _) => name
          case Num(value)     => value.toString
          case Sym(char)      => char.toString
        }
        ParseFailure(s"unexpected '$text'", starts(index))
    }

  /** Tokens, with the index in the input where each one starts. */
  private def tokenizeBounded(sql: String): Either[ParseFailure, (Seq[Token], Seq[Int])] =
    if (sql == null) Left(ParseFailure("expression is required", 0))
    else if (sql.length > MaxLength) Left(ParseFailure(s"expression is longer than $MaxLength characters", MaxLength))
    else tokenize(sql)

  private def tokenize(sql: String): Either[ParseFailure, (Seq[Token], Seq[Int])] = {
    val tokens = Seq.newBuilder[Token]
    val starts = Seq.newBuilder[Int]
    var i = 0
    val n = sql.length
    while (i < n) {
      val c = sql.charAt(i)
      val start = i
      if (c.isWhitespace) {
        i += 1
      } else if (c.isLetter || c == '_') {
        while (i < n && (sql.charAt(i).isLetterOrDigit || sql.charAt(i) == '_')) i += 1
        val name = sql.substring(start, i)
        if (!isPlainIdentifier(name)) {
          return Left(ParseFailure(s"column name '$name' must use only ASCII letters, digits and _", start))
        }
        tokens += Ident(name, quoted = false)
        starts += start
      } else if (c == '`' || c == '"') {
        val end = sql.indexOf(c, i + 1)
        if (end < 0) return Left(ParseFailure(s"missing closing $c", start))
        val name = sql.substring(i + 1, end)
        if (!isPlainIdentifier(name)) {
          return Left(ParseFailure(s"column name '$name' must use only ASCII letters, digits and _", start))
        }
        tokens += Ident(name, quoted = true)
        starts += start
        i = end + 1
      } else if (c.isDigit) {
        while (i < n && sql.charAt(i).isDigit) i += 1
        if (i + 1 < n && sql.charAt(i) == '.' && sql.charAt(i + 1).isDigit) {
          i += 1
          while (i < n && sql.charAt(i).isDigit) i += 1
        }
        tokens += Num(BigDecimal(sql.substring(start, i)))
        starts += start
      } else if ("+-*/(),.".indexOf(c) >= 0) {
        tokens += Sym(c)
        starts += start
        i += 1
      } else {
        return Left(ParseFailure(s"unexpected character '$c'", start))
      }
    }
    Right((tokens.result(), starts.result()))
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

    /** Index of the token the parser stopped on; it never backtracks, so after a failure this is where it failed. */
    def position: Int = pos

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
