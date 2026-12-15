package co.datainsider.semantic.controller.request

import co.datainsider.caas.user_profile.controller.http.filter.LoggedInRequest
import com.twitter.finagle.http.Request
import com.twitter.finatra.http.annotations.QueryParam

import javax.inject.Inject

/** One column's settings as sent by a client; the organization and the audit fields come from the caller. */
case class ColumnSemanticInput(
    dbName: String,
    tblName: String,
    columnName: String,
    displayName: Option[String] = None,
    description: Option[String] = None,
    synonyms: Seq[String] = Seq.empty,
    hidden: Boolean = false
)

case class UpdateColumnSemanticsRequest(columns: Seq[ColumnSemanticInput], @Inject request: Request = null)
    extends LoggedInRequest

case class ListColumnSemanticsRequest(
    @QueryParam dbName: String,
    @QueryParam tblName: Option[String] = None,
    @Inject request: Request = null
) extends LoggedInRequest
