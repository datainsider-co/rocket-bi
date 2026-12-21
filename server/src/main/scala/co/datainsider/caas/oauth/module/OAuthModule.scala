package co.datainsider.caas.oauth.module

import co.datainsider.bi.client.JdbcClient
import co.datainsider.bi.util.ZConfig
import co.datainsider.caas.oauth.repository.{MySqlOAuthRepository, OAuthRepository}
import com.google.inject.Provides
import com.twitter.inject.TwitterModule

import javax.inject.{Named, Singleton}

object OAuthModule extends TwitterModule {

  @Singleton
  @Provides
  def providesOAuthRepository(@Named("mysql") client: JdbcClient): OAuthRepository = {
    val dbName: String = ZConfig.getString("db.mysql.caas_dbname", "caas")
    new MySqlOAuthRepository(client, dbName)
  }
}
