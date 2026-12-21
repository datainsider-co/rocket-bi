package co.datainsider.bi.service

import co.datainsider.bi.domain.{Directory, DirectoryType}
import co.datainsider.bi.domain.response.PaginationResponse

/** Picks the dashboards a search returns from those a user owns and those shared with them. */
object DashboardSearch {

  /** Dashboards not removed whose name contains `keyword` (case ignored), last updated first, without duplicates. */
  def select(
      owned: Seq[Directory],
      shared: Seq[Directory],
      keyword: String,
      from: Int,
      size: Int
  ): PaginationResponse[Directory] = {
    val needle = keyword.trim.toLowerCase
    val found = (owned ++ shared)
      .filter(d => d.directoryType == DirectoryType.Dashboard && !d.isRemoved)
      .filter(_.name.toLowerCase.contains(needle))
      .groupBy(_.id)
      .values
      .map(_.head)
      .toSeq
      .sortBy(d => (-d.updatedDate.getOrElse(d.createdDate), d.id))
    PaginationResponse(found.slice(from, from + size).toArray, found.size)
  }
}
