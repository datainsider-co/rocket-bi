package co.datainsider.semantic.compiler

import co.datainsider.bi.domain.query.TableView
import co.datainsider.bi.domain.RelationshipInfo

import scala.collection.mutable

case class DimensionRef(dbName: String, tblName: String, column: String)

object DimensionResolver {
  private type Table = (String, String)

  /**
    * Tables a metric on `base` may take dimensions from: the base table itself plus every table reached by
    * following many_to_one edges (one_to_many read backwards) and one_to_one edges in both directions.
    * Edges without cardinality, many_to_many edges and non-table views are ignored.
    */
  def reachableTables(base: Table, info: RelationshipInfo): Set[Table] = {
    val next: Map[Table, Seq[Table]] = info.relationships
      .flatMap { rel =>
        (rel.firstView, rel.secondView, rel.cardinality) match {
          case (first: TableView, second: TableView, Some(cardinality)) =>
            val from = (first.dbName, first.tblName)
            val to = (second.dbName, second.tblName)
            cardinality match {
              case "many_to_one" => Seq(from -> to)
              case "one_to_many" => Seq(to -> from)
              case "one_to_one"  => Seq(from -> to, to -> from)
              case _             => Seq.empty
            }
          case _ => Seq.empty
        }
      }
      .groupBy(_._1)
      .map { case (from, edges) => from -> edges.map(_._2) }

    val visited = mutable.Set[Table](base)
    val queue = mutable.Queue[Table](base)
    while (queue.nonEmpty) {
      next.getOrElse(queue.dequeue(), Seq.empty).foreach { table =>
        if (visited.add(table)) queue.enqueue(table)
      }
    }
    visited.toSet
  }
}
