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

  private def defaultSchema(db: String): Future[DatabaseSchema] =
    Future.value(DatabaseSchema(db, org, db, tables = Seq(orders, temp)))

  private class StubClient(
      dbs: Seq[String] = Seq("sales"),
      schema: String => Future[DatabaseSchema] = defaultSchema
  ) extends StubSchemaClient(org, dbs, schema)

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

  test("a run-scoped lookup reads the database list once and each database schema once") {
    val client = new StubClient(dbs = Seq("sales", "crm"))
    val run = lookup(client).runScoped()
    assert(Await.result(run.listTables(org)).map(_.name) == Seq("orders", "orders"))
    assert(Await.result(run.getTable(org, "sales", "orders")).isDefined)
    assert(Await.result(run.getTable(org, "sales", "refunds")).isEmpty)
    assert(Await.result(run.getTable(org, "crm", "orders")).isDefined)
    assert(Await.result(run.getTable(org, "gone", "orders")).isEmpty)
    assert(client.databaseCalls.get == 1)
    assert(client.schemaCalls("sales") == 1 && client.schemaCalls("crm") == 1)

    // a new run reads again; the plain lookup never caches
    Await.result(lookup(client).runScoped().getTable(org, "sales", "orders"))
    Await.result(lookup(client).getTable(org, "sales", "orders"))
    Await.result(lookup(client).getTable(org, "sales", "orders"))
    assert(client.schemaCalls("sales") == 4)
  }
}
