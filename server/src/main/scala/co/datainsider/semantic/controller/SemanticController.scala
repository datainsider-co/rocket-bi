package co.datainsider.semantic.controller

import co.datainsider.bi.service.RelationshipService
import co.datainsider.bi.util.profiler.Profiler
import co.datainsider.bi.util.tracker.{ActionType, ResourceType, UserActivityTracker}
import co.datainsider.caas.user_profile.controller.http.filter.PermissionFilter
import co.datainsider.caas.user_profile.controller.http.filter.parser.UserContext.UserContextSyntax
import co.datainsider.caas.user_profile.domain.profile.Roles
import co.datainsider.semantic.controller.request._
import co.datainsider.semantic.domain.{MeasureExpr, Metric, MetricVersion}
import co.datainsider.semantic.repository.MetricRepository
import co.datainsider.semantic.scan.MetricScanService
import co.datainsider.semantic.service._
import co.datainsider.share.domain.response.PageResult
import com.google.inject.Inject
import com.twitter.finagle.http.Request
import com.twitter.finatra.http.Controller
import com.twitter.util.Future

case class MetricDetail(metric: Metric, versions: Seq[MetricVersion])

case class ParseMeasureResponse(measure: MeasureExpr)

case class CertifyMetricsResponse(metrics: Seq[Metric])

