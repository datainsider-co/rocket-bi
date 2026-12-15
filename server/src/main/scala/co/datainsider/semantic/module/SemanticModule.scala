package co.datainsider.semantic.module

import co.datainsider.bi.client.JdbcClient
import co.datainsider.bi.repository.{DashboardRepository, DirectoryRepository}
import co.datainsider.bi.service.{QueryExecutor, QueryService, RelationshipService}
import co.datainsider.semantic.scan.{CardinalityInferrer, CardinalityInfererImpl, MetricScanService, MetricScanServiceImpl, SemanticSchemaRefreshListener}
import co.datainsider.bi.util.ZConfig
import co.datainsider.schema.client.SchemaClientService
import co.datainsider.schema.service.SchemaRefreshListener
import co.datainsider.semantic.compiler.{MetricExpander, MetricExpanderImpl}
import co.datainsider.semantic.repository.{ColumnSemanticRepository, MetricRepository, MySqlColumnSemanticRepository, MySqlMetricRepository}
import co.datainsider.semantic.service.{
  ColumnSemanticService,
  ColumnSemanticServiceImpl,
  MeasureCheckService,
  MeasureCheckServiceImpl,
  MetricHealthChecker,
  MetricHealthCheckerImpl,
  MetricService,
  MetricServiceImpl,
  MetricUsageFinder,
  MetricUsageFinderImpl,
  SchemaClientLookup,
  SchemaLookup,
  SemanticCatalogService,
  SemanticCatalogServiceImpl,
  SemanticQueryService,
  SemanticQueryServiceImpl
}
import com.google.inject.name.Named
import com.google.inject.{Provides, Singleton}
import com.twitter.inject.TwitterModule

object SemanticModule extends TwitterModule {
  val dbLiveName: String = ZConfig.getString("database_schema.database.name")
  val tblMetricName: String = ZConfig.getString("database_schema.table.metric.name")
  val tblMetricVersionName: String = ZConfig.getString("database_schema.table.metric_version.name")
  val tblMetricTargetName: String = ZConfig.getString("database_schema.table.metric_target.name")
  val tblColumnSemanticName: String = ZConfig.getString("database_schema.table.column_semantic.name")
  val tblMetricScanDismissedName: String = ZConfig.getString("database_schema.table.metric_scan_dismissed.name")

  @Singleton
  @Provides
  def provideMetricRepository(@Named("mysql") client: JdbcClient): MetricRepository = {
    new MySqlMetricRepository(
      client,
      dbLiveName,
      tblMetricName,
      tblMetricVersionName,
      tblMetricTargetName,
      tblMetricScanDismissedName
    )
  }

  @Singleton
  @Provides
  def provideColumnSemanticRepository(@Named("mysql") client: JdbcClient): ColumnSemanticRepository = {
    new MySqlColumnSemanticRepository(client, dbLiveName, tblColumnSemanticName)
  }

  @Singleton
  @Provides
  def provideColumnSemanticService(
      repository: ColumnSemanticRepository,
      schemaLookup: SchemaLookup
  ): ColumnSemanticService = {
    new ColumnSemanticServiceImpl(repository, schemaLookup)
  }

  @Singleton
  @Provides
  def provideMetricUsageFinder(dashboardRepository: DashboardRepository): MetricUsageFinder = {
    new MetricUsageFinderImpl(dashboardRepository)
  }

  @Singleton
  @Provides
  def provideSchemaLookup(schemaClientService: SchemaClientService): SchemaLookup = {
    new SchemaClientLookup(schemaClientService)
  }

  @Singleton
  @Provides
  def provideMeasureCheckService(schemaLookup: SchemaLookup): MeasureCheckService = {
    new MeasureCheckServiceImpl(schemaLookup)
  }

  @Singleton
  @Provides
  def provideMetricHealthChecker(repository: MetricRepository, schemaLookup: SchemaLookup): MetricHealthChecker = {
    new MetricHealthCheckerImpl(repository, schemaLookup)
  }

  @Singleton
  @Provides
  def provideMetricService(
      repository: MetricRepository,
      usageFinder: MetricUsageFinder,
      healthChecker: MetricHealthChecker
  ): MetricService = {
    new MetricServiceImpl(repository, usageFinder, healthChecker)
  }

  @Singleton
  @Provides
  def provideMetricExpander(metricService: MetricService, schemaClientService: SchemaClientService): MetricExpander = {
    new MetricExpanderImpl(metricService, schemaClientService)
  }

  @Singleton
  @Provides
  def provideSemanticQueryService(
      queryService: QueryService,
      metricService: MetricService,
      metricExpander: MetricExpander,
      relationshipService: RelationshipService
  ): SemanticQueryService = {
    new SemanticQueryServiceImpl(queryService, metricService, metricExpander, relationshipService)
  }

  @Singleton
  @Provides
  def provideSemanticCatalogService(
      metricService: MetricService,
      relationshipService: RelationshipService,
      schemaClientService: SchemaClientService,
      columnSemanticRepository: ColumnSemanticRepository
  ): SemanticCatalogService = {
    new SemanticCatalogServiceImpl(metricService, relationshipService, schemaClientService, columnSemanticRepository)
  }

  @Singleton
  @Provides
  def provideCardinalityInferrer(
      relationshipService: RelationshipService,
      queryExecutor: QueryExecutor
  ): CardinalityInferrer = {
    new CardinalityInfererImpl(relationshipService, queryExecutor)
  }

  @Singleton
  @Provides
  def provideMetricScanService(
      repository: MetricRepository,
      schemaLookup: SchemaLookup,
      dashboardRepository: DashboardRepository,
      directoryRepository: DirectoryRepository,
      metricService: MetricService,
      cardinalityInferrer: CardinalityInferrer
  ): MetricScanService = {
    new MetricScanServiceImpl(
      repository,
      schemaLookup,
      dashboardRepository,
      directoryRepository,
      metricService,
      cardinalityInferrer
    )
  }

  @Singleton
  @Provides
  def provideSchemaRefreshListener(scanService: MetricScanService, schemaLookup: SchemaLookup): SchemaRefreshListener = {
    new SemanticSchemaRefreshListener(scanService, schemaLookup)
  }
}
