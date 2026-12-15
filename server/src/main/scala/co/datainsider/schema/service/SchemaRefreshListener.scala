package co.datainsider.schema.service

import com.twitter.util.Future

/**
  * Hook run after a schema refresh of an organization finished successfully.
  * Lives in the schema package so schema never depends on the packages that listen to it.
  */
trait SchemaRefreshListener {
  def onRefreshed(orgId: Long): Future[Unit]
}

object NoopSchemaRefreshListener extends SchemaRefreshListener {
  override def onRefreshed(orgId: Long): Future[Unit] = Future.Done
}
