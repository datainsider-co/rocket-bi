package co.datainsider.caas.oauth.domain

import org.scalatest.FunSuite

class OAuthTokensTest extends FunSuite {
  test("verifyPkce accepts the RFC 7636 appendix B pair") {
    assert(OAuthTokens.verifyPkce("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk", "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"))
  }

  test("verifyPkce rejects a changed verifier or challenge") {
    assert(!OAuthTokens.verifyPkce("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXx", "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cM"))
    assert(!OAuthTokens.verifyPkce("dBjftJeZ4CVP-mB92K27uhbUJU1p1r_wW1gFWFOEjXk", "E9Melhoa2OwvFrEMTJguCHaoeK1t8URWbuGJSstw-cX"))
    assert(!OAuthTokens.verifyPkce("", ""))
  }

  test("newToken has the prefix, 43 base64url characters and is unique") {
    val token = OAuthTokens.newToken("rbi_at_")
    assert(token.startsWith("rbi_at_"))
    assert(token.stripPrefix("rbi_at_").matches("[A-Za-z0-9_-]{43}"))
    assert(Seq.fill(1000)(OAuthTokens.newToken("rbi_at_")).toSet.size == 1000)
  }

  test("sha256Hex returns lowercase hex of the digest") {
    assert(OAuthTokens.sha256Hex("abc") == "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad")
  }
}
