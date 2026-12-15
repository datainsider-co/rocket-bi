package co.datainsider.semantic.scan

import co.datainsider.bi.domain.{Dashboard, Order}
import co.datainsider.bi.domain.chart._
import co.datainsider.bi.domain.query._
import co.datainsider.schema.domain.TableSchema
import co.datainsider.schema.domain.column.{DateColumn, DateTimeColumn, DoubleColumn, StringColumn}
import co.datainsider.semantic.domain.{BinaryOp, ColumnRef, MetricSources, SimpleDefinition}
import org.scalatest.FunSuite

/** A value Jackson cannot serialize: its getter throws. */
class ExplodingValue {
  def getBoom: String = throw new IllegalStateException("boom")
}

class WidgetMetricHarvesterTest extends FunSuite {
  private val org = 1L

  private val orders = TableSchema(
    "orders",
    "sales",
    org,
    "Orders",
    Seq(
      DoubleColumn("amount", "Amount"),
      DoubleColumn("discount", "Discount"),
      StringColumn("status", "Status"),
      DateTimeColumn("created_at", "Created at")
    )
  )
  private val customers = TableSchema("customers", "sales", org, "Customers", Seq(StringColumn("region", "Region")))
  private val tables = Map(("sales", "orders") -> orders, ("sales", "customers") -> customers)

  private def ordersField(name: String, fieldType: String = "double") = TableField("sales", "orders", name, fieldType)
  private val amount = ordersField("amount")
  private val status = ordersField("status", "string")
  private val createdAt = ordersField("created_at", "datetime")
  private val region = TableField("sales", "customers", "region", "string")

  private def chart(id: Long, label: String, function: Function, filters: Array[Condition] = Array.empty): Chart =
    Chart(id, s"widget $id", "", NumberChartSetting(TableColumn(label, function), filters = filters))

  private def dashboard(id: Long, widgets: Widget*): Dashboard =
    Dashboard(org, id, s"dashboard $id", "admin", "admin", widgets = Some(widgets.toArray))

  private val notCancelled = NotEqual(status, "cancelled")

  private val sumAmountPlain = chart(1, "Revenue", Sum(amount))
  private val sumAmountFiltered =
    chart(2, "Revenue", Sum(amount), Array(And(Array(notCancelled, Equal(region, "north")))))
  private val sumAmountDated =
    chart(3, "Total amount", Sum(amount), Array(GreaterThan(createdAt, "2024-01-01")))
  private val net =
    chart(4, "Net", Sum(CalculatedField("amount - discount", "sales", "orders", "net", "double")))
  private val sumIf =
    chart(5, "Paid", Sum(ExpressionField("sumIf(amount, x)", "sales", "orders", "paid", "double")))
  private val exploding = Chart(
    6,
    "exploding",
    "",
    NumberChartSetting(TableColumn("Boom", Sum(amount)), options = Map("bad" -> new ExplodingValue))
  )
  private val missingField = chart(7, "Broken", Sum(null))
  private val metric = chart(8, "Metric", MetricFunction(42, "revenue"))
  private val twoFilters = chart(
    9,
    "Discount",
    Sum(ordersField("discount")),
    Array(Equal(status, "paid"), Equal(status, "shipped"))
  )

  private val dashboards = Seq(
    dashboard(100, sumAmountPlain, sumAmountFiltered, exploding, metric),
    dashboard(200, sumAmountDated, net, sumIf, missingField, twoFilters)
  )

  private lazy val candidates = WidgetMetricHarvester.harvest(dashboards, tables)

  private def plain(measure: co.datainsider.semantic.domain.MeasureExpr, filters: Seq[Condition] = Seq.empty) =
    SimpleDefinition("sales", "orders", measure, "SUM", filters, Some("created_at"))

  test("groups widgets by definition, ignores date and other-table filters, sorts by widget count") {
    assert(candidates.size == 3)
    val first = candidates.head
    assert(first.definition == plain(ColumnRef("amount")))
    assert(first.evidence.widgetCount == 2)
    assert(first.evidence.widgetIds.toSet == Set(1L, 3L))
    assert(first.evidence.dashboardIds.toSet == Set(100L, 200L))
    assert(first.evidence.measure.isEmpty)
    assert(first.source == MetricSources.ScanWidget)
    assert(first.suggestedName == "sum_orders_amount")

    val filtered = candidates.find(_.definition.filters.nonEmpty).get
    assert(filtered.definition.filters == Seq(notCancelled))
    assert(filtered.evidence.widgetCount == 1)
    assert(filtered.evidence.widgetIds == Seq(2L))
    assert(CandidateKey.of(filtered.definition) != CandidateKey.of(first.definition))
  }

  test("parses calculated field expressions into the measure") {
    val calc = candidates.find(_.definition.measure.isInstanceOf[BinaryOp]).get
    assert(calc.definition.measure == BinaryOp("-", ColumnRef("amount"), ColumnRef("discount")))
    assert(calc.suggestedName == "sum_orders_amount_discount")
    assert(calc.displayName == "Net")
  }

