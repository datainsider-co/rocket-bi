package co.datainsider.semantic.scan

import co.datainsider.bi.client.JdbcClient
import co.datainsider.bi.domain.query.{TableField, TableView}
import co.datainsider.bi.domain.{FieldPair, Relationship, RelationshipInfo}
import co.datainsider.bi.module.{TestBIClientModule, TestCommonModule, TestContainerModule, TestModule}
import co.datainsider.bi.repository.SchemaManager
import co.datainsider.bi.service.RelationshipService
import co.datainsider.bi.util.Implicits.FutureEnhance
import co.datainsider.caas.user_profile.module.MockCaasClientModule
import com.google.inject.name.Names
import com.twitter.inject.app.TestInjector
import com.twitter.inject.{Injector, IntegrationTest}

class CardinalityInferrerTest extends IntegrationTest {
  override protected def injector: Injector =
    TestInjector(TestModule, MockCaasClientModule, TestBIClientModule, TestContainerModule, TestCommonModule)
      .newInstance()

  private val orgId = 8106L
  private val db = "cardinality_inferrer_test"

  private lazy val clickhouse: JdbcClient = injector.instance[JdbcClient](Names.named("clickhouse"))
  private lazy val relationshipService = injector.instance[RelationshipService]
  private lazy val inferrer = injector.instance[CardinalityInferrer]

  override def beforeAll(): Unit = {
    await(injector.instance[SchemaManager].ensureSchema())
    Seq(
      s"create database if not exists $db",
      s"create table $db.orders (order_id UInt32, customer_id UInt32) engine = MergeTree() order by order_id",
      s"insert into $db.orders values (1, 1), (2, 1), (3, 2)",
      s"create table $db.customers (customer_id UInt32) engine = MergeTree() order by customer_id",
      s"insert into $db.customers values (1), (2)",
      s"create table $db.profiles (customer_id UInt32) engine = MergeTree() order by customer_id",
      s"insert into $db.profiles values (1), (2)"
    ).foreach(sql => clickhouse.executeUpdate(sql))
  }

  override def afterAll(): Unit = {
    await(relationshipService.deleteGlobal(orgId))
    clickhouse.executeUpdate(s"drop database if exists $db")
  }

  private def rel(first: String, second: String, cardinality: Option[String] = None): Relationship =
    Relationship(
      TableView(db, first),
      TableView(db, second),
      Seq(FieldPair(TableField(db, first, "customer_id", "UInt32"), TableField(db, second, "customer_id", "UInt32"))),
      cardinality
    )

  private def save(relationships: Seq[Relationship]): Unit = {
    val info = RelationshipInfo(relationships.flatMap(r => Seq(r.firstView, r.secondView)).distinct, relationships)
    await(relationshipService.deleteGlobal(orgId))
    await(relationshipService.createOrUpdateGlobal(orgId, info))
  }

  test("CardinalityRules covers the four combinations") {
    assert(CardinalityRules.decide(firstUnique = false, secondUnique = true) == "many_to_one")
    assert(CardinalityRules.decide(firstUnique = true, secondUnique = false) == "one_to_many")
    assert(CardinalityRules.decide(firstUnique = true, secondUnique = true) == "one_to_one")
    assert(CardinalityRules.decide(firstUnique = false, secondUnique = false) == "many_to_many")
  }

  test("fills empty cardinalities from key uniqueness and keeps admin-set values") {
    save(
      Seq(
        rel("orders", "customers"),
        rel("customers", "profiles"),
        rel("customers", "orders"),
        rel("orders", "customers", Some("many_to_many"))
      )
    )

    assert(await(inferrer.infer(orgId)) == 3)

    val result = await(relationshipService.getGlobal(orgId)).relationships
    assert(result.size == 4)
    assert(result.map(_.cardinality) == Seq(
      Some("many_to_one"),
      Some("one_to_one"),
      Some("one_to_many"),
      Some("many_to_many")
    ))
  }

  test("a relationship whose table is missing is skipped, others still filled") {
    save(Seq(rel("orders", "missing_table"), rel("orders", "customers")))

    assert(await(inferrer.infer(orgId)) == 1)

    val result = await(relationshipService.getGlobal(orgId)).relationships
    assert(result.map(_.cardinality) == Seq(None, Some("many_to_one")))
  }
}
