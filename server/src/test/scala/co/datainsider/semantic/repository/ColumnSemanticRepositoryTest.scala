package co.datainsider.semantic.repository

import co.datainsider.bi.module.{TestBIClientModule, TestCommonModule, TestContainerModule, TestModule}
import co.datainsider.bi.repository.SchemaManager
import co.datainsider.bi.util.Implicits.FutureEnhance
import co.datainsider.semantic.domain.ColumnSemantic
import com.twitter.inject.app.TestInjector
import com.twitter.inject.{Injector, IntegrationTest}

class ColumnSemanticRepositoryTest extends IntegrationTest {
  override protected def injector: Injector =
    TestInjector(TestModule, TestBIClientModule, TestContainerModule, TestCommonModule).newInstance()

  private val repo = injector.instance[ColumnSemanticRepository]

  override def beforeAll(): Unit = {
    await(injector.instance[SchemaManager].ensureSchema())
  }

  private val orgId = 9101L

  private def column(
      name: String,
      org: Long = orgId,
      db: String = "sales",
      tbl: String = "orders",
      displayName: Option[String] = Some("Amount"),
      synonyms: Seq[String] = Seq("revenue", "doanh thu"),
      hidden: Boolean = false,
      updatedAt: Long = 1000L
  ) =
    ColumnSemantic(org, db, tbl, name, displayName, Some("desc"), synonyms, hidden, "admin", updatedAt)

  test("upsert twice with the same key keeps one row holding the second values") {
    assert(repo.upsert(Seq(column("amount"))).syncGet())
    val second = column("amount", displayName = None, synonyms = Seq.empty, hidden = true, updatedAt = 2000L)
    assert(repo.upsert(Seq(second)).syncGet())

    assert(repo.list(orgId, "sales", Some("orders")).syncGet() == Seq(second))
  }

  test("synonyms round trip with non ascii text") {
    val item = column("note", synonyms = Seq("ghi chú", "mô tả"))
    repo.upsert(Seq(item)).syncGet()
    assert(repo.list(orgId, "sales", Some("orders")).syncGet().find(_.columnName == "note").contains(item))
  }

  test("list filters by database and table") {
    repo.upsert(Seq(column("id", tbl = "customers"), column("id", db = "ops", tbl = "tickets"))).syncGet()

    val inDb = repo.list(orgId, "sales", None).syncGet()
    assert(inDb.map(c => (c.tblName, c.columnName)).toSet == Set(("orders", "amount"), ("orders", "note"), ("customers", "id")))
    assert(repo.list(orgId, "sales", Some("customers")).syncGet().map(_.columnName) == Seq("id"))
    assert(repo.list(orgId, "ops", None).syncGet().map(_.tblName) == Seq("tickets"))
    assert(repo.list(orgId, "none", None).syncGet().isEmpty)
  }

  test("organizations do not see each other") {
    repo.upsert(Seq(column("amount", org = orgId + 1, displayName = Some("Other org")))).syncGet()

    assert(repo.list(orgId, "sales", Some("orders")).syncGet().forall(_.orgId == orgId))
    val other = repo.list(orgId + 1, "sales", Some("orders")).syncGet()
    assert(other.map(_.displayName) == Seq(Some("Other org")))
  }

  test("upsert of nothing succeeds") {
    assert(repo.upsert(Seq.empty).syncGet())
  }

  test("key columns compare exactly: names differing only in case or accents are different columns") {
    val tbl = "collation_check"
    val names = Seq("Amount", "amount", "so", "số", "sổ")
    assert(repo.upsert(names.map(n => column(n, tbl = tbl, displayName = Some(n)))).syncGet())
    val listed = repo.list(orgId, "sales", Some(tbl)).syncGet()
    assert(listed.map(c => c.columnName -> c.displayName).toSet == names.map(n => n -> Some(n)).toSet)
    assert(repo.list(orgId, "sales", Some("Collation_Check")).syncGet().isEmpty)
    assert(repo.list(orgId, "Sales", Some(tbl)).syncGet().isEmpty)
  }
}
