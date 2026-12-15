package co.datainsider.semantic.service

import co.datainsider.common.client.exception.{DbNotFoundError, NotFoundError, TableNotFoundError}
import co.datainsider.schema.client.SchemaClientService
import co.datainsider.schema.domain.{DatabaseSchema, DatabaseShortInfo, TableSchema}
import com.twitter.util.Future

import java.util.concurrent.ConcurrentHashMap

/** Read-only view of the warehouse schema, so semantic code does not depend on the schema client directly. */
trait SchemaLookup {

  /** None when the table does not exist. */
  def getTable(orgId: Long, db: String, tbl: String): Future[Option[TableSchema]]

  /** Every non-temporary table of the organization. */
  def listTables(orgId: Long): Future[Seq[TableSchema]]

  /**
    * A lookup for one run of work (such as a scan) that may cache what it reads: the schema is taken to stay the
    * same for the run. Do not keep it past the run. The default returns this lookup itself.
    */
  def runScoped(): SchemaLookup = this
}

class SchemaClientLookup(client: SchemaClientService) extends SchemaLookup {

  protected def databases(orgId: Long): Future[Seq[DatabaseShortInfo]] = client.getDatabases(orgId)

  protected def databaseSchema(orgId: Long, db: String): Future[DatabaseSchema] = client.getDatabaseSchema(orgId, db)

  /** Reads the database list once and each database schema at most once. */
  override def runScoped(): SchemaLookup = new CachedSchemaClientLookup(client)

  /**
    * Existence is checked explicitly: getTable throws TableNotFoundError, IllegalArgumentException (MySQL metadata
    * storage) or DbNotFoundError depending on the storage, none of which reliably means "dropped". Only those
    * not-found errors map to None; anything else propagates.
    */
  override def getTable(orgId: Long, db: String, tbl: String): Future[Option[TableSchema]] = {
    databases(orgId).flatMap { dbs =>
      if (!dbs.exists(_.name == db)) Future.None
      else
        databaseSchema(orgId, db)
          .map(_.findTableAsOption(tbl))
          .handle {
            case _: NotFoundError | _: TableNotFoundError | _: DbNotFoundError => None
          }
    }
  }

  override def listTables(orgId: Long): Future[Seq[TableSchema]] = {
    databases(orgId).flatMap { dbs =>
      Future.collect(dbs.map(db => databaseSchema(orgId, db.name))).map { schemas =>
        schemas.flatMap(_.tables).filterNot(_.isTemporary)
      }
    }
  }
}

/** Memoizes the schema client's answers (failures included) for one run; see `SchemaLookup.runScoped`. */
private class CachedSchemaClientLookup(client: SchemaClientService) extends SchemaClientLookup(client) {
  private val databaseCache = new ConcurrentHashMap[Long, Future[Seq[DatabaseShortInfo]]]()
  private val schemaCache = new ConcurrentHashMap[(Long, String), Future[DatabaseSchema]]()

  override protected def databases(orgId: Long): Future[Seq[DatabaseShortInfo]] =
    databaseCache.computeIfAbsent(orgId, _ => super.databases(orgId))

  override protected def databaseSchema(orgId: Long, db: String): Future[DatabaseSchema] =
    schemaCache.computeIfAbsent((orgId, db), _ => super.databaseSchema(orgId, db))

  override def runScoped(): SchemaLookup = this
}
