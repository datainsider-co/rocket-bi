package co.datainsider.caas.oauth.service

import co.datainsider.caas.oauth.domain.{OAuthConfig, OAuthPrincipal}
import co.datainsider.caas.user_caas.domain.SessionConfig
import co.datainsider.caas.user_caas.service.UserService
import co.datainsider.caas.user_profile.domain.user.{LoginResponse, SessionInfo}
import co.datainsider.caas.user_profile.service.{OrganizationService, UserProfileService}
import com.twitter.inject.Logging
import com.twitter.util.Future

import javax.inject.Inject

/**
  * Turns an OAuth access token into the [[LoginResponse]] of its user, built as a session login is, so roles,
  * permissions and RLS apply unchanged. Never fails and never logs the token.
  */
class OAuthLoginBuilder @Inject() (
    oauthService: OAuthService,
    userService: UserService,
    profileService: UserProfileService,
    organizationService: OrganizationService,
    config: OAuthConfig,
    sessionConfig: SessionConfig
) extends Logging {

  /** None when the token is unknown or expired, the user is inactive, or the user, profile or org cannot be read. */
  def resolve(token: String): Future[Option[(OAuthPrincipal, LoginResponse)]] =
    oauthService
      .resolveAccessToken(token)
      .rescue {
        case e =>
          error("resolve OAuth access token failed", e)
          Future.None
      }
      .flatMap {
        case Some(principal) => buildLogin(principal).map(_.map(principal -> _))
        case None            => Future.None
      }

  private def buildLogin(p: OAuthPrincipal): Future[Option[LoginResponse]] = {
    val login = for {
      user <- userService.getUserInfo(p.orgId, p.username)
      profile <- profileService.getUserProfile(p.orgId, p.username)
      org <- organizationService.getOrganization(p.orgId)
    } yield (profile, org) match {
      case (Some(profile), Some(org)) if user.isActive =>
        val session = SessionInfo(sessionConfig.key, "oauth:" + p.grantId, sessionConfig.domain, config.accessTtlMs, None)
        Some(LoginResponse(session, user.toUserInfo(org), Some(profile)))
      case _ =>
        info(s"OAuth login refused: user ${p.username} of org ${p.orgId} is inactive or has no profile or org")
        None
    }
    login.rescue {
      case e =>
        warn(s"OAuth login failed for user ${p.username} of org ${p.orgId}", e)
        Future.None
    }
  }
}
