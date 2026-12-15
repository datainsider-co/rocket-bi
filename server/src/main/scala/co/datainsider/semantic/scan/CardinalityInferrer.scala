package co.datainsider.semantic.scan

import co.datainsider.bi.domain.query._
import co.datainsider.bi.domain.{Relationship, RelationshipInfo}
import co.datainsider.bi.service.{QueryExecutor, RelationshipService}
import com.twitter.inject.Logging
import com.twitter.util.Future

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

class CardinalityInfererImpl(relationshipService: RelationshipService, queryExecutor: QueryExecutor)
    extends CardinalityInferrer
    with Logging {

  override def infer(orgId: Long): Future[Int] = {
    relationshipService.getGlobal(orgId).flatMap { info =>
      Future.collect(info.relationships.map(inferOne(orgId, _))).flatMap { inferred =>
        val filled = inferred.zip(info.relationships).count { case (c, r) => c.isDefined && r.cardinality.isEmpty }
        if (filled == 0) Future.value(0)
        else {
          val updated = info.relationships.zip(inferred).map { case (r, c) => r.copy(cardinality = r.cardinality.orElse(c)) }
          relationshipService.createOrUpdateGlobal(orgId, info.copy(relationships = updated)).map(_ => filled)
        }
      }
    }
  }

  private def inferOne(orgId: Long, relationship: Relationship): Future[Option[String]] = {
    if (relationship.cardinality.isDefined) return Future.value(None)
    val views = (relationship.firstView, relationship.secondView)
    val first = relationship.fieldPairs.map(_.firstField)
    val second = relationship.fieldPairs.map(_.secondField)
    views match {
      case (v1: TableView, v2: TableView) if relationship.fieldPairs.nonEmpty =>
        isUnique(orgId, v1, first).join(isUnique(orgId, v2, second)).map {
          case (a, b) => Some(CardinalityRules.decide(a, b))
        }.rescue {
          case e: Throwable =>
            error(s"skip cardinality of ${v1.tblName} -> ${v2.tblName}: ${e.getMessage}")
            Future.value(None)
        }
      case _ => Future.value(None)
    }
  }

  /** A side is unique when no tuple of its key columns repeats. */
  private def isUnique(orgId: Long, view: TableView, columns: Seq[Field]): Future[Boolean] = {
    val query = ObjectQuery(
      functions = columns.map(c => GroupBy(c)) :+ Count(columns.head),
      aggregateConditions = Seq(AggregateGreaterThan(Count(columns.head), "1")),
      queryViews = Seq(view),
      limit = Some(Limit(0, 1))
    )
    queryExecutor.parseQuery(orgId, query).flatMap { sql =>
      info(s"cardinality uniqueness sql: $sql")
      queryExecutor.execute(orgId, sql, formatValues = false).map(_.records.isEmpty)
    }
  }
}
