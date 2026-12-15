package co.datainsider.semantic.service

import co.datainsider.common.client.exception.{DbNotFoundError, NotFoundError, TableNotFoundError}
import co.datainsider.schema.client.SchemaClientService
import co.datainsider.schema.domain.TableSchema
import com.twitter.util.Future

/** Read-only view of the warehouse schema, so semantic code does not depend on the schema client directly. */
trait SchemaLookup {

  /** None when the table does not exist. */
  def getTable(orgId: Long, db: String, tbl: String): Future[Option[TableSchema]]

  /** Every non-temporary table of the organization. */
  def listTables(orgId: Long): Future[Seq[TableSchema]]
}

class SchemaClientLookup(client: SchemaClientService) extends SchemaLookup {

  /**
    * Existence is checked explicitly: getTable throws TableNotFoundError, IllegalArgumentException (MySQL metadata
    * storage) or DbNotFoundError depending on the storage, none of which reliably means "dropped". Only those
    * not-found errors map to None; anything else propagates.
    */
  override def getTable(orgId: Long, db: String, tbl: String): Future[Option[TableSchema]] = {
    client.getDatabases(orgId).flatMap { dbs =>
      if (!dbs.exists(_.name == db)) Future.None
      else
        client
          .getDatabaseSchema(orgId, db)
          .map(_.findTableAsOption(tbl))
          .handle {
            case _: NotFoundError | _: TableNotFoundError | _: DbNotFoundError => None
          }
    }
  }

  override def listTables(orgId: Long): Future[Seq[TableSchema]] = {
    client.getDatabases(orgId).flatMap { dbs =>
      Future.collect(dbs.map(db => client.getDatabaseSchema(orgId, db.name))).map { schemas =>
        schemas.flatMap(_.tables).filterNot(_.isTemporary)
      }
    }
  }
}
