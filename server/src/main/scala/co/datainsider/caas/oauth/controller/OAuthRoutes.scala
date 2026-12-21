package co.datainsider.caas.oauth.controller

import scala.util.matching.Regex

/** The routes an OAuth access token may call: exactly the ones the MCP server (`mcp/`) uses. */
object OAuthRoutes {
  val allowed: Seq[(String, Regex)] = Seq(
    "GET" -> "/semantic/catalog".r,
    "POST" -> "/semantic/query".r,
    "POST" -> "/chart/query".r,
    "GET" -> "/directories/root".r,
    "POST" -> "/directories/dashboards/search".r,
    "GET" -> """/dashboards/\d+""".r,
    "POST" -> "/dashboards/create".r,
    "POST" -> """/dashboards/\d+/widgets/create""".r,
    "GET" -> "/oauth/whoami".r
  )

  /**
    * Full match on the path without its query string. The patterns hold no `.`, `%` or empty segment, so a path with
    * `..`, an encoded slash, a trailing slash or a double slash never matches.
    */
  def isAllowed(method: String, path: String): Boolean = {
    val pathOnly: String = path.takeWhile(_ != '?')
    allowed.exists { case (m, pattern) => m == method && pattern.pattern.matcher(pathOnly).matches() }
  }
}
