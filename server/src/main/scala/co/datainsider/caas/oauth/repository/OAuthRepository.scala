package co.datainsider.caas.oauth.repository

import co.datainsider.bi.client.JdbcClient
import co.datainsider.bi.client.PreparedStatementUtils.parameterizeStatement
import co.datainsider.bi.util.{Serializer, Using}
import co.datainsider.caas.oauth.domain.{AuthCode, Grant, OAuthClient, OAuthToken}
import com.twitter.util.Future

import java.sql.ResultSet
import scala.collection.mutable.ArrayBuffer

trait OAuthRepository {
  def insertClient(c: OAuthClient): Future[Unit]

  def getClient(clientId: String): Future[Option[OAuthClient]]

  def insertCode(c: AuthCode): Future[Unit]

  /** Reads and deletes the code in one transaction, so a code can be taken only once. */
  def takeCode(codeHash: String): Future[Option[AuthCode]]

  def insertTokens(tokens: Seq[OAuthToken]): Future[Unit]

  def getToken(tokenHash: String): Future[Option[OAuthToken]]

  def deleteToken(tokenHash: String): Future[Boolean]

  /** Marks every token of the grant as used at `at`, unless it was marked less than [[OAuthRepository.TouchIntervalMs]] before. */
  def touchGrant(grantId: String, at: Long): Future[Unit]

  /** One grant per client of the user that still has a token not expired at `now`. */
  def listGrants(orgId: Long, username: String, now: Long): Future[Seq[Grant]]

  /** Deletes every token the user gave to the client; returns the number of deleted tokens. */
  def deleteGrants(orgId: Long, username: String, clientId: String): Future[Int]

  /** Deletes the grant's access tokens expired at `now`; returns the number deleted. */
  def deleteExpiredAccessTokens(grantId: String, now: Long): Future[Int]

  /** Deletes every code and token expired at `now`; returns the number of deleted rows. */
  def deleteExpired(now: Long): Future[Int]
}

object OAuthRepository {

  /** Last use is recorded at most once per this interval, so a busy token does not write on every request. */
  val TouchIntervalMs = 60000L
}

class MySqlOAuthRepository(client: JdbcClient, dbName: String = "caas") extends OAuthRepository {
  private val tblClient = s"$dbName.oauth_client"
  private val tblCode = s"$dbName.oauth_code"
  private val tblToken = s"$dbName.oauth_token"

  override def insertClient(c: OAuthClient): Future[Unit] =
    Future {
      client.executeUpdate(
        s"insert into $tblClient(client_id, client_name, redirect_uris, created_at) values (?, ?, ?, ?)",
        c.clientId,
        c.clientName,
        Serializer.toJson(c.redirectUris),
        c.createdAt
      )
    }

  override def getClient(clientId: String): Future[Option[OAuthClient]] =
    Future {
      client.executeQuery(s"select * from $tblClient where client_id = ?", clientId)(rs =>
        if (rs.next()) Some(toClient(rs)) else None
      )
    }

  override def insertCode(c: AuthCode): Future[Unit] =
    Future {
      client.executeUpdate(
        s"""
           |insert into $tblCode(
           |  code_hash, client_id, organization_id, username, redirect_uri, code_challenge, scope, resource, expires_at
           |) values (?, ?, ?, ?, ?, ?, ?, ?, ?)
           |""".stripMargin,
        c.codeHash,
        c.clientId,
        c.orgId,
        c.username,
        c.redirectUri,
        c.codeChallenge,
        c.scope,
        c.resource,
        c.expiresAt
      )
    }

  override def takeCode(codeHash: String): Future[Option[AuthCode]] =
    Future {
      client.useTransaction { conn =>
        val code: Option[AuthCode] = Using(conn.prepareStatement(s"select * from $tblCode where code_hash = ? for update")) {
          statement =>
            val rs = parameterizeStatement(statement, Seq(codeHash)).executeQuery()
            if (rs.next()) Some(toCode(rs)) else None
        }
        code.foreach { _ =>
          Using(conn.prepareStatement(s"delete from $tblCode where code_hash = ?")) { statement =>
            parameterizeStatement(statement, Seq(codeHash)).executeUpdate()
          }
        }
        code
      }
    }

