package co.datainsider.semantic.service

import co.datainsider.bi.domain.query.{Field, TableField}
import co.datainsider.bi.domain.{FieldPair, Relationship, RelationshipInfo}
import co.datainsider.common.client.exception.BadRequestError
import co.datainsider.semantic.domain.Cardinalities

/** Writes cardinalities into existing relationships; never adds or drops one. */
object CardinalityMerger {

  def merge(existing: RelationshipInfo, updates: Seq[Relationship]): RelationshipInfo = {
    updates.foreach { update =>
      val cardinality = update.cardinality.getOrElse(throw BadRequestError("cardinality is required"))
      if (!Cardinalities.All.contains(cardinality)) {
        throw BadRequestError(s"unsupported cardinality '$cardinality'")
      }
      if (!existing.relationships.exists(sameRelationship(_, update))) {
        throw BadRequestError(
          s"relationship ${describe(update.firstView)} - ${describe(update.secondView)} not found among the global relationships"
        )
      }
    }
    val merged = existing.relationships.map { rel =>
      updates.find(sameRelationship(rel, _)).map(u => rel.copy(cardinality = u.cardinality)).getOrElse(rel)
    }
    existing.copy(relationships = merged)
  }

  /**
    * Relationships saved without a cardinality keep the one stored for the same relationship, so clients that do not
    * know the field cannot wipe it. A cardinality is changed only by sending one.
    */
  def keepStored(stored: RelationshipInfo, incoming: RelationshipInfo): RelationshipInfo = {
    val kept = incoming.relationships.map {
      case rel if rel.cardinality.isEmpty =>
        stored.relationships.find(sameRelationship(_, rel)).fold(rel)(s => rel.copy(cardinality = s.cardinality))
      case rel => rel
    }
    incoming.copy(relationships = kept)
  }

  // Field types are ignored: clients may send the type differently from how the relationship was saved.
  def sameRelationship(a: Relationship, b: Relationship): Boolean =
    a.firstView == b.firstView && a.secondView == b.secondView && pairKeys(a.fieldPairs) == pairKeys(b.fieldPairs)

  private def pairKeys(pairs: Seq[FieldPair]): Set[(Any, Any)] =
    pairs.map(p => (fieldKey(p.firstField), fieldKey(p.secondField))).toSet

  private def fieldKey(field: Field): Any = field match {
    case f: TableField => (f.dbName, f.tblName, f.fieldName)
    case other         => other
  }

  private def describe(view: Any): String = view.toString
}
