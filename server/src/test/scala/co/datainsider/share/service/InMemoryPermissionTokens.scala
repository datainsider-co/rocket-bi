package co.datainsider.share.service

import co.datainsider.bi.domain.PermissionToken
import co.datainsider.share.repository.MysqlPermissionTokenManager
import com.twitter.util.Future

/** The real token service and its wildcard matching, with the tokens (id -> permissions) kept in memory. */
object InMemoryPermissionTokens {
  def apply(tokens: (String, Seq[String])*): PermissionTokenService = {
    val permissionsOf = tokens.toMap
    val manager = new MysqlPermissionTokenManager(null, "", "", "") {
      override def get(tokenId: String): Future[Option[PermissionToken]] =
        Future.value(permissionsOf.get(tokenId).map(PermissionToken(tokenId, "owner@gmail.com", _)))
    }
    new PermissionTokenServiceImpl(manager, null)
  }
}
