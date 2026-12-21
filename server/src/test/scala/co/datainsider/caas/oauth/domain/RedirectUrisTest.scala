package co.datainsider.caas.oauth.domain

import org.scalatest.FunSuite

class RedirectUrisTest extends FunSuite {
  test("validate accepts https and loopback http uris") {
    val uris = Seq("https://claude.ai/api/mcp/auth_callback", "http://localhost:54321/callback", "http://127.0.0.1/cb", "http://[::1]:7/cb")
    assert(RedirectUris.validate(uris) == Right(uris))
  }

  test("validate rejects insecure, non-http, fragment, empty and oversized lists") {
    Seq("http://example.com/cb", "javascript:alert(1)", "https://a.com/cb#frag", "not a uri", "https:///cb").foreach { uri =>
      assert(RedirectUris.validate(Seq(uri)).isLeft, uri)
    }
    assert(RedirectUris.validate(Seq.empty).isLeft)
    assert(RedirectUris.validate((1 to 11).map(i => s"https://a.com/$i")).isLeft)
    assert(RedirectUris.validate((1 to 10).map(i => s"https://a.com/$i")).isRight)
  }

  test("matches ignores the port for loopback uris only") {
    assert(RedirectUris.matches("http://localhost:1/cb", "http://localhost:6274/cb"))
    assert(RedirectUris.matches("http://127.0.0.1/cb", "http://127.0.0.1:9000/cb"))
    assert(!RedirectUris.matches("http://localhost:1/cb", "http://localhost:6274/other"))
    assert(!RedirectUris.matches("http://localhost:1/cb", "http://127.0.0.1:1/cb"))
    assert(!RedirectUris.matches("https://a.com:1/cb", "https://a.com:2/cb"))
  }

  test("matches requires an exact string for non-loopback uris") {
    assert(RedirectUris.matches("https://a.com/cb", "https://a.com/cb"))
    assert(!RedirectUris.matches("https://a.com/cb", "https://a.com/cb?x=1"))
    assert(!RedirectUris.matches("https://a.com/cb", "https://A.com/cb"))
  }
}
