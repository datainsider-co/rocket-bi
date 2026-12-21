package co.datainsider.caas.oauth.controller

import org.scalatest.FunSuite

class OAuthRoutesTest extends FunSuite {
  test("the nine MCP routes are allowed") {
    Seq(
      "GET" -> "/semantic/catalog",
      "POST" -> "/semantic/query",
      "POST" -> "/chart/query",
      "GET" -> "/directories/root",
      "POST" -> "/directories/dashboards/search",
      "GET" -> "/dashboards/5",
      "POST" -> "/dashboards/create",
      "POST" -> "/dashboards/12/widgets/create",
      "GET" -> "/oauth/whoami"
    ).foreach { case (method, path) => assert(OAuthRoutes.isAllowed(method, path), s"$method $path") }
    assert(OAuthRoutes.allowed.size == 9)
  }

  test("a query string does not change the decision") {
    assert(OAuthRoutes.isAllowed("GET", "/semantic/catalog?x=1"))
    assert(!OAuthRoutes.isAllowed("GET", "/oauth/grants?x=/semantic/catalog"))
  }

  test("other routes, other methods and non-canonical paths are not allowed") {
    Seq(
      "PUT" -> "/semantic/columns",
      "POST" -> "/semantic/metrics/certify",
      "GET" -> "/oauth/grants",
      "POST" -> "/oauth/authorize/approve",
      "POST" -> "/oauth/whoami",
      "GET" -> "/oauth/whoami/",
      "DELETE" -> "/dashboards/5",
      "GET" -> "/dashboards/5/../../admin",
      "POST" -> "/semantic/catalog",
      "GET" -> "/semantic/catalog/",
      "GET" -> "//semantic/catalog",
      "GET" -> "/semantic//catalog",
      "GET" -> "/semantic/catalog/../../oauth/grants",
      "GET" -> "/dashboards/5%2F..%2Fadmin",
      "GET" -> "/dashboards/abc",
      "POST" -> "/dashboards/5/widgets/create/",
      "get" -> "/semantic/catalog"
    ).foreach { case (method, path) => assert(!OAuthRoutes.isAllowed(method, path), s"$method $path") }
  }
}
