package co.datainsider.semantic.service

import co.datainsider.schema.domain.TableSchema
import com.twitter.util.Future

class InMemorySchemaLookup(var tables: Seq[TableSchema]) extends SchemaLookup {

  override def getTable(orgId: Long, db: String, tbl: String): Future[Option[TableSchema]] =
    Future.value(tables.find(t => t.organizationId == orgId && t.dbName == db && t.name == tbl))

  override def listTables(orgId: Long): Future[Seq[TableSchema]] =
    Future.value(tables.filter(t => t.organizationId == orgId && !t.isTemporary))
}

/** Reports every definition as healthy. */
object AlwaysHealthy extends MetricHealthChecker {
  import co.datainsider.semantic.domain.MetricDefinition
  override def check(orgId: Long, definition: MetricDefinition): Future[Option[String]] = Future.value(None)
}
