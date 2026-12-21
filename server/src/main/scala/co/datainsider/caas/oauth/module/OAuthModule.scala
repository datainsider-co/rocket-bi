package co.datainsider.caas.oauth.module

import co.datainsider.bi.client.JdbcClient
import co.datainsider.bi.util.ZConfig
import co.datainsider.caas.oauth.domain.OAuthConfig
import co.datainsider.caas.oauth.repository.{MySqlOAuthRepository, OAuthRepository}
import co.datainsider.caas.oauth.service.{OAuthService, OAuthServiceImpl}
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

  @Singleton
  @Provides
  def providesOAuthConfig(): OAuthConfig = {
    val issuer: String = ZConfig.getString("mcp_oauth.issuer").stripSuffix("/")
    OAuthConfig(
      issuer = issuer,
      resource = issuer + "/mcp",
      apiPrefix = ZConfig.getString("mcp_oauth.api_prefix"),
      codeTtlMs = ZConfig.getLong("mcp_oauth.code_ttl_ms"),
      accessTtlMs = ZConfig.getLong("mcp_oauth.access_token_ttl_ms"),
      refreshTtlMs = ZConfig.getLong("mcp_oauth.refresh_token_ttl_ms")
    )
  }

  @Singleton
  @Provides
  def providesOAuthService(repo: OAuthRepository, config: OAuthConfig): OAuthService =
    new OAuthServiceImpl(repo, config, () => System.currentTimeMillis())
}
