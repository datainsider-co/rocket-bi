package co.datainsider.semantic.service

import co.datainsider.semantic.service.SemanticResultMerger.{GroupRow, RatioOf, ValueOf}
import org.scalatest.FunSuite

class SemanticResultMergerTest extends FunSuite {

  test("outer joins groups on the dimension tuple and fills missing cells with null") {
    val orders = Seq(GroupRow(Seq("north"), Map(1L -> 150.0)), GroupRow(Seq("west"), Map(1L -> 20.0)))
    val visits = Seq(GroupRow(Seq("north"), Map(2L -> 4.0)), GroupRow(Seq("east"), Map(2L -> 1.0)))

    val rows = SemanticResultMerger.merge(Seq(orders, visits), Seq(ValueOf(1L), ValueOf(2L)))

    assert(rows == Seq(Seq("east", null, 1.0), Seq("north", 150.0, 4.0), Seq("west", 20.0, null)))
  }

  test("ratio columns divide after the merge; a zero or missing denominator gives null") {
    def groupRows(id: Long, values: (String, Double)*) = values.map { case (d, v) => GroupRow(Seq(d), Map(id -> v)) }
    val num = groupRows(1L, "a" -> 2.0, "b" -> 3.0, "c" -> 1.0)
    val den = groupRows(2L, "a" -> 4.0, "b" -> 0.0, "d" -> 5.0)

    val rows = SemanticResultMerger.merge(Seq(num, den), Seq(RatioOf(1L, 2L)))

    assert(rows == Seq(Seq("a", 0.5), Seq("b", null), Seq("c", null), Seq("d", null)))
  }

  test("rows sort by dimension values: nulls first, numbers numerically, then text") {
    val rows = SemanticResultMerger.merge(
      Seq(
        Seq(
          GroupRow(Seq("x", "10"), Map(1L -> 1.0)),
          GroupRow(Seq("x", "9"), Map(1L -> 2.0)),
          GroupRow(Seq(null, "1"), Map(1L -> 3.0)),
          GroupRow(Seq("a", "2"), Map(1L -> 4.0))
        )
      ),
      Seq(ValueOf(1L))
    )

    assert(rows.map(_.take(2)) == Seq(Seq(null, "1"), Seq("a", "2"), Seq("x", "9"), Seq("x", "10")))
  }

  test("without dimensions every group collapses into one row") {
    val rows = SemanticResultMerger.merge(
      Seq(Seq(GroupRow(Seq.empty, Map(1L -> 5.0))), Seq(GroupRow(Seq.empty, Map(2L -> 2.0)))),
      Seq(ValueOf(1L), ValueOf(2L), RatioOf(1L, 2L))
    )

    assert(rows == Seq(Seq(5.0, 2.0, 2.5)))
  }

  test("sort keys order labels by the period they stand for") {
    val monthNumber = Map("2023-Dec" -> "1", "2024-Jan" -> "2")
    val rows = SemanticResultMerger.merge(
      Seq(Seq(GroupRow(Seq("2024-Jan"), Map(1L -> 1.0)), GroupRow(Seq("2023-Dec"), Map(1L -> 2.0)))),
      Seq(ValueOf(1L)),
      Seq(monthNumber)
    )

    assert(rows == Seq(Seq("2023-Dec", 2.0), Seq("2024-Jan", 1.0)))
  }
}
