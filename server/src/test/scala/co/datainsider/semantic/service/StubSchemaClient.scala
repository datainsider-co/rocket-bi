package co.datainsider.semantic.service

import co.datainsider.schema.client.SchemaClientService
import co.datainsider.schema.domain.{DatabaseSchema, DatabaseShortInfo, TableSchema}
import com.twitter.util.Future

import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.atomic.AtomicInteger

/** Serves `getDatabases` and `getDatabaseSchema` and counts the calls; every other method is unimplemented. */
class StubSchemaClient(org: Long, dbs: => Seq[String], schema: String => Future[DatabaseSchema])
    extends SchemaClientService {
  val databaseCalls = new AtomicInteger(0)
  private val schemaCounts = new ConcurrentHashMap[String, AtomicInteger]()

  def schemaCalls(db: String): Int = Option(schemaCounts.get(db)).map(_.get).getOrElse(0)

  override def getDatabases(organizationId: Long): Future[Seq[DatabaseShortInfo]] = {
    databaseCalls.incrementAndGet()
    Future.value(dbs.map(DatabaseShortInfo(_, org, "u", "", 0, 0)))
  }
  override def getDatabaseSchema(organizationId: Long, dbName: String): Future[DatabaseSchema] = {
    schemaCounts.computeIfAbsent(dbName, _ => new AtomicInteger(0)).incrementAndGet()
    schema(dbName)
  }
  override def getTable(organizationId: Long, dbName: String, tblName: String): Future[TableSchema] = ???
  override def ensureDatabaseCreated(o: Long, n: String, d: Option[String]): Future[Unit] = ???
  override def createOrMergeTableSchema(schema: TableSchema): Future[TableSchema] = ???
  override def renameTableSchema(o: Long, d: String, t: String, n: String): Future[Boolean] = ???
  override def deleteTableSchema(o: Long, d: String, t: String): Future[Boolean] = ???
  override def getTemporaryTables(o: Long, d: String): Future[DatabaseSchema] = ???
  override def mergeSchemaByProperties(o: Long, d: String, t: String, p: Map[String, Any]): Future[TableSchema] = ???
  override def getExpressions(d: String, t: String) = ???
  override def isDbExists(o: Long, d: String, u: Boolean): Future[Boolean] = ???
  override def isTblExists(o: Long, d: String, t: String, c: Seq[String]): Future[Boolean] = ???
  override def deleteDatabase(o: Long, d: String): Future[Boolean] = ???
  override def createTableSchema(schema: TableSchema): Future[TableSchema] = ???
  override def createTableFromQueryInfo(o: Long, t: co.datainsider.schema.domain.requests.TableFromQueryInfo) = ???
  override def createDatabaseFromSchema(db: DatabaseSchema): Future[DatabaseSchema] = ???
}
