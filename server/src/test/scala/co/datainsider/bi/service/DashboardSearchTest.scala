package co.datainsider.bi.service

import co.datainsider.bi.domain.{Directory, DirectoryType}
import org.scalatest.FunSuite


class DashboardSearchTest extends FunSuite {
  private def dashboard(id: Long, name: String, owner: String, updated: Long, removed: Boolean = false) =
    Directory(1, id, name, owner, owner, 0L, 0, removed, DirectoryType.Dashboard, Some(id), Some(updated))

  private val weekly = dashboard(1, "Doanh thu tuần", "a", updated = 10)
  private val stock = dashboard(2, "Kho", "a", updated = 20)
  private val oldRevenue = dashboard(3, "Doanh thu cũ", "a", updated = 30, removed = true)
  private val monthlyOfB = dashboard(4, "Doanh thu tháng", "b", updated = 40)
  private val folder = Directory(1, 5, "Doanh thu folder", "b", "b", 0L, 0, directoryType = DirectoryType.Directory)

  test("finds owned and shared dashboards by name, case ignored, last updated first, without removed ones") {
    val page = DashboardSearch.select(Seq(weekly, stock, oldRevenue), Seq(monthlyOfB, folder), "doanh THU", 0, 20)

    assert(page.data.map(_.id).toSeq == Seq(4, 1))
    assert(page.total == 2)
  }

  test("a user nothing is shared with and who owns no match finds nothing") {
    val page = DashboardSearch.select(Seq.empty, Seq.empty, "doanh thu", 0, 20)
    assert(page.data.isEmpty && page.total == 0)
  }

  test("a dashboard both owned and shared is returned once, and paging keeps the total") {
    val page = DashboardSearch.select(Seq(weekly, monthlyOfB), Seq(monthlyOfB), "doanh", 1, 1)

    assert(page.data.map(_.id).toSeq == Seq(1))
    assert(page.total == 2)
  }
}
