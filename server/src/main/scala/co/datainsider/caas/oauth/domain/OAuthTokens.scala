package co.datainsider.caas.oauth.domain

import java.nio.charset.StandardCharsets.UTF_8
import java.security.{MessageDigest, SecureRandom}
import java.util.Base64

object OAuthTokens {
  private val random = new SecureRandom()
  private val base64Url = Base64.getUrlEncoder.withoutPadding()

  /** `prefix` followed by 32 random bytes as base64url (43 characters). */
  def newToken(prefix: String): String = {
    val bytes = new Array[Byte](32)
    random.nextBytes(bytes)
    prefix + base64Url.encodeToString(bytes)
  }

  def sha256Hex(s: String): String = digest(s).map(b => f"${b & 0xff}%02x").mkString

  /** PKCE S256: challenge = base64url(sha256(verifier)) without padding. */
  def verifyPkce(verifier: String, challenge: String): Boolean = {
    val expected: Array[Byte] = base64Url.encodeToString(digest(verifier)).getBytes(UTF_8)
    MessageDigest.isEqual(expected, challenge.getBytes(UTF_8))
  }

  private def digest(s: String): Array[Byte] = MessageDigest.getInstance("SHA-256").digest(s.getBytes(UTF_8))
}
