package co.datainsider.semantic.controller.request

import co.datainsider.semantic.domain.{MetricDefinition, MetricTarget}

case class CreateMetricRequest(
    name: String,
    displayName: String,
    description: String = "",
    synonyms: Seq[String] = Seq.empty,
    format: Option[String] = None,
    direction: String = "neutral",
    definition: MetricDefinition,
    targets: Seq[MetricTarget] = Seq.empty,
    source: String = "manual"
)

/** Only the provided fields change. */
case class UpdateMetricRequest(
    displayName: Option[String] = None,
    description: Option[String] = None,
    synonyms: Option[Seq[String]] = None,
    format: Option[String] = None,
    direction: Option[String] = None,
    definition: Option[MetricDefinition] = None,
    targets: Option[Seq[MetricTarget]] = None
)