  test("skips unparseable expressions, broken widgets, metric functions and OR-ed filters") {
    val widgetIds = candidates.flatMap(_.evidence.widgetIds).toSet
    assert(widgetIds == Set(1L, 2L, 3L, 4L))
    assert(!candidates.exists(_.definition.measure == ColumnRef("discount")))
  }

  test("harvestWithStats counts charts with aggregates that yield no candidate") {
    val (withStats, skipped) = WidgetMetricHarvester.harvestWithStats(dashboards, tables)
    assert(withStats == candidates)
    // 5: sumIf expression, 6: unserializable setting, 7: aggregate without field, 9: OR-ed filters.
    // 8 (metric function) has no aggregate to harvest, so it is not counted.
    assert(skipped == 4)
  }

  test("time field and display name") {
    assert(candidates.forall(_.definition.timeField.contains("created_at")))
    val first = candidates.head
    // "Revenue" (1 widget) vs "Total amount" (1 widget): ties are broken alphabetically
    assert(first.displayName == "Revenue")
    val more = WidgetMetricHarvester.harvest(
      Seq(dashboard(1, sumAmountPlain, sumAmountDated, chart(10, "Total amount", Sum(amount)))),
      tables
    )
    assert(more.head.displayName == "Total amount")
  }

  test("time field is the most used date column, else the only one, else none") {
    val shipped = ordersField("shipped_at", "date")
    val twoDates = orders.copy(columns = orders.columns :+ DateColumn("shipped_at", "Shipped at"))
    val twoDateTables = Map(("sales", "orders") -> twoDates)
    val byGroup = Chart(
      20,
      "by ship date",
      "",
      SeriesChartSetting(TableColumn("Day", GroupBy(shipped)), Array(TableColumn("Revenue", Sum(amount))))
    )
    val grouped = WidgetMetricHarvester.harvest(Seq(dashboard(1, byGroup, sumAmountPlain)), twoDateTables)
    assert(grouped.map(_.definition.timeField) == Seq(Some("shipped_at")))

    val ungrouped = WidgetMetricHarvester.harvest(Seq(dashboard(1, sumAmountPlain)), twoDateTables)
    assert(ungrouped.map(_.definition.timeField) == Seq(None))
  }

  test("drops a candidate whose base-table filter is not allowed") {
    val like = chart(30, "Like", Sum(amount), Array(And(Array(notCancelled, Like(status, "pa%")))))
    assert(WidgetMetricHarvester.harvest(Seq(dashboard(1, like)), tables).isEmpty)
  }

  test("drops a candidate whose base table is unknown") {
    val unknown = chart(31, "Other", Sum(TableField("sales", "returns", "amount", "double")))
    assert(WidgetMetricHarvester.harvest(Seq(dashboard(1, unknown)), tables).isEmpty)
  }

  test("CandidateKey ignores And order, nesting and name case") {
    val a = Equal(status, "paid")
    val b = GreaterThan(ordersField("amount"), "10")
    def key(filters: Seq[Condition]) =
      CandidateKey.of(SimpleDefinition("sales", "orders", ColumnRef("amount"), "SUM", filters, None))
    assert(key(Seq(And(Array(a, b)))) == key(Seq(And(Array(b, a)))))
    assert(key(Seq(And(Array(a, b)))) == key(Seq(And(Array(a, And(Array(b)))))))
    assert(key(Seq(a, b)) == key(Seq(And(Array(b, a)))))
    val upper = CandidateKey.of(
      SimpleDefinition("Sales", "Orders", ColumnRef("Amount"), "SUM", Seq(Equal(TableField("Sales", "Orders", "Status", "string"), "paid")), None)
    )
    assert(upper == key(Seq(a)))
    assert(key(Seq(a)) != key(Seq(b)))
  }

  test("MetricNames.suggest builds a valid name") {
    val d = SimpleDefinition("sales", "Order Items", BinaryOp("*", ColumnRef("Qty"), ColumnRef("qty")), "COUNT_DISTINCT", Nil, None)
    assert(MetricNames.suggest(d) == "count_distinct_order_items_qty")
    val long = SimpleDefinition("sales", "t" * 80, ColumnRef("amount"), "SUM", Nil, None)
    assert(MetricNames.suggest(long).length == 63)
  }

  test("MetricNames.suggest strips Vietnamese diacritics like measure names do") {
    val d = SimpleDefinition("sales", "bảng_doanh_thu", ColumnRef("số_đơn"), "SUM", Nil, None)
    val name = MetricNames.suggest(d)
    assert(name.contains("bang_doanh_thu"))
    assert(name == "sum_bang_doanh_thu_so_don")
    assert(MetricNames.normalize("Đơn Hàng") == Some("don_hang"))
    assert(MetricNames.normalize("___").isEmpty)
  }

