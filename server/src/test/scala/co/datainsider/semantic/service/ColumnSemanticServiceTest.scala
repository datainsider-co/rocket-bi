package co.datainsider.semantic.service

import co.datainsider.common.client.exception.BadRequestError
import co.datainsider.schema.domain.TableSchema
import co.datainsider.schema.domain.column.StringColumn
import co.datainsider.semantic.controller.request.ColumnSemanticInput
import com.twitter.util.{Await, Future}
import org.scalatest.FunSuite

class ColumnSemanticServiceTest extends FunSuite {
  private val org = 1L

  private val orders = TableSchema("orders", "sales", org, "Orders", Seq(StringColumn("status", "Status"), StringColumn("note", "Note")))

  private def fixture() = {
    val repo = new InMemoryColumnSemanticRepository
    (repo, new ColumnSemanticServiceImpl(repo, new InMemorySchemaLookup(Seq(orders)), () => 5000L))
  }

  private def input(column: String = "status", db: String = "sales", tbl: String = "orders") =
    ColumnSemanticInput(db, tbl, column)

  private def failure(f: Future[_]): Throwable = intercept[Throwable](Await.result(f))

  test("update trims text, drops empty synonyms and stamps the caller") {
    val (repo, svc) = fixture()
    val saved = Await.result(
      svc.update(
        org,
        "admin",
        Seq(input().copy(displayName = Some("  State "), description = Some("   "), synonyms = Seq(" tình trạng ", "", "  ", "tình trạng", "trạng thái")))
      )
    )

    val expected = saved.head
    assert(expected.displayName.contains("State"))
    assert(expected.description.isEmpty)
    assert(expected.synonyms == Seq("tình trạng", "trạng thái"))
    assert(expected.updatedBy == "admin" && expected.updatedAt == 5000L && expected.orgId == org)
    assert(Await.result(repo.list(org, "sales", None)) == saved)
  }

  test("an unknown database, table or column is a 400 and nothing is stored") {
    val (repo, svc) = fixture()
    Seq(input(db = "nowhere"), input(tbl = "nothing"), input(column = "ghost")).foreach { bad =>
      assert(failure(svc.update(org, "admin", Seq(input("note"), bad))).isInstanceOf[BadRequestError])
    }
    assert(failure(svc.update(org, "admin", Seq(input(column = " ")))).isInstanceOf[BadRequestError])
    assert(Await.result(repo.list(org, "sales", None)).isEmpty)
  }

  test("a column listed twice keeps the last entry") {
    val (_, svc) = fixture()
    val saved = Await.result(svc.update(org, "admin", Seq(input().copy(hidden = false), input().copy(hidden = true))))
    assert(saved.size == 1 && saved.head.hidden)
  }

  test("list needs a database name") {
    val (_, svc) = fixture()
    assert(failure(svc.list(org, " ", None)).isInstanceOf[BadRequestError])
  }
}