  override def insertTokens(tokens: Seq[OAuthToken]): Future[Unit] =
    Future {
      if (tokens.nonEmpty) {
        val query =
          s"""
             |insert into $tblToken(
             |  token_hash, kind, grant_id, client_id, organization_id, username, scope, resource, expires_at, created_at
             |) values (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
             |""".stripMargin
        val values = tokens.map { t =>
          Array[Any](
            t.tokenHash,
            t.kind,
            t.grantId,
            t.clientId,
            t.orgId,
            t.username,
            t.scope,
            t.resource,
            t.expiresAt,
            t.createdAt
          )
        }
        client.executeTransaction(tokens.map(_ => query).toArray, values.toArray)
      }
    }

  override def getToken(tokenHash: String): Future[Option[OAuthToken]] =
    Future {
      client.executeQuery(s"select * from $tblToken where token_hash = ?", tokenHash)(rs =>
        if (rs.next()) Some(toToken(rs)) else None
      )
    }

  override def deleteToken(tokenHash: String): Future[Boolean] =
    Future {
      client.executeUpdate(s"delete from $tblToken where token_hash = ?", tokenHash) > 0
    }

  override def touchGrant(grantId: String, at: Long): Future[Unit] =
    Future {
      client.executeUpdate(
        s"update $tblToken set last_used_at = ? where grant_id = ? and (last_used_at is null or last_used_at < ?)",
        at,
        grantId,
        at - OAuthRepository.TouchIntervalMs
      )
    }

  override def listGrants(orgId: Long, username: String, now: Long): Future[Seq[Grant]] =
    Future {
      val query =
        s"""
           |select t.client_id, c.client_name, min(t.created_at) as granted_at, max(t.last_used_at) as last_used_at
           |from $tblToken t join $tblClient c on c.client_id = t.client_id
           |where t.organization_id = ? and t.username = ?
           |group by t.client_id, c.client_name
           |having max(t.expires_at) > ?
           |order by granted_at
           |""".stripMargin
      client.executeQuery(query, orgId, username, now) { rs =>
        val grants = ArrayBuffer.empty[Grant]
        while (rs.next()) {
          val lastUsed = rs.getLong("last_used_at")
          val lastUsedAt = if (rs.wasNull()) None else Some(lastUsed)
          grants += Grant(
            clientId = rs.getString("client_id"),
            clientName = rs.getString("client_name"),
            grantedAt = rs.getLong("granted_at"),
            lastUsedAt = lastUsedAt
          )
        }
        grants
      }
    }

  override def deleteGrants(orgId: Long, username: String, clientId: String): Future[Int] =
    Future {
      client.executeUpdate(
        s"delete from $tblToken where organization_id = ? and username = ? and client_id = ?",
        orgId,
        username,
        clientId
      )
    }

  override def deleteExpiredAccessTokens(grantId: String, now: Long): Future[Int] =
    Future {
      client.executeUpdate(s"delete from $tblToken where grant_id = ? and kind = 'access' and expires_at <= ?", grantId, now)
    }

  override def deleteExpired(now: Long): Future[Int] =
    Future {
      client.executeUpdate(s"delete from $tblCode where expires_at <= ?", now) +
        client.executeUpdate(s"delete from $tblToken where expires_at <= ?", now)
    }

  private def toClient(rs: ResultSet): OAuthClient =
    OAuthClient(
      clientId = rs.getString("client_id"),
      clientName = rs.getString("client_name"),
      redirectUris = Serializer.fromJson[Seq[String]](rs.getString("redirect_uris")),
      createdAt = rs.getLong("created_at")
    )

  private def toCode(rs: ResultSet): AuthCode =
    AuthCode(
      codeHash = rs.getString("code_hash"),
      clientId = rs.getString("client_id"),
      orgId = rs.getLong("organization_id"),
      username = rs.getString("username"),
      redirectUri = rs.getString("redirect_uri"),
      codeChallenge = rs.getString("code_challenge"),
      scope = rs.getString("scope"),
      resource = rs.getString("resource"),
      expiresAt = rs.getLong("expires_at")
    )

  private def toToken(rs: ResultSet): OAuthToken =
    OAuthToken(
      tokenHash = rs.getString("token_hash"),
      kind = rs.getString("kind"),
      grantId = rs.getString("grant_id"),
      clientId = rs.getString("client_id"),
      orgId = rs.getLong("organization_id"),
      username = rs.getString("username"),
      scope = rs.getString("scope"),
      resource = rs.getString("resource"),
      expiresAt = rs.getLong("expires_at"),
      createdAt = rs.getLong("created_at")
    )
}
