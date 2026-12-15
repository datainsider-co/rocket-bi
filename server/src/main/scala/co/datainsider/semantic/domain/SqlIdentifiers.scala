package co.datainsider.semantic.domain

/** Column names that `MetricSqlRenderer` writes unquoted; metric definitions may only use these. */
object SqlIdentifiers {
  val Pattern: scala.util.matching.Regex = "^[A-Za-z_][A-Za-z0-9_]*$".r

  def isValid(name: String): Boolean = name != null && Pattern.pattern.matcher(name).matches()
}
