package co.datainsider.semantic.service

import co.datainsider.common.client.exception.BadRequestError
import co.datainsider.schema.domain.TableSchema
import co.datainsider.schema.domain.column.DoubleColumn
import co.datainsider.semantic.domain.{BinaryOp, ColumnRef}
import com.twitter.util.Await
import org.scalatest.FunSuite

class MeasureCheckServiceTest extends FunSuite {
  private val orders = TableSchema("orders", "sales", 1L, "Orders", Seq(DoubleColumn("amount", "Amount"), DoubleColumn("discount", "Discount")))
  private val service = new MeasureCheckServiceImpl(new InMemorySchemaLookup(Seq(orders)))

  private def check(table: String, expression: String) = Await.result(service.check(1L, "sales", table, expression))

  test("returns the tree of a valid formula") {
    assert(check("orders", "amount - discount") == BinaryOp("-", ColumnRef("amount"), ColumnRef("discount")))
  }

  test("rejects a column the table does not have, naming it") {
    val e = intercept[BadRequestError](check("orders", "amount - cost"))
    assert(e.getMessage.contains("cost"))
  }

  test("reports where the missing column is, not its table prefix or an earlier column") {
    def messageOf(expression: String) = intercept[BadRequestError](check("orders", expression)).getMessage
    assert(messageOf("amount - cost") == "column 'cost' not found in sales.orders at position 9")
    assert(messageOf("cost.amount * (1 - `cost`)") == "column 'cost' not found in sales.orders at position 19")
  }

  test("rejects a missing table, naming it") {
    val e = intercept[BadRequestError](check("nope", "amount"))
    assert(e.getMessage.contains("sales.nope"))
  }

  test("rejects a formula that does not parse, with its position") {
    val e = intercept[BadRequestError](check("orders", "amount -"))
    assert(e.getMessage.contains("at position 8"))
  }
}