  private val discount = ordersField("discount")
  private val sumDiscount = TableColumn("Discount", Sum(discount))
  private def harvestOne(widget: Widget) = WidgetMetricHarvester.harvest(Seq(dashboard(1, widget)), tables)
  private def measures(candidates: Seq[ScanCandidate]) =
    candidates.map(c => (c.definition.aggregation, c.definition.measure))

  test("skips an aggregate with a scalar function") {
    val widget = Chart(
      40,
      "scalar",
      "",
      TableChartSetting(Array(TableColumn("Year amount", Sum(amount, Some(ToYear()))), sumDiscount))
    )
    assert(measures(harvestOne(widget)) == Seq(("SUM", ColumnRef("discount"))))
  }

  test("does not harvest aggregates in sorts") {
    val widget = Chart(
      41,
      "sorted",
      "",
      TableChartSetting(
        Array(TableColumn("Status", GroupBy(status)), sumDiscount),
        sorts = Array(OrderBy(Sum(amount), Order.DESC))
      )
    )
    assert(measures(harvestOne(widget)) == Seq(("SUM", ColumnRef("discount"))))
  }

  test("does not harvest HAVING aggregates of a pivot") {
    val widget = Chart(
      42,
      "pivot",
      "",
      PivotTableSetting(
        rows = Array(TableColumn("Status", GroupBy(status))),
        columns = Array.empty,
        values = Array(TableColumn("Revenue", Sum(amount))),
        aggregateConditions = Array(AggregateGreaterThan(Count(ordersField("order_id", "string")), "5"))
      )
    )
    assert(measures(harvestOne(widget)) == Seq(("SUM", ColumnRef("amount"))))
  }

  test("does not harvest aggregates of nested views") {
    val view = SqlView(
      "paid_orders",
      ObjectQuery(
        functions = Seq(Sum(amount)),
        conditions = Seq(Equal(status, "paid")),
        queryViews = Seq(TableView("sales", "orders"))
      )
    )
    val table = Chart(43, "views", "", TableChartSetting(Array(sumDiscount), sqlViews = Array(view)))
    assert(measures(harvestOne(table)) == Seq(("SUM", ColumnRef("discount"))))
    val pivot = Chart(
      44,
      "pivot views",
      "",
      PivotTableSetting(Array.empty, Array.empty, Array(sumDiscount), views = Array(view), sqlViews = Array(view))
    )
    assert(measures(harvestOne(pivot)) == Seq(("SUM", ColumnRef("discount"))))
  }

  test("keeps a single Or filter whole") {
    val or = Or(Array(GreaterThan(createdAt, "2024-01-01"), Equal(status, "paid")))
    val candidates = harvestOne(chart(45, "Or", Sum(amount), Array(or)))
    assert(candidates.map(_.definition.filters) == Seq(Seq(or)))
  }

  test("harvests non-SUM aggregations") {
    val widget = Chart(
      46,
      "counts",
      "",
      TableChartSetting(
        Array(
          TableColumn("Customers", CountDistinct(ordersField("customer_id", "string"))),
          TableColumn("Average", Avg(amount))
        )
      )
    )
    val candidates = harvestOne(widget)
    assert(measures(candidates).toSet == Set(("COUNT_DISTINCT", ColumnRef("customer_id")), ("AVG", ColumnRef("amount"))))
    val distinct = candidates.find(_.definition.aggregation == "COUNT_DISTINCT").get
    assert(distinct.suggestedName == "count_distinct_orders_customer_id")
    assert(distinct.displayName == "Customers")
    assert(distinct.definition.timeField.contains("created_at"))
  }

  test("a widget on a column the renderer cannot write yields no candidate and is counted as skipped") {
    val vnOrders = orders.copy(columns = orders.columns ++ Seq(DoubleColumn("doanh số", "Doanh số")))
    val widget = chart(1, "Doanh số", Sum(ordersField("doanh số")))
    val (candidates, skipped) =
      WidgetMetricHarvester.harvestWithStats(Seq(dashboard(1, widget)), Map(("sales", "orders") -> vnOrders))
    assert(candidates.isEmpty)
    assert(skipped == 1)
  }

  test("a date column the renderer cannot write is never the time field") {
    val vnOrders = orders.copy(columns = Seq(DoubleColumn("amount", "Amount"), DateTimeColumn("ngày tạo", "Ngày tạo")))
    val widget = chart(1, "Revenue", Sum(amount), Array(GreaterThan(ordersField("ngày tạo", "datetime"), "2024-01-01")))
    val (candidates, skipped) =
      WidgetMetricHarvester.harvestWithStats(Seq(dashboard(1, widget)), Map(("sales", "orders") -> vnOrders))
    assert(skipped == 0)
    assert(candidates.map(_.definition.timeField) == Seq(None))
  }
}
