package co.datainsider.semantic.scan

import co.datainsider.common.client.exception.BadRequestError
import co.datainsider.schema.service.SchemaRefreshListener
import com.twitter.inject.Logging
import com.twitter.util.Future

/** Runs the metric scan after a schema refresh. A failed scan is logged and never surfaces to the refresh. */
class SemanticSchemaRefreshListener(scan: MetricScanService) extends SchemaRefreshListener with Logging {
  private val SystemUser = "system"

  override def onRefreshed(orgId: Long): Future[Unit] = {
    val result: Future[Unit] =
      try {
        scan.scan(orgId, SystemUser).unit
      } catch {
        case ex: Throwable => Future.exception(ex)
      }
    result.handle {
      case ex: BadRequestError => logger.warn(s"Metric scan after schema refresh skipped for org $orgId: ${ex.getMessage}")
      case ex                  => logger.warn(s"Metric scan after schema refresh failed for org $orgId", ex)
    }
  }
}
