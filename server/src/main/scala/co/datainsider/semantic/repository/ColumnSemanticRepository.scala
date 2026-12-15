package co.datainsider.semantic.repository

import co.datainsider.bi.client.JdbcClient
import co.datainsider.bi.util.Serializer
import co.datainsider.semantic.domain.ColumnSemantic
import com.twitter.util.Future

import java.sql.ResultSet
import scala.collection.mutable.ArrayBuffer

trait ColumnSemanticRepository {

  /** Settings of the columns of one database, or of one table of it. */
  def list(orgId: Long, dbName: String, tblName: Option[String]): Future[Seq[ColumnSemantic]]

  /** Inserts the items, or replaces the stored row with the same (org, db, table, column). */
  def upsert(items: Seq[ColumnSemantic]): Future[Boolean]
}

class MySqlColumnSemanticRepository(client: JdbcClient, dbName: String, tblColumnSemantic: String)
    extends ColumnSemanticRepository {

  override def list(orgId: Long, db: String, tblName: Option[String]): Future[Seq[ColumnSemantic]] =
    Future {
      val table = tblName.map(_ => " and tbl_name = ?").getOrElse("")
      val args = Seq[Any](orgId, db) ++ tblName
      client.executeQuery(
        s"select * from $dbName.$tblColumnSemantic where org_id = ? and db_name = ?$table order by tbl_name, column_name",
        args: _*
      )(toColumnSemantics)
    }

  override def upsert(items: Seq[ColumnSemantic]): Future[Boolean] =
    Future {
      if (items.isEmpty) true
      else {
        val query =
          s"""
             |insert into $dbName.$tblColumnSemantic(
             |  org_id, db_name, tbl_name, column_name, display_name, description, synonyms, hidden, updated_by, updated_at
             |)
             |values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             |on duplicate key update display_name = values(display_name), description = values(description),
             |  synonyms = values(synonyms), hidden = values(hidden), updated_by = values(updated_by),
             |  updated_at = values(updated_at)
             |""".stripMargin
        val values = items.map { i =>
          Array[Any](
            i.orgId,
            i.dbName,
            i.tblName,
            i.columnName,
            i.displayName.orNull,
            i.description.orNull,
            Serializer.toJson(i.synonyms),
            i.hidden,
            i.updatedBy,
            i.updatedAt
          )
        }
        client.executeTransaction(items.map(_ => query).toArray, values.toArray)
      }
    }

  private def toColumnSemantics(rs: ResultSet): Seq[ColumnSemantic] = {
    val items = ArrayBuffer.empty[ColumnSemantic]
    while (rs.next()) {
      items += ColumnSemantic(
        orgId = rs.getLong("org_id"),
        dbName = rs.getString("db_name"),
        tblName = rs.getString("tbl_name"),
        columnName = rs.getString("column_name"),
        displayName = Option(rs.getString("display_name")),
        description = Option(rs.getString("description")),
        synonyms = Option(rs.getString("synonyms")).map(Serializer.fromJson[Seq[String]](_)).getOrElse(Seq.empty),
        hidden = rs.getBoolean("hidden"),
        updatedBy = rs.getString("updated_by"),
        updatedAt = rs.getLong("updated_at")
      )
    }
    items
  }
}
