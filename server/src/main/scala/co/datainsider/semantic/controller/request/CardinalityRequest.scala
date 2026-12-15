package co.datainsider.semantic.controller.request

import co.datainsider.bi.domain.Relationship
import co.datainsider.caas.user_profile.controller.http.filter.LoggedInRequest
import com.twitter.finagle.http.Request

import javax.inject.Inject

/** Each relationship identifies an existing global relationship by its views and field pairs and carries its cardinality. */
case class UpdateCardinalityRequest(relationships: Seq[Relationship], @Inject request: Request = null)
    extends LoggedInRequest
