package co.datainsider.semantic.service

import co.datainsider.semantic.domain.ColumnSemantic
import co.datainsider.semantic.repository.ColumnSemanticRepository
import com.twitter.util.Future

import scala.collection.mutable

class InMemoryColumnSemanticRepository extends ColumnSemanticRepository {
  private val rows = mutable.LinkedHashMap.empty[(Long, String, String, String), ColumnSemantic]

  override def list(orgId: Long, dbName: String, tblName: Option[String]): Future[Seq[ColumnSemantic]] = synchronized {
    Future.value(
      rows.values
        .filter(c => c.orgId == orgId && c.dbName == dbName && tblName.forall(_ == c.tblName))
        .toSeq
        .sortBy(c => (c.tblName, c.columnName))
    )
  }

  override def upsert(items: Seq[ColumnSemantic]): Future[Boolean] = synchronized {
    items.foreach(c => rows((c.orgId, c.dbName, c.tblName, c.columnName)) = c)
    Future.True
  }
}
