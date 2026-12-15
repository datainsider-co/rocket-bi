package co.datainsider.semantic.service

import co.datainsider.common.client.exception.BadRequestError
import co.datainsider.semantic.controller.request.ColumnSemanticInput
import co.datainsider.semantic.domain.ColumnSemantic
import co.datainsider.semantic.repository.ColumnSemanticRepository
import com.twitter.util.Future

trait ColumnSemanticService {
  def list(orgId: Long, dbName: String, tblName: Option[String]): Future[Seq[ColumnSemantic]]

  /** Validates every item against the schema, then stores them all; nothing is stored when one is invalid. */
  def update(orgId: Long, username: String, items: Seq[ColumnSemanticInput]): Future[Seq[ColumnSemantic]]
}

class ColumnSemanticServiceImpl(
    repository: ColumnSemanticRepository,
    schemaLookup: SchemaLookup,
    clock: () => Long = () => System.currentTimeMillis()
) extends ColumnSemanticService {

  override def list(orgId: Long, dbName: String, tblName: Option[String]): Future[Seq[ColumnSemantic]] = {
    if (dbName.trim.isEmpty) Future.exception(BadRequestError("db_name must not be empty"))
    else repository.list(orgId, dbName, tblName)
  }

  override def update(orgId: Long, username: String, items: Seq[ColumnSemanticInput]): Future[Seq[ColumnSemantic]] = {
    val now = clock()
    val normalized =
      try {
        items.map(i => normalize(orgId, username, now, i))
      } catch {
        case e: BadRequestError => return Future.exception(e)
      }
    // Last one wins when a column is listed twice.
    val unique = normalized.map(c => (c.dbName, c.tblName, c.columnName) -> c).toMap.values.toSeq

    for {
      _ <- Future.join(unique.map(c => (c.dbName, c.tblName)).distinct.map { case (db, tbl) =>
        check(orgId, db, tbl, unique.filter(c => c.dbName == db && c.tblName == tbl).map(_.columnName))
      })
      _ <- repository.upsert(unique)
    } yield unique
  }

  private def check(orgId: Long, db: String, tbl: String, columns: Seq[String]): Future[Unit] =
    schemaLookup.getTable(orgId, db, tbl).map {
      case None => throw BadRequestError(s"table $db.$tbl does not exist")
      case Some(table) =>
        columns.find(table.findColumn(_).isEmpty).foreach { column =>
          throw BadRequestError(s"column $db.$tbl.$column does not exist")
        }
    }

  private def normalize(orgId: Long, username: String, now: Long, i: ColumnSemanticInput): ColumnSemantic = {
    Seq("db_name" -> i.dbName, "tbl_name" -> i.tblName, "column_name" -> i.columnName).foreach {
      case (field, value) => if (value == null || value.trim.isEmpty) throw BadRequestError(s"$field must not be empty")
    }
    ColumnSemantic(
      orgId = orgId,
      dbName = i.dbName,
      tblName = i.tblName,
      columnName = i.columnName,
      displayName = clean(i.displayName),
      description = clean(i.description),
      synonyms = i.synonyms.filter(_ != null).map(_.trim).filter(_.nonEmpty).distinct,
      hidden = i.hidden,
      updatedBy = username,
      updatedAt = now
    )
  }

  private def clean(value: Option[String]): Option[String] = value.map(_.trim).filter(_.nonEmpty)
}
