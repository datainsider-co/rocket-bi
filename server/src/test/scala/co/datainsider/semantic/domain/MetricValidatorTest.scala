package co.datainsider.semantic.domain

import co.datainsider.bi.domain.query.{Equal, Like, TableField}
import co.datainsider.bi.util.Serializer
import org.scalatest.FunSuite

class MetricValidatorTest extends FunSuite {
  private val noResolve: Long => Option[MetricDefinition] = _ => None

  private def simple(
      aggregation: String = "SUM",
      filters: Seq[co.datainsider.bi.domain.query.Condition] = Seq.empty,
      measure: MeasureExpr = ColumnRef("amount")
  ) = SimpleDefinition("sales", "orders", measure, aggregation, filters, Some("created_at"))

  test("validateName accepts snake_case and rejects others") {
    assert(MetricValidator.validateName("doanh_thu") == Right(()))
    assert(MetricValidator.validateName("Doanh Thu").isLeft)
    assert(MetricValidator.validateName("1abc").isLeft)
  }

  test("rejects unknown aggregation") {
    val r = MetricValidator.validate(simple(aggregation = "MEDIAN"), noResolve)
    assert(r.left.exists(_.contains("aggregation")))
  }

  test("rejects filter on another table") {
    val f = Equal(TableField("sales", "customers", "region", "string"), "north")
    val r = MetricValidator.validate(simple(filters = Seq(f)), noResolve)
    assert(r.left.exists(_.contains("base table")))
  }

  test("rejects Like filter") {
    val f = Like(TableField("sales", "orders", "region", "string"), "no%")
    val r = MetricValidator.validate(simple(filters = Seq(f)), noResolve)
    assert(r.left.exists(_.contains("filter")))
  }

  test("accepts valid simple with base-table filter") {
    val f = Equal(TableField("sales", "orders", "region", "string"), "north")
    assert(MetricValidator.validate(simple(filters = Seq(f)), noResolve) == Right(()))
  }

  test("ratio requires simple numerator and denominator") {
    val ratio = RatioDefinition(1L, 2L)
    val bad: Long => Option[MetricDefinition] = {
      case 1L => Some(RatioDefinition(3L, 4L))
      case 2L => Some(simple())
      case _  => None
    }
    assert(MetricValidator.validate(ratio, bad).left.exists(_.contains("simple")))
    val good: Long => Option[MetricDefinition] = _ => Some(simple())
    assert(MetricValidator.validate(ratio, good) == Right(()))
  }

  test("definitions survive a JSON round trip") {
    val s: MetricDefinition = simple(measure = BinaryOp("-", ColumnRef("amount"), ColumnRef("discount")))
    assert(Serializer.fromJson[MetricDefinition](Serializer.toJson(s)) == s)
    val r: MetricDefinition = RatioDefinition(1L, 2L)
    assert(Serializer.fromJson[MetricDefinition](Serializer.toJson(r)) == r)
  }

  test("rejects column names the SQL renderer cannot write: measure, filter and time field") {
    val vn = "doanh số"
    assert(MetricValidator.validate(simple(measure = ColumnRef(vn)), noResolve).left.exists(_.contains(vn)))
    assert(
      MetricValidator.validate(simple(measure = BinaryOp("-", ColumnRef("amount"), ColumnRef("giảm_giá"))), noResolve).isLeft
    )
    val f = Equal(TableField("sales", "orders", "trạng thái", "string"), "x")
    assert(MetricValidator.validate(simple(filters = Seq(f)), noResolve).left.exists(_.contains("trạng thái")))
    val dated = simple().copy(timeField = Some("ngày tạo"))
    assert(MetricValidator.validate(dated, noResolve).left.exists(_.contains("ngày tạo")))
    assert(MetricValidator.validate(simple(measure = ColumnRef("1amount")), noResolve).isLeft)
    assert(MetricValidator.validate(simple(measure = ColumnRef("_Amount_2")), noResolve).isRight)
  }
}
