package co.datainsider.semantic.repository

import co.datainsider.bi.client.JdbcClient
import co.datainsider.bi.util.Serializer
import co.datainsider.semantic.domain._
import co.datainsider.share.domain.response.PageResult
import com.twitter.util.Future

import java.sql.ResultSet
import scala.collection.mutable.ArrayBuffer

trait MetricRepository {
  def create(m: Metric): Future[Long]

  def get(orgId: Long, id: Long): Future[Option[Metric]]

  def getByName(orgId: Long, name: String): Future[Option[Metric]]

  /** @param sort one of MetricSorts.All: by name, or by the widget count of the evidence, highest first */
  def list(
      orgId: Long,
      statuses: Set[String],
      keyword: Option[String],
      from: Int,
      size: Int,
      sort: String = MetricSorts.Name
  ): Future[PageResult[Metric]]

  /** Every metric of the organization, in any status. */
  def listAll(orgId: Long): Future[Seq[Metric]]

  /** Writes every column but `scan_key`, which is set on create and never changes. */
  def update(m: Metric): Future[Boolean]

  /**
    * Narrow write for health checks: sets only status and broken_reason, and only while the status is still
    * expectedStatus, so a concurrent edit of other columns is never overwritten. False when nothing was updated.
    */
  def updateHealth(
      orgId: Long,
      id: Long,
      status: String,
      brokenReason: Option[String],
      expectedStatus: String
  ): Future[Boolean]

  /**
    * Narrow write for scans: sets only evidence (truncated to MetricEvidence.MaxIds ids), so updated_by, updated_at,
    * user_modified and any concurrent edit of other columns are kept. False when nothing was updated.
    */
  def updateEvidence(orgId: Long, id: Long, evidence: MetricEvidence): Future[Boolean]

  /** Deletes the metric, its versions and targets; a metric with a scan key also has the key dismissed. */
  def delete(orgId: Long, id: Long): Future[Boolean]

  /** Scan keys of deleted scan-created metrics: the scan does not create them again. */
  def listDismissedScanKeys(orgId: Long): Future[Set[String]]

  def createVersion(v: MetricVersion): Future[Long]

  def getVersion(id: Long): Future[Option[MetricVersion]]

  def listVersions(metricId: Long): Future[Seq[MetricVersion]]

  /** The versions with these ids, in no particular order; unknown ids are skipped. */
  def getVersions(ids: Seq[Long]): Future[Seq[MetricVersion]]

  def replaceTargets(metricId: Long, targets: Seq[MetricTarget]): Future[Boolean]
}

