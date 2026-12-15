package co.datainsider.bi.controller

import co.datainsider.bi.TestServer
import co.datainsider.bi.domain.query.{TableField, TableView}
import co.datainsider.bi.domain.request.UpdateRelationshipRequest
import co.datainsider.bi.domain.{FieldPair, Relationship, RelationshipInfo}
import co.datainsider.bi.service.RelationshipService
import com.twitter.util.Await
import com.twitter.finagle.http.Status
import com.twitter.finatra.http.EmbeddedHttpServer
import com.twitter.inject.server.FeatureTest
import co.datainsider.common.client.util.JsonParser

class RelationshipControllerTest extends FeatureTest {
  override val server = new EmbeddedHttpServer(new TestServer)

  val dashboardId: Long = 1

  test("test create global relationship") {
    val request = UpdateRelationshipRequest(
      views = Seq(
        TableView("sales", "orders"),
        TableView("sales", "customers"),
        TableView("sales", "products")
      ),
      relationships = Seq(
        Relationship(
          firstView = TableView("sales", "orders"),
          secondView = TableView("sales", "customers"),
          fieldPairs = Seq(
            FieldPair(TableField("sales", "orders", "oid", "string"), TableField("sales", "customers", "cid", "string"))
          )
        ),
        Relationship(
          firstView = TableView("sales", "orders"),
          secondView = TableView("sales", "products"),
          fieldPairs = Seq(
            FieldPair(TableField("sales", "orders", "oid", "string"), TableField("sales", "products", "pid", "string"))
          )
        )
      ),
      extraData = Map(
        "positions" -> "some position data"
      )
    )

    val r = server.httpPost(
      path = "/relationships/global",
      postBody = JsonParser.toJson(request),
      andExpect = Status.Ok
    )

    assert(r.contentString.nonEmpty)
  }

  test("test get global relationship") {
    val r = server.httpGet(
      path = "/relationships/global",
      andExpect = Status.Ok
    )

    assert(r.contentString.nonEmpty)
  }

  test("test delete global relationship") {
    val r = server.httpDelete(
      path = "/relationships/global",
      andExpect = Status.Ok
    )

    assert(r.contentString.nonEmpty)
  }

  test("saving global relationships without cardinality keeps the stored cardinality") {
    val relationshipService = injector.instance[RelationshipService]
    val orgId = 1L
    val original = Await.result(relationshipService.getGlobal(orgId))
    val customers = Relationship(
      firstView = TableView("sales", "orders"),
      secondView = TableView("sales", "customers"),
      fieldPairs = Seq(
        FieldPair(TableField("sales", "orders", "cid", "string"), TableField("sales", "customers", "cid", "string"))
      )
    )
    val products = Relationship(
      firstView = TableView("sales", "orders"),
      secondView = TableView("sales", "products"),
      fieldPairs = Seq(
        FieldPair(TableField("sales", "orders", "pid", "string"), TableField("sales", "products", "pid", "string"))
      )
    )
    val views = Seq(customers.firstView, customers.secondView, products.secondView)
    try {
      Await.result(
        relationshipService.createOrUpdateGlobal(
          orgId,
          RelationshipInfo(views, Seq(customers.copy(cardinality = Some("many_to_one")), products))
        )
      )
      // An old client writes only first_view, second_view and field_pairs, with field types spelled differently.
      val oldClientCustomers = customers.copy(fieldPairs = Seq(
        FieldPair(TableField("sales", "orders", "cid", "String"), TableField("sales", "customers", "cid", "String"))
      ))
      val request = UpdateRelationshipRequest(views = views, relationships = Seq(oldClientCustomers, products))
      server.httpPost("/relationships/global", postBody = JsonParser.toJson(request), andExpect = Status.Ok)

      val saved = Await.result(relationshipService.getGlobal(orgId)).relationships
      assert(saved.map(r => r.secondView -> r.cardinality).toMap == Map(
        TableView("sales", "customers") -> Some("many_to_one"),
        TableView("sales", "products") -> None
      ))
    } finally Await.result(relationshipService.createOrUpdateGlobal(orgId, original))
  }

  test("test create dashboard relationship") {
    val request = UpdateRelationshipRequest(
      views = Seq(
        TableView("sales", "orders"),
        TableView("sales", "customers"),
        TableView("sales", "products")
      ),
      relationships = Seq(
        Relationship(
          firstView = TableView("sales", "orders"),
          secondView = TableView("sales", "customers"),
          fieldPairs = Seq(
            FieldPair(TableField("sales", "orders", "oid", "string"), TableField("sales", "customers", "cid", "string"))
          )
        ),
        Relationship(
          firstView = TableView("sales", "orders"),
          secondView = TableView("sales", "products"),
          fieldPairs = Seq(
            FieldPair(TableField("sales", "orders", "oid", "string"), TableField("sales", "products", "pid", "string"))
          )
        )
      ),
      extraData = Map(
        "positions" -> Map("first_table" -> 2, "second_table" -> 3)
      )
    )

    val r = server.httpPost(
      path = s"/relationships/$dashboardId",
      postBody = JsonParser.toJson(request),
      andExpect = Status.Ok
    )

    assert(r.contentString.nonEmpty)
  }

  test("test get dashboard relationship") {
    val r = server.httpGet(
      path = s"/relationships/$dashboardId"
    )

    assert(r.contentString.nonEmpty)
  }

  test("test delete dashboard relationship") {
    val r = server.httpDelete(
      path = s"/relationships/$dashboardId",
      andExpect = Status.Ok
    )

    assert(r.contentString.nonEmpty)
  }

}
