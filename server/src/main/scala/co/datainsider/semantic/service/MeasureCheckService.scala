package co.datainsider.semantic.service

import co.datainsider.common.client.exception.BadRequestError
import co.datainsider.semantic.domain.{BinaryOp, ColumnRef, MeasureExpr, NumberLit}
import co.datainsider.semantic.scan.MeasureParser
import com.twitter.util.Future

trait MeasureCheckService {

  /** Reads `expression` and checks its columns exist in the table. BadRequestError when it does not parse, the table is missing or a column is. */
  def check(orgId: Long, dbName: String, tblName: String, expression: String): Future[MeasureExpr]
}

class MeasureCheckServiceImpl(schema: SchemaLookup) extends MeasureCheckService {

  override def check(orgId: Long, dbName: String, tblName: String, expression: String): Future[MeasureExpr] =
    MeasureParser.parseArithmeticDetailed(expression) match {
      case Left(failure) =>
        Future.exception(BadRequestError(s"${failure.message} at position ${failure.position}"))
      case Right(measure) =>
        schema.getTable(orgId, dbName, tblName).flatMap {
          case None => Future.exception(BadRequestError(s"table $dbName.$tblName not found"))
          case Some(table) =>
            val existing = table.columns.map(_.name.toLowerCase).toSet
            columns(measure).find(c => !existing.contains(c.toLowerCase)) match {
              case Some(missing) =>
                val position = MeasureParser.positionOf(expression, missing).getOrElse(0)
                Future.exception(
                  BadRequestError(s"column '$missing' not found in $dbName.$tblName at position $position")
                )
              case None => Future.value(measure)
            }
        }
    }

  private def columns(e: MeasureExpr): Seq[String] = e match {
    case ColumnRef(c)      => Seq(c)
    case _: NumberLit      => Seq.empty
    case BinaryOp(_, l, r) => columns(l) ++ columns(r)
  }
}
