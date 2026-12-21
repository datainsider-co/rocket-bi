package co.datainsider.semantic.domain

/** Chart types a semantic query can be saved as. */
object ChartTypes {
  val Table = "table"
  val Number = "number"
  val Line = "line"
  val Column = "column"
  val All: Set[String] = Set(Table, Number, Line, Column)
}
