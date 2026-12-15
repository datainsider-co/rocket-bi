package co.datainsider.semantic.scan

import co.datainsider.common.client.exception.BadRequestError
import co.datainsider.schema.service.SchemaRefreshListener
import com.twitter.inject.Logging
import com.twitter.util.{Future, FuturePool}

/** Runs the metric scan after a schema refresh. A failed scan is logged and never surfaces to the refresh. */
class SemanticSchemaRefreshListener(scan: MetricScanService, pool: FuturePool = FuturePool.unboundedPool) extends SchemaRefreshListener with Logging {
  private val SystemUser = "system"

  override def onRefreshed(orgId: Long): Future[Unit] = {
    // The pool keeps the synchronous head of the scan off the thread that runs the refresh.
    val result: Future[Unit] = pool(scan.scan(orgId, SystemUser)).flatten.unit
    result.handle {
      case ex: BadRequestError => logger.warn(s"Metric scan after schema refresh skipped for org $orgId: ${ex.getMessage}")
      case ex                  => logger.warn(s"Metric scan after schema refresh failed for org $orgId", ex)
    }
  }
}
