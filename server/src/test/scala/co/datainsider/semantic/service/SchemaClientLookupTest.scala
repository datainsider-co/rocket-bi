package co.datainsider.semantic.service

import co.datainsider.common.client.exception.{DbNotFoundError, InternalError, NotFoundError, TableNotFoundError}
import co.datainsider.schema.client.SchemaClientService
import co.datainsider.schema.domain.column.DoubleColumn
import co.datainsider.schema.domain.{DatabaseSchema, DatabaseShortInfo, TableSchema}
import com.twitter.util.{Await, Future}
import org.scalatest.FunSuite

class SchemaClientLookupTest extends FunSuite {
  private val org = 1L
  private val orders = TableSchema("orders", "sales", org, "Orders", Seq(DoubleColumn("amount", "Amount")))
  private val temp = TableSchema("__di_orders_1700000000000", "sales", org, "tmp", Seq.empty)

  /** Only the methods the lookup uses are implemented. */
  private class StubClient(
      dbs: Seq[String] = Seq("sales"),
      schema: String => Future[DatabaseSchema] = db =>
        Future.value(DatabaseSchema(db, org, db, tables = Seq(orders, temp)))
  ) extends SchemaClientService {
    override def getDatabases(organizationId: Long): Future[Seq[DatabaseShortInfo]] =
      Future.value(dbs.map(DatabaseShortInfo(_, org, "u", "", 0, 0)))
    override def getDatabaseSchema(organizationId: Long, dbName: String): Future[DatabaseSchema] = schema(dbName)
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

  private def lookup(c: SchemaClientService) = new SchemaClientLookup(c)

  test("an existing table is returned") {
    assert(Await.result(lookup(new StubClient).getTable(org, "sales", "orders")).map(_.name).contains("orders"))
  }

  test("a missing database is None, without reading its schema") {
    val client = new StubClient(schema = _ => Future.exception(new AssertionError("must not be read")))
    assert(Await.result(lookup(client).getTable(org, "gone", "orders")).isEmpty)
  }

  test("a missing table is None") {
    assert(Await.result(lookup(new StubClient).getTable(org, "sales", "refunds")).isEmpty)
  }

  test("not-found errors raised while reading the schema map to None") {
    val errors = Seq[Throwable](DbNotFoundError("x"), TableNotFoundError("x"), NotFoundError("x"))
    errors.foreach { e =>
      val client = new StubClient(schema = _ => Future.exception(e))
      assert(Await.result(lookup(client).getTable(org, "sales", "orders")).isEmpty, e.getClass.getName)
    }
  }

  test("an unrelated error propagates") {
    val client = new StubClient(schema = _ => Future.exception(InternalError("boom")))
    intercept[InternalError](Await.result(lookup(client).getTable(org, "sales", "orders")))
  }

  test("listTables skips temporary tables") {
    assert(Await.result(lookup(new StubClient).listTables(org)).map(_.name) == Seq("orders"))
  }
}