class SemanticController @Inject() (
    metricService: MetricService,
    metricRepository: MetricRepository,
    usageFinder: MetricUsageFinder,
    queryService: SemanticQueryService,
    measureCheckService: MeasureCheckService,
    catalogService: SemanticCatalogService,
    scanService: MetricScanService,
    columnSemanticService: ColumnSemanticService,
    relationshipService: RelationshipService,
    permissionFilter: PermissionFilter
) extends Controller {

  private val adminOnly = permissionFilter.requireAllRoles(Roles.ADMIN.toString)

  get("/semantic/metrics") { request: ListMetricsRequest =>
    Profiler("/semantic/metrics GET") {
      Future(request.getOrganizationId()).flatMap { orgId =>
        metricService.listItems(orgId, request.statuses, request.keyword, request.from, request.size, request.sortBy)
      }
    }
  }

  get("/semantic/metrics/:id") { request: MetricIdRequest =>
    Profiler("/semantic/metrics/:id GET") {
      for {
        // Loading through the service enforces the org scope before the versions are read.
        metric <- metricService.get(request.getOrganizationId(), request.id)
        versions <- metricRepository.listVersions(metric.id)
      } yield MetricDetail(metric, versions)
    }
  }

  filter(adminOnly).post("/semantic/metrics") { request: CreateMetricRequest =>
    Profiler("/semantic/metrics POST") {
      track(request.request, "CreateMetricRequest", ActionType.Create, request.name, "create metric") {
        metricService.create(request.getOrganizationId(), request.currentUsername, request)
      }
    }
  }

  filter(adminOnly).post("/semantic/metrics/certify") { request: CertifyMetricsRequest =>
    Profiler("/semantic/metrics/certify POST") {
      track(request.request, "CertifyMetricsRequest", ActionType.Update, request.ids.mkString(","), "certify metrics") {
        metricService
          .certify(request.getOrganizationId(), request.currentUsername, request.ids)
          .map(CertifyMetricsResponse)
      }
    }
  }

  filter(adminOnly).post("/semantic/metrics/scan") { request: Request =>
    Profiler("/semantic/metrics/scan POST") {
      track(request, "ScanMetricsRequest", ActionType.Update, "scan", "scan metrics") {
        scanService.scan(request.getOrganizationId(), request.currentUsername)
      }
    }
  }

  filter(adminOnly).put("/semantic/metrics/:id") { request: UpdateMetricRequest =>
    Profiler("/semantic/metrics/:id PUT") {
      track(request.request, "UpdateMetricRequest", ActionType.Update, request.id.toString, "update metric") {
        metricService.update(request.getOrganizationId(), request.currentUsername, request.id, request)
      }
    }
  }

  filter(adminOnly).delete("/semantic/metrics/:id") { request: DeleteMetricRequest =>
    Profiler("/semantic/metrics/:id DELETE") {
      track(request.request, "DeleteMetricRequest", ActionType.Delete, request.id.toString, "delete metric") {
        metricService.delete(request.getOrganizationId(), request.id, request.force)
      }
    }
  }

  filter(adminOnly).post("/semantic/metrics/:id/discard_pending") { request: MetricIdRequest =>
    Profiler("/semantic/metrics/:id/discard_pending POST") {
      track(request.request, "MetricIdRequest", ActionType.Update, request.id.toString, "discard pending version") {
        metricService.discardPending(request.getOrganizationId(), request.id)
      }
    }
  }

  get("/semantic/metrics/:id/usage") { request: MetricIdRequest =>
    Profiler("/semantic/metrics/:id/usage GET") {
      for {
        orgId <- Future(request.getOrganizationId())
        metric <- metricService.get(orgId, request.id)
        usages <- usageFinder.find(orgId, metric.id)
      } yield usages
    }
  }

  get("/semantic/metrics/:id/ratios") { request: MetricIdRequest =>
    Profiler("/semantic/metrics/:id/ratios GET") {
      for {
        orgId <- Future(request.getOrganizationId())
        metric <- metricService.get(orgId, request.id)
        ratios <- metricService.ratiosUsing(orgId, metric.id)
      } yield ratios
    }
  }

  get("/semantic/catalog") { request: Request =>
    Profiler("/semantic/catalog GET") {
      Future(request.getOrganizationId()).flatMap(catalogService.catalog(_))
    }
  }

  get("/semantic/columns") { request: ListColumnSemanticsRequest =>
    Profiler("/semantic/columns GET") {
      Future(request.getOrganizationId()).flatMap(columnSemanticService.list(_, request.dbName, request.tblName))
    }
  }

  filter(adminOnly).put("/semantic/columns") { request: UpdateColumnSemanticsRequest =>
    Profiler("/semantic/columns PUT") {
      track(request.request, "UpdateColumnSemanticsRequest", ActionType.Update, null, "update column semantics") {
        Future(request.getOrganizationId()).flatMap { orgId =>
          columnSemanticService.update(orgId, request.currentUsername, request.columns)
        }
      }
    }
  }

  post("/semantic/query") { request: SemanticQueryRequest =>
    Profiler("/semantic/query POST") {
      queryService.query(request)
    }
  }

  filter(adminOnly).post("/semantic/preview") { request: SemanticPreviewRequest =>
    Profiler("/semantic/preview POST") {
      queryService.preview(request)
    }
  }

  post("/semantic/measures/parse") { request: ParseMeasureRequest =>
    Profiler("/semantic/measures/parse POST") {
      Future(request.getOrganizationId()).flatMap { orgId =>
        measureCheckService.check(orgId, request.dbName, request.tblName, request.expression).map(ParseMeasureResponse)
      }
    }
  }

  filter(adminOnly).put("/semantic/relationships/cardinality") { request: UpdateCardinalityRequest =>
    Profiler("/semantic/relationships/cardinality PUT") {
      track(request.request, "UpdateCardinalityRequest", ActionType.Update, null, "update relationship cardinality") {
        val orgId = request.getOrganizationId()
        for {
          existing <- relationshipService.getGlobal(orgId)
          merged = CardinalityMerger.merge(existing, request.relationships)
          saved <- relationshipService.createOrUpdateGlobal(orgId, merged)
        } yield saved
      }
    }
  }

  private def track[T](
      request: Request,
      actionName: String,
      actionType: ActionType.ActionType,
      resourceId: String,
      description: String
  )(f: => Future[T]): Future[T] = {
    UserActivityTracker(
      request = request,
      actionName = actionName,
      actionType = actionType,
      resourceType = ResourceType.Metric,
      resourceId = resourceId,
      description = description
    )(f)
  }
}
