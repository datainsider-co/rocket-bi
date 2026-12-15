package co.datainsider.semantic.scan

import co.datainsider.bi.domain.query._
import co.datainsider.bi.domain.Relationship
import co.datainsider.bi.service.{QueryExecutor, RelationshipService}
import co.datainsider.semantic.service.CardinalityMerger
import com.twitter.inject.Logging
import com.twitter.conversions.DurationOps._
import com.twitter.finagle.util.DefaultTimer
import com.twitter.util.{Duration, Future}

import java.util.concurrent.ConcurrentHashMap
import scala.collection.mutable

trait CardinalityInferrer {

  /** Fills `cardinality` of org-level relationships that have none; returns how many were filled. */
  def infer(orgId: Long): Future[Int]
}

object CardinalityRules {
  def decide(firstUnique: Boolean, secondUnique: Boolean): String =
    (firstUnique, secondUnique) match {
      case (false, true)  => "many_to_one"
      case (true, false)  => "one_to_many"
      case (true, true)   => "one_to_one"
      case (false, false) => "many_to_many"
    }
}

/**
  * @param failureTtl how long a uniqueness check that failed or timed out is skipped by later runs
  * @param clock      current time in milliseconds
  */
class CardinalityInfererImpl(
    relationshipService: RelationshipService,
    queryExecutor: QueryExecutor,
    queryTimeout: Duration = 60.seconds,
    failureTtl: Duration = 24.hours,
    clock: () => Long = () => System.currentTimeMillis()
) extends CardinalityInferrer
    with Logging {

  private val timer = DefaultTimer

  /** (org, db, table, sorted key columns) -> when its uniqueness check last failed; kept across runs. */
  private val failedAt = new ConcurrentHashMap[(Long, String, String, Seq[String]), java.lang.Long]()

  override def infer(orgId: Long): Future[Int] = {
    relationshipService.getGlobal(orgId).flatMap { info =>
      // sequential on purpose: each check is a full-table group by on the customer's warehouse
      val uniqueness = mutable.Map.empty[(String, String, Seq[String]), Boolean]
      val initial: Future[Seq[(Relationship, String)]] = Future.value(Seq.empty)
      val inferredFuture = info.relationships.foldLeft(initial) { (accFuture, r) =>
        accFuture.flatMap(acc => inferOne(orgId, r, uniqueness).map(c => acc ++ c.map(r -> _)))
      }
      inferredFuture.flatMap { inferred =>
        if (inferred.isEmpty) Future.value(0) else writeBack(orgId, inferred)
      }
    }
  }

  /**
    * The queries can take minutes, during which an admin may edit the relationships: the stored info is re-read and
    * only relationships that still exist and still have no cardinality are filled; everything else is kept as re-read.
    */
  private def writeBack(orgId: Long, inferred: Seq[(Relationship, String)]): Future[Int] = {
    relationshipService.getGlobal(orgId).flatMap { current =>
      var filled = 0
      val updated = current.relationships.map { r =>
        if (r.cardinality.isDefined) r
        else
          inferred.find { case (source, _) => CardinalityMerger.sameRelationship(source, r) } match {
            case Some((_, cardinality)) =>
              filled += 1
              r.copy(cardinality = Some(cardinality))
            case None => r
          }
      }
      if (filled == 0) Future.value(0)
      else relationshipService.createOrUpdateGlobal(orgId, current.copy(relationships = updated)).map(_ => filled)
    }
  }

  private def inferOne(
      orgId: Long,
      relationship: Relationship,
      uniqueness: mutable.Map[(String, String, Seq[String]), Boolean]
  ): Future[Option[String]] = {
    (relationship.firstView, relationship.secondView) match {
      case (v1: TableView, v2: TableView) if relationship.cardinality.isEmpty && relationship.fieldPairs.nonEmpty =>
        val first = relationship.fieldPairs.map(_.firstField)
        val second = relationship.fieldPairs.map(_.secondField)
        isUnique(orgId, v1, first, uniqueness)
          .flatMap(a => isUnique(orgId, v2, second, uniqueness).map(b => Some(CardinalityRules.decide(a, b))))
          .rescue {
            case e: Throwable =>
              warn(s"skip cardinality of ${v1.dbName}.${v1.tblName} -> ${v2.dbName}.${v2.tblName}: ${e.getMessage}")
              Future.value(None)
          }
      case _ => Future.value(None)
    }
  }

  /** A side is unique when no tuple of its key columns repeats. Results are cached per run. */
  private def isUnique(
      orgId: Long,
      view: TableView,
      columns: Seq[Field],
      cache: mutable.Map[(String, String, Seq[String]), Boolean]
  ): Future[Boolean] = {
    val key = (view.dbName, view.tblName, columns.collect { case f: TableField => f.fieldName }.sorted)
    val failureKey = (orgId, key._1, key._2, key._3)
    val lastFailure = Option(failedAt.get(failureKey)).map(_.longValue)
    cache.get(key) match {
      case Some(v) => Future.value(v)
      case None if lastFailure.exists(at => clock() - at < failureTtl.inMillis) =>
        Future.exception(new IllegalStateException(s"uniqueness check failed recently, retried after $failureTtl"))
      case None =>
        val query = ObjectQuery(
          functions = columns.map(c => GroupBy(c)) :+ Count(columns.head),
          aggregateConditions = Seq(AggregateGreaterThan(Count(columns.head), "1")),
          queryViews = Seq(view),
          limit = Some(Limit(0, 1))
        )
        queryExecutor
          .parseQuery(orgId, query)
          .flatMap { sql =>
            debug(s"cardinality uniqueness sql: $sql")
            queryExecutor.execute(orgId, sql, formatValues = false)
          }
          .within(timer, queryTimeout)
          .map { table =>
            val unique = table.records.isEmpty
            cache.put(key, unique)
            failedAt.remove(failureKey)
            unique
          }
          .onFailure(_ => failedAt.put(failureKey, clock()))
    }
  }
}
