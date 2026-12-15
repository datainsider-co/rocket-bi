package co.datainsider.semantic.scan

import co.datainsider.common.client.exception.BadRequestError
import co.datainsider.schema.domain.TableSchema
import co.datainsider.schema.service.SchemaRefreshListener
import co.datainsider.semantic.service.SchemaLookup
import com.twitter.inject.Logging
import com.twitter.util.{Future, FuturePool}

import java.nio.charset.StandardCharsets
import java.security.MessageDigest
import java.util.concurrent.ConcurrentHashMap

/**
  * Runs the metric scan after a schema refresh, but only when the organization's schema changed since the last scan
  * this listener ran successfully. Fingerprints are kept in memory, so the first refresh after a restart scans.
  * A failed scan is logged, never surfaces to the refresh, and does not record the fingerprint.
  */
class SemanticSchemaRefreshListener(
    scan: MetricScanService,
    schema: SchemaLookup,
    pool: FuturePool = FuturePool.unboundedPool
) extends SchemaRefreshListener
    with Logging {
  private val SystemUser = "system"
  private val scannedFingerprints = new ConcurrentHashMap[Long, String]()

  override def onRefreshed(orgId: Long): Future[Unit] = {
    // The pool keeps the synchronous head of the fingerprint and the scan off the thread that runs the refresh.
    val result: Future[Unit] = pool(scanIfChanged(orgId)).flatten
    result.handle {
      case ex: BadRequestError => logger.warn(s"Metric scan after schema refresh skipped for org $orgId: ${ex.getMessage}")
      case ex                  => logger.warn(s"Metric scan after schema refresh failed for org $orgId", ex)
    }
  }

  private def scanIfChanged(orgId: Long): Future[Unit] = {
    schema.listTables(orgId).map(SchemaFingerprint.of).flatMap { fingerprint =>
      if (scannedFingerprints.get(orgId) == fingerprint) {
        logger.info(s"Metric scan after schema refresh skipped for org $orgId: schema unchanged")
        Future.Unit
      } else scan.scan(orgId, SystemUser).map(_ => scannedFingerprints.put(orgId, fingerprint)).unit
    }
  }
}

object SchemaFingerprint {

  /**
    * SHA-256 of the sorted `db.tbl:col1,col2,...` lines; measure columns are listed with their expression, since the
    * scan harvests measures from them.
    */
  def of(tables: Seq[TableSchema]): String = {
    val lines = tables.map { t =>
      val columns = t.columns.map(_.name).sorted
      val measures = t.expressionColumns
        .map(c => s"${c.name}=${Option(c.defaultExpression).flatten.map(_.expr).getOrElse("")}")
        .sorted
      s"${t.dbName}.${t.name}:${columns.mkString(",")}|${measures.mkString(",")}"
    }.sorted
    val digest = MessageDigest.getInstance("SHA-256").digest(lines.mkString("\n").getBytes(StandardCharsets.UTF_8))
    digest.map(b => f"${b & 0xff}%02x").mkString
  }
}
