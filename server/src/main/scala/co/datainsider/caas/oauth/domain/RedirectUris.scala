package co.datainsider.caas.oauth.domain

import java.net.URI
import scala.util.Try

object RedirectUris {
  val MaxUris = 10
  private val loopbackHosts = Set("localhost", "127.0.0.1", "[::1]")

  def validate(uris: Seq[String]): Either[String, Seq[String]] =
    if (uris.isEmpty) Left("redirect_uris must not be empty")
    else if (uris.size > MaxUris) Left(s"redirect_uris must have at most $MaxUris entries")
    else uris.find(uri => !isValid(uri)) match {
      case Some(_) => Left("redirect_uris must be https URIs, or http URIs to localhost, 127.0.0.1 or [::1], without a fragment")
      case None => Right(uris)
    }

  /** Loopback uris match ignoring the port (RFC 8252 section 7.3); every other uri must be equal as a string. */
  def matches(registered: String, given: String): Boolean =
    registered == given || (for {
      r <- parse(registered)
      g <- parse(given)
    } yield isLoopback(r) && isLoopback(g) && r.getHost == g.getHost && r.getPath == g.getPath && r.getRawQuery == g.getRawQuery).getOrElse(false)

  private def parse(uri: String): Option[URI] = Try(new URI(uri)).toOption

  private def isLoopback(uri: URI): Boolean = uri.getScheme == "http" && loopbackHosts.contains(uri.getHost)

  private def isValid(uri: String): Boolean =
    parse(uri).exists { u =>
      u.getRawFragment == null && u.getHost != null && (u.getScheme == "https" || isLoopback(u))
    }
}