class MySqlMetricRepository(
    client: JdbcClient,
    dbName: String,
    tblMetric: String,
    tblVersion: String,
    tblTarget: String,
    tblScanDismissed: String
) extends MetricRepository {

  override def create(m: Metric): Future[Long] =
    Future {
      val query =
        s"""
           |insert into $dbName.$tblMetric(
           |  org_id, name, display_name, description, synonyms, format, direction, status,
           |  published_version_id, pending_version_id, draft_definition, source, user_modified,
           |  certified_by, certified_at, updated_by, updated_at, evidence, broken_reason, scan_key
           |)
           |values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
           |""".stripMargin

      client.executeInsert(
        query,
        m.orgId,
        m.name,
        m.displayName,
        m.description,
        Serializer.toJson(m.synonyms),
        orNull(m.format),
        m.direction,
        m.status,
        orNull(m.publishedVersionId),
        orNull(m.pendingVersionId),
        orNull(m.draftDefinition.map(d => Serializer.toJson(d))),
        m.source,
        m.userModified,
        orNull(m.certifiedBy),
        orNull(m.certifiedAt),
        m.updatedBy,
        m.updatedAt,
        orNull(m.evidence.map(e => Serializer.toJson(MetricEvidence.truncated(e)))),
        orNull(m.brokenReason),
        orNull(m.scanKey)
      )
    }

  override def get(orgId: Long, id: Long): Future[Option[Metric]] =
    Future {
      val metrics = client.executeQuery(s"select * from $dbName.$tblMetric where org_id = ? and id = ?", orgId, id)(
        toMetrics
      )
      withTargets(metrics).headOption
    }

  override def getByName(orgId: Long, name: String): Future[Option[Metric]] =
    Future {
      val metrics =
        client.executeQuery(s"select * from $dbName.$tblMetric where org_id = ? and name = ?", orgId, name)(toMetrics)
      withTargets(metrics).headOption
    }

  override def list(
      orgId: Long,
      statuses: Set[String],
      keyword: Option[String],
      from: Int,
      size: Int,
      sort: String
  ): Future[PageResult[Metric]] =
    Future {
      val conditions = ArrayBuffer("org_id = ?")
      val args = ArrayBuffer[Any](orgId)

      if (statuses.nonEmpty) {
        conditions += statuses.toSeq.map(_ => "?").mkString("status in (", ",", ")")
        args ++= statuses.toSeq
      }

      keyword.map(_.trim).filter(_.nonEmpty).foreach { kw =>
        val pattern = "%" + escapeLike(kw) + "%"
        conditions += "(name like ? or display_name like ? or synonyms like ?)"
        args ++= Seq(pattern, pattern, pattern)
      }

      val where = conditions.mkString(" where ", " and ", "")
      val total = client.executeQuery(s"select count(*) from $dbName.$tblMetric$where", args: _*)(rs => {
        rs.next()
        rs.getLong(1)
      })
      val metrics = client.executeQuery(
        s"select * from $dbName.$tblMetric$where order by ${orderBy(sort)} limit ? offset ?",
        (args ++ Seq(size, from)): _*
      )(toMetrics)

      PageResult(total, withTargets(metrics))
    }

  override def listAll(orgId: Long): Future[Seq[Metric]] =
    Future {
      val metrics =
        client.executeQuery(s"select * from $dbName.$tblMetric where org_id = ? order by name, id", orgId)(toMetrics)
      withTargets(metrics)
    }

  override def update(m: Metric): Future[Boolean] =
    Future {
      val query =
        s"""
           |update $dbName.$tblMetric
           |set name = ?, display_name = ?, description = ?, synonyms = ?, format = ?, direction = ?, status = ?,
           |  published_version_id = ?, pending_version_id = ?, draft_definition = ?, source = ?, user_modified = ?,
           |  certified_by = ?, certified_at = ?, updated_by = ?, updated_at = ?, evidence = ?, broken_reason = ?
           |where org_id = ? and id = ?
           |""".stripMargin

      client.executeUpdate(
        query,
        m.name,
        m.displayName,
        m.description,
        Serializer.toJson(m.synonyms),
        orNull(m.format),
        m.direction,
        m.status,
        orNull(m.publishedVersionId),
        orNull(m.pendingVersionId),
        orNull(m.draftDefinition.map(d => Serializer.toJson(d))),
        m.source,
        m.userModified,
        orNull(m.certifiedBy),
        orNull(m.certifiedAt),
        m.updatedBy,
        m.updatedAt,
        orNull(m.evidence.map(e => Serializer.toJson(MetricEvidence.truncated(e)))),
        orNull(m.brokenReason),
        m.orgId,
        m.id
      ) > 0
    }

  override def updateHealth(
      orgId: Long,
      id: Long,
      status: String,
      brokenReason: Option[String],
      expectedStatus: String
  ): Future[Boolean] =
    Future {
      client.executeUpdate(
        s"update $dbName.$tblMetric set status = ?, broken_reason = ? where org_id = ? and id = ? and status = ?",
        status,
        orNull(brokenReason),
        orgId,
        id,
        expectedStatus
      ) > 0
    }

  override def updateEvidence(orgId: Long, id: Long, evidence: MetricEvidence): Future[Boolean] =
    Future {
      client.executeUpdate(
        s"update $dbName.$tblMetric set evidence = ? where org_id = ? and id = ?",
        Serializer.toJson(MetricEvidence.truncated(evidence)),
        orgId,
        id
      ) > 0
    }

  override def delete(orgId: Long, id: Long): Future[Boolean] =
    Future {
      val found: Option[Option[String]] =
        client.executeQuery(s"select scan_key from $dbName.$tblMetric where org_id = ? and id = ?", orgId, id) { rs =>
          if (rs.next()) Some(Option(rs.getString("scan_key"))) else None
        }
      found match {
        case None => false
        case Some(scanKey) =>
          val deletes = Seq(
            s"delete from $dbName.$tblTarget where metric_id = ?" -> Array[Any](id),
            s"delete from $dbName.$tblVersion where metric_id = ?" -> Array[Any](id),
            s"delete from $dbName.$tblMetric where org_id = ? and id = ?" -> Array[Any](orgId, id)
          )
          val dismiss = scanKey.toSeq.map { key =>
            s"insert ignore into $dbName.$tblScanDismissed(org_id, scan_key, dismissed_at) values (?, ?, ?)" ->
              Array[Any](orgId, key, System.currentTimeMillis())
          }
          val statements = deletes ++ dismiss
          client.executeTransaction(statements.map(_._1).toArray, statements.map(_._2).toArray)
      }
    }

  override def listDismissedScanKeys(orgId: Long): Future[Set[String]] =
    Future {
      client.executeQuery(s"select scan_key from $dbName.$tblScanDismissed where org_id = ?", orgId) { rs =>
        val keys = Set.newBuilder[String]
        while (rs.next()) keys += rs.getString("scan_key")
        keys.result()
      }
    }

  override def createVersion(v: MetricVersion): Future[Long] =
    Future {
      val query =
        s"insert into $dbName.$tblVersion(metric_id, definition, created_by, created_at) values (?, ?, ?, ?)"
      client.executeInsert(query, v.metricId, Serializer.toJson(v.definition), v.createdBy, v.createdAt)
    }

  override def getVersion(id: Long): Future[Option[MetricVersion]] =
    Future {
      client.executeQuery(s"select * from $dbName.$tblVersion where id = ?", id)(toVersions).headOption
    }

  override def listVersions(metricId: Long): Future[Seq[MetricVersion]] =
    Future {
      client.executeQuery(
        s"select * from $dbName.$tblVersion where metric_id = ? order by created_at, id",
        metricId
      )(toVersions)
    }

  override def getVersions(ids: Seq[Long]): Future[Seq[MetricVersion]] =
    Future {
      if (ids.isEmpty) Seq.empty
      else
        client.executeQuery(
          s"select * from $dbName.$tblVersion where id in ${ids.map(_ => "?").mkString("(", ",", ")")}",
          ids: _*
        )(toVersions)
    }

  override def replaceTargets(metricId: Long, targets: Seq[MetricTarget]): Future[Boolean] =
    Future {
      val insert =
        s"insert into $dbName.$tblTarget(metric_id, grain, `value`, valid_from, valid_to) values (?, ?, ?, ?, ?)"
      val queries = Array(s"delete from $dbName.$tblTarget where metric_id = ?") ++ targets.map(_ => insert)
      val values = Array(Array[Any](metricId)) ++
        targets.map(t => Array[Any](metricId, t.grain, t.value, orNull(t.validFrom), orNull(t.validTo)))
      client.executeTransaction(queries, values)
    }

  private def orderBy(sort: String): String = sort match {
    case MetricSorts.WidgetCount =>
      "COALESCE(CAST(JSON_EXTRACT(evidence, '$.widget_count') AS UNSIGNED), 0) DESC, name, id"
    case _ => "name, id"
  }

  private def orNull[T](value: Option[T]): Any = value.getOrElse(null)

  private def escapeLike(s: String): String =
    s.replace("\\", "\\\\").replace("%", "\\%").replace("_", "\\_")

  private def withTargets(metrics: Seq[Metric]): Seq[Metric] = {
    if (metrics.isEmpty) metrics
    else {
      val ids = metrics.map(_.id)
      val query =
        s"select * from $dbName.$tblTarget where metric_id in ${ids.map(_ => "?").mkString("(", ",", ")")} order by id"
      val byMetric: Map[Long, Seq[MetricTarget]] =
        client.executeQuery(query, ids: _*)(toTargets).groupBy(_._1).mapValues(_.map(_._2))
      metrics.map(m => m.copy(targets = byMetric.getOrElse(m.id, Seq.empty)))
    }
  }

  private def optLong(rs: ResultSet, column: String): Option[Long] = {
    val value = rs.getLong(column)
    if (rs.wasNull()) None else Some(value)
  }

  private def toMetrics(rs: ResultSet): Seq[Metric] = {
    val metrics = ArrayBuffer.empty[Metric]
    while (rs.next()) {
      metrics += Metric(
        id = rs.getLong("id"),
        orgId = rs.getLong("org_id"),
        name = rs.getString("name"),
        displayName = rs.getString("display_name"),
        description = rs.getString("description"),
        synonyms = Serializer.fromJson[Seq[String]](rs.getString("synonyms")),
        format = Option(rs.getString("format")),
        direction = rs.getString("direction"),
        status = rs.getString("status"),
        publishedVersionId = optLong(rs, "published_version_id"),
        pendingVersionId = optLong(rs, "pending_version_id"),
        draftDefinition = Option(rs.getString("draft_definition")).map(Serializer.fromJson[MetricDefinition](_)),
        targets = Seq.empty,
        source = rs.getString("source"),
        userModified = rs.getBoolean("user_modified"),
        certifiedBy = Option(rs.getString("certified_by")),
        certifiedAt = optLong(rs, "certified_at"),
        updatedBy = rs.getString("updated_by"),
        updatedAt = rs.getLong("updated_at"),
        evidence = Option(rs.getString("evidence")).map(Serializer.fromJson[MetricEvidence](_)),
        brokenReason = Option(rs.getString("broken_reason")),
        scanKey = Option(rs.getString("scan_key"))
      )
    }
    metrics
  }

  private def toVersions(rs: ResultSet): Seq[MetricVersion] = {
    val versions = ArrayBuffer.empty[MetricVersion]
    while (rs.next()) {
      versions += MetricVersion(
        id = rs.getLong("id"),
        metricId = rs.getLong("metric_id"),
        definition = Serializer.fromJson[MetricDefinition](rs.getString("definition")),
        createdBy = rs.getString("created_by"),
        createdAt = rs.getLong("created_at")
      )
    }
    versions
  }

  private def toTargets(rs: ResultSet): Seq[(Long, MetricTarget)] = {
    val targets = ArrayBuffer.empty[(Long, MetricTarget)]
    while (rs.next()) {
      targets += rs.getLong("metric_id") -> MetricTarget(
        grain = rs.getString("grain"),
        value = rs.getDouble("value"),
        validFrom = Option(rs.getString("valid_from")),
        validTo = Option(rs.getString("valid_to"))
      )
    }
    targets
  }
}
