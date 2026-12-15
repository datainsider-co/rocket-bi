package co.datainsider.semantic.scan

import co.datainsider.semantic.domain.{BinaryOp, ColumnRef, NumberLit}
import org.scalatest.FunSuite

class MeasureParserTest extends FunSuite {
  private val amount = ColumnRef("amount")

  test("parseArithmetic: subtraction of two columns") {
    assert(MeasureParser.parseArithmetic("amount - discount") ==
      Some(BinaryOp("-", ColumnRef("amount"), ColumnRef("discount"))))
  }

  test("parseArithmetic: parentheses and number literal") {
    assert(MeasureParser.parseArithmetic("(price * qty) / 100") ==
      Some(BinaryOp("/", BinaryOp("*", ColumnRef("price"), ColumnRef("qty")), NumberLit(100))))
  }

  test("parseArithmetic: usual precedence") {
    assert(MeasureParser.parseArithmetic("a + b * c") ==
      Some(BinaryOp("+", ColumnRef("a"), BinaryOp("*", ColumnRef("b"), ColumnRef("c")))))
  }

  test("parseArithmetic: left associative") {
    assert(MeasureParser.parseArithmetic("a - b - c") ==
      Some(BinaryOp("-", BinaryOp("-", ColumnRef("a"), ColumnRef("b")), ColumnRef("c"))))
  }

  test("parseArithmetic: decimals") {
    assert(MeasureParser.parseArithmetic("amount * 1.5") ==
      Some(BinaryOp("*", amount, NumberLit(BigDecimal("1.5")))))
  }

  test("parseArithmetic: quoted identifiers with table prefix") {
    assert(MeasureParser.parseArithmetic("`orders`.`amount`") == Some(amount))
    assert(MeasureParser.parseArithmetic("\"orders\".\"amount\"") == Some(amount))
    assert(MeasureParser.parseArithmetic("orders.amount") == Some(amount))
  }

  test("parseArithmetic: rejects unsupported input") {
    Seq("", "a +", "a b", "(a", "a)", "'x'", "f(a)", "a % b", "*", "a.b.c").foreach { s =>
      assert(MeasureParser.parseArithmetic(s).isEmpty, s)
    }
  }

  test("parseMeasure: simple aggregate, case-insensitive") {
    assert(MeasureParser.parseMeasure("sum(amount - discount)") ==
      Some(ParsedSimple(ParsedAggregate("SUM", BinaryOp("-", ColumnRef("amount"), ColumnRef("discount"))))))
    assert(MeasureParser.parseMeasure(" Avg ( amount ) ") == Some(ParsedSimple(ParsedAggregate("AVG", amount))))
    assert(MeasureParser.parseMeasure("MIN(amount)") == Some(ParsedSimple(ParsedAggregate("MIN", amount))))
    assert(MeasureParser.parseMeasure("max(amount)") == Some(ParsedSimple(ParsedAggregate("MAX", amount))))
    assert(MeasureParser.parseMeasure("count(order_id)") ==
      Some(ParsedSimple(ParsedAggregate("COUNT", ColumnRef("order_id")))))
  }

  test("parseMeasure: count distinct") {
    assert(MeasureParser.parseMeasure("COUNT(DISTINCT customer_id)") ==
      Some(ParsedSimple(ParsedAggregate("COUNT_DISTINCT", ColumnRef("customer_id")))))
  }

  test("parseMeasure: ratio of two aggregates") {
    val expected = Some(ParsedRatio(ParsedAggregate("SUM", ColumnRef("revenue")), ParsedAggregate("COUNT", ColumnRef("order_id"))))
    assert(MeasureParser.parseMeasure("sum(revenue) / count(order_id)") == expected)
    assert(MeasureParser.parseMeasure("(sum(revenue) / count(order_id))") == expected)
    assert(MeasureParser.parseMeasure("(sum(revenue)) / (count(order_id))") == expected)
  }

  test("parseMeasure: rejects unsupported input") {
    Seq(
      "sumIf(amount, status = 'ok')",
      "sum(amount) / sum(qty) / 2",
      "count(*)",
      "count()",
      "amount",
      "sum(case when x then 1 end)",
      "sum(amount) + 1",
      "sum(amount) *  sum(qty)",
      "sum(sum(amount))",
      "sum(amount) extra",
      ""
    ).foreach { s =>
      assert(MeasureParser.parseMeasure(s).isEmpty, s)
    }
  }

  test("deeply nested input returns None without throwing") {
    val deep = "(" * 5000 + "amount" + ")" * 5000
    assert(MeasureParser.parseArithmetic(deep).isEmpty)
    assert(MeasureParser.parseMeasure(s"sum($deep)").isEmpty)
  }

  test("nesting past the depth cap returns None, within it parses") {
    def nest(n: Int) = "(" * n + "amount" + ")" * n
    assert(MeasureParser.parseArithmetic(nest(150)).isEmpty)
    assert(MeasureParser.parseMeasure(s"sum(${nest(150)})").isEmpty)
    assert(MeasureParser.parseArithmetic(nest(50)).contains(amount))
  }

  test("long operator chains and over-long expressions return None") {
    assert(MeasureParser.parseArithmetic(Seq.fill(3000)("a").mkString("+")).isEmpty)
    assert(MeasureParser.parseArithmetic("a" * 10001).isEmpty)
    assert(MeasureParser.parseArithmetic(Seq.fill(20)("a").mkString("+")).isDefined)
  }

  test("parseArithmeticDetailed: returns the tree on success") {
    assert(MeasureParser.parseArithmeticDetailed("amount - discount") ==
      Right(BinaryOp("-", ColumnRef("amount"), ColumnRef("discount"))))
  }

  test("parseArithmeticDetailed: reports the end of input") {
    val Left(failure) = MeasureParser.parseArithmeticDetailed("amount -")
    assert(failure.position == 8)
  }

  test("parseArithmeticDetailed: reports an unexpected character") {
    val Left(failure) = MeasureParser.parseArithmeticDetailed("amount $ 2")
    assert(failure.position == 7)
    assert(failure.message.contains("$"))
  }

  test("parseArithmeticDetailed: reports a non-ASCII identifier at its start") {
    val Left(failure) = MeasureParser.parseArithmeticDetailed("số_tiền + 1")
    assert(failure.position == 0)
    assert(failure.message.contains("số_tiền"))
  }

  test("parseArithmeticDetailed: reports an unclosed parenthesis and trailing tokens") {
    assert(MeasureParser.parseArithmeticDetailed("(a + b").isLeft)
    val Left(trailing) = MeasureParser.parseArithmeticDetailed("a b")
    assert(trailing.position == 2)
  }

  test("parseArithmeticDetailed: agrees with parseArithmetic") {
    Seq("", "a +", "a b", "(a", "a)", "'x'", "f(a)", "a % b", "*", "a.b.c", "a + b").foreach { s =>
      assert(MeasureParser.parseArithmeticDetailed(s).toOption == MeasureParser.parseArithmetic(s), s)
    }
  }
}
