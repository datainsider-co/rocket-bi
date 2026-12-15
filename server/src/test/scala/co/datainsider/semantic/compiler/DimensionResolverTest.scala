package co.datainsider.semantic.compiler

import co.datainsider.bi.domain.query.{TableField, TableView}
import co.datainsider.bi.domain.{FieldPair, Relationship, RelationshipInfo}
import co.datainsider.bi.util.Serializer
import org.scalatest.FunSuite

class DimensionResolverTest extends FunSuite {
  private val db = "db"

  private def rel(from: String, to: String, cardinality: Option[String]): Relationship =
    Relationship(
      TableView(db, from),
      TableView(db, to),
      Seq(FieldPair(TableField(db, from, "id", "Int32"), TableField(db, to, "id", "Int32"))),
      cardinality
    )

  private def info(rels: Relationship*): RelationshipInfo =
    RelationshipInfo(rels.flatMap(r => Seq(r.firstView, r.secondView)).distinct, rels)

  private def tables(names: String*): Set[(String, String)] = names.map((db, _)).toSet

  test("many_to_one edges are followed transitively") {
    val result = DimensionResolver.reachableTables(
      (db, "orders"),
      info(rel("orders", "customers", Some("many_to_one")), rel("customers", "regions", Some("many_to_one")))
    )
    assert(result == tables("orders", "customers", "regions"))
  }

  test("one_to_many is read in reverse") {
    val result = DimensionResolver.reachableTables(
      (db, "orders"),
      info(rel("customers", "orders", Some("one_to_many")))
    )
    assert(result == tables("orders", "customers"))
  }

  test("one_to_many going away from the base table is not reachable") {
    val result = DimensionResolver.reachableTables(
      (db, "orders"),
      info(rel("orders", "items", Some("one_to_many")), rel("regions", "orders", Some("many_to_one")))
    )
    assert(result == tables("orders"))
  }

  test("one_to_one is followed in both directions") {
    val forward = DimensionResolver.reachableTables((db, "a"), info(rel("a", "b", Some("one_to_one"))))
    val backward = DimensionResolver.reachableTables((db, "b"), info(rel("a", "b", Some("one_to_one"))))
    assert(forward == tables("a", "b"))
    assert(backward == tables("a", "b"))
  }

  test("edges without cardinality or many_to_many are ignored") {
    val result = DimensionResolver.reachableTables(
      (db, "orders"),
      info(rel("orders", "a", None), rel("orders", "b", Some("many_to_many")), rel("orders", "c", Some("bogus")))
    )
    assert(result == tables("orders"))
  }

  test("cycles terminate") {
    val result = DimensionResolver.reachableTables(
      (db, "a"),
      info(rel("a", "b", Some("many_to_one")), rel("b", "a", Some("many_to_one")), rel("b", "c", Some("one_to_one")))
    )
    assert(result == tables("a", "b", "c"))
  }

  test("RelationshipInfo json written before cardinality existed still deserializes") {
    val oldJson =
      """{"views":[{"class_name":"table_view","db_name":"db","tbl_name":"a"},{"class_name":"table_view","db_name":"db","tbl_name":"b"}],
        |"relationships":[{"first_view":{"class_name":"table_view","db_name":"db","tbl_name":"a"},
        |"second_view":{"class_name":"table_view","db_name":"db","tbl_name":"b"},
        |"field_pairs":[{"first_field":{"class_name":"table_field","db_name":"db","tbl_name":"a","field_name":"id","field_type":"Int32"},
        |"second_field":{"class_name":"table_field","db_name":"db","tbl_name":"b","field_name":"id","field_type":"Int32"}}]}],
        |"extra_data":{}}""".stripMargin
    val parsed = Serializer.fromJson[RelationshipInfo](oldJson)
    assert(parsed.relationships.head.cardinality.isEmpty)
    assert(DimensionResolver.reachableTables((db, "a"), parsed) == tables("a"))
  }

  test("cardinality survives a json round trip") {
    val original = info(rel("a", "b", Some("many_to_one")))
    val parsed = Serializer.fromJson[RelationshipInfo](Serializer.toJson(original))
    assert(parsed.relationships.head.cardinality.contains("many_to_one"))
  }
}
