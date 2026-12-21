package co.datainsider.caas.oauth.service

import co.datainsider.caas.oauth.domain.{AuthCode, Grant, OAuthClient, OAuthToken}
import co.datainsider.caas.oauth.repository.OAuthRepository
import com.twitter.util.Future

import scala.collection.mutable

class InMemoryOAuthRepository extends OAuthRepository {
  private val clients = mutable.LinkedHashMap.empty[String, OAuthClient]
  private val codes = mutable.Map.empty[String, AuthCode]
  private val tokens = mutable.LinkedHashMap.empty[String, OAuthToken]
  private val lastUsed = mutable.Map.empty[String, Long]

  /** When set, takeCode fails like a lock-wait timeout would. */
  var failTakeCode: Boolean = false

  override def insertClient(c: OAuthClient): Future[Unit] = synchronized { clients(c.clientId) = c; Future.Done }

  override def getClient(clientId: String): Future[Option[OAuthClient]] = synchronized { Future.value(clients.get(clientId)) }

  override def insertCode(c: AuthCode): Future[Unit] = synchronized { codes(c.codeHash) = c; Future.Done }

  override def takeCode(codeHash: String): Future[Option[AuthCode]] = synchronized {
    if (failTakeCode) Future.exception(new RuntimeException("lock wait timeout"))
    else Future.value(codes.remove(codeHash))
  }

  override def insertTokens(ts: Seq[OAuthToken]): Future[Unit] = synchronized {
    ts.foreach(t => tokens(t.tokenHash) = t)
    Future.Done
  }

  override def getToken(tokenHash: String): Future[Option[OAuthToken]] = synchronized { Future.value(tokens.get(tokenHash)) }

  override def deleteToken(tokenHash: String): Future[Boolean] = synchronized { Future.value(tokens.remove(tokenHash).isDefined) }

  override def touchGrant(grantId: String, at: Long): Future[Unit] = synchronized { lastUsed(grantId) = at; Future.Done }

  override def listGrants(orgId: Long, username: String): Future[Seq[Grant]] = synchronized {
    val mine = tokens.values.filter(t => t.orgId == orgId && t.username == username).toSeq
    val grants = mine.groupBy(_.clientId).toSeq.flatMap {
      case (clientId, ts) =>
        clients.get(clientId).map { c =>
          Grant(clientId, c.clientName, ts.map(_.createdAt).min, ts.flatMap(t => lastUsed.get(t.grantId)).reduceOption(_ max _))
        }
    }
    Future.value(grants.sortBy(_.grantedAt))
  }

  override def deleteGrants(orgId: Long, username: String, clientId: String): Future[Int] = synchronized {
    val gone = tokens.values.filter(t => t.orgId == orgId && t.username == username && t.clientId == clientId).map(_.tokenHash).toSeq
    gone.foreach(tokens.remove)
    Future.value(gone.size)
  }
}
