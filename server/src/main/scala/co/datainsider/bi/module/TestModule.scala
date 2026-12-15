package co.datainsider.bi.module

import co.datainsider.bi.client.JdbcClient
import co.datainsider.bi.domain.BigQueryConnection
import co.datainsider.bi.domain.response.ChartResponse
import co.datainsider.bi.module.BIServiceModule._
import co.datainsider.bi.repository._
import co.datainsider.bi.service._
import co.datainsider.bi.util.Implicits.FutureEnhance
import co.datainsider.bi.util.{Using, ZConfig}
import co.datainsider.caas.user_profile.client.{MockOrgAuthorizationClientService, MockProfileClientServiceImpl}
import co.datainsider.schema.client.SchemaClientService
import co.datainsider.schema.domain.TableSchema
import co.datainsider.semantic.compiler.{MetricExpander, MetricExpanderImpl}
import co.datainsider.semantic.scan.{CardinalityInferrer, CardinalityInfererImpl, MetricScanService, MetricScanServiceImpl}
import co.datainsider.semantic.repository.{ColumnSemanticRepository, MetricRepository, MySqlColumnSemanticRepository, MySqlMetricRepository}
import co.datainsider.semantic.service.{
  ColumnSemanticService,
  ColumnSemanticServiceImpl,
  MetricHealthChecker,
  MetricService,
  MetricServiceImpl,
  MetricUsageFinder,
  MetricUsageFinderImpl,
  SchemaClientLookup,
  SchemaLookup,
  SemanticQueryService,
  SemanticQueryServiceImpl
}
import co.datainsider.share.service.{MockPermissionAssigner, MockShareService, PermissionAssigner}
import com.google.inject.name.Named
import com.google.inject.{Inject, Provides, Singleton}
import com.twitter.inject.TwitterModule
import com.twitter.util.Future
import co.datainsider.semantic.domain.MetricDefinition
import education.x.commons.SsdbKVS
import org.nutz.ssdb4j.spi.SSDB
import org.quartz.impl.StdSchedulerFactory

import java.util.Properties
import scala.io.Source

object TestModule extends TwitterModule {

  override def configure: Unit = {
    bind[QueryService].to[QueryServiceImpl].asEagerSingleton()
    bind[QueryExecutor].to[QueryExecutorImpl].asEagerSingleton()
    bind[GeolocationService].to[GeolocationServiceImpl].asEagerSingleton()
    bind[DrillThroughService].to[DashboardFieldServiceImpl].asEagerSingleton()
    bind[RlsPolicyService].to[RlsPolicyServiceImpl].asEagerSingleton()
    bind[UserActivityService].to[UserActivityServiceImpl].asEagerSingleton()
    bind[AdminService].to[MockAdminService].asEagerSingleton()
    bind[StarredDirectoryService].to[StarredDirectoryServiceImpl].asEagerSingleton()
    bind[PermissionAssigner].to[MockPermissionAssigner].asEagerSingleton()
//    bind[TemplateDashboardService].to[TemplateDashboardServiceImpl].asEagerSingleton()
  }

  @Provides
  @Singleton
  def provideMySqlDashboardRepository(@Inject @Named("mysql") client: JdbcClient): DashboardRepository = {
    new MySqlDashboardRepository(
      client,
      dbTestName,
      tblDashboardName,
      tblDirectoryName,
      tblShareInfoName,
      tblDashboardFieldName
    )
  }

  @Singleton
  @Provides
  def provideMySqlDirectoryRepository(@Inject @Named("mysql") client: JdbcClient): DirectoryRepository = {
    new MySqlDirectoryRepository(client, dbTestName, tblDirectoryName)
  }

  @Singleton
  @Provides
  def provideMySqlDeletedDirectoryRepository(@Inject @Named("mysql") client: JdbcClient): DeletedDirectoryRepository = {
    new MysqlDeletedDirectoryRepository(client, dbTestName, tblDeletedDirectoryName)
  }

  @Singleton
  @Provides
  def provideMySqlGeolocationRepository(@Named("mysql") client: JdbcClient): GeolocationRepository = {
    new MySqlGeolocationRepository(client, dbTestName, tblGeolocation)
  }

  @Singleton
  @Provides
  def provideMySqlStarredDirectoryRepository(@Named("mysql") client: JdbcClient): StarredDirectoryRepository = {
    new MysqlStarredDirectoryRepository(client, dbTestName, tblStarredDirectoryName)
  }

  @Singleton
  @Provides
  def provideMySqlRecentDirectoryRepository(@Named("mysql") client: JdbcClient): RecentDirectoryRepository = {
    new MsqlRecentDirectoryRepository(client, dbTestName, tblRecentDirectoryName)
  }

  @Singleton
  @Provides
  def provideSchemaManager(@Inject @Named("mysql") client: JdbcClient): SchemaManager = {
    val mySqlSchemaManager = new BIServiceSchemaManager(client, dbTestName)
    mySqlSchemaManager.ensureSchema().syncGet()
    mySqlSchemaManager
  }

  @Singleton
  @Provides
  def provideMySqlDrillThroughFieldRepository(
      @Inject @Named("mysql") client: JdbcClient
  ): DrillThroughFieldRepository = {
    new DashboardFieldRepositoryImpl(client, dbTestName, tblDashboardFieldName)
  }

  @Singleton
  @Provides
  def provideChartResponseRepository(@Inject ssdb: SSDB): ChartResponseRepository = {
    val queryService = new MockQueryService()
    val kvs = SsdbKVS[String, ChartResponse](s"chart_responses_test", ssdb)
    new ChartResponseRepositoryImpl(queryService, kvs)
  }

  @Singleton
  @Provides
  def provideBoostWorker(@Inject chartResponseRepository: ChartResponseRepository): BoostJob = {
    val mockDashboardService = new MockDashboardService
    new BoostJob(mockDashboardService, chartResponseRepository)
  }

  @Singleton
  @Provides
  def provideBoostScheduleService(@Inject chartResponseRepository: ChartResponseRepository): BoostScheduleService = {
    val mockDashboardService = new MockDashboardService

    val props = new Properties();
    props.setProperty("org.quartz.threadPool.threadCount", ZConfig.getString("boost_scheduler.num_worker_thread", "1"))

    val boostJobFactory = new CustomJobFactory(mockDashboardService, chartResponseRepository)
    val scheduler = new StdSchedulerFactory(props).getScheduler()
    scheduler.setJobFactory(boostJobFactory)

    new BoostScheduleServiceImpl(scheduler, mockDashboardService)
  }

  @Singleton
  @Provides
  def provideRelationshipRepository(ssdb: SSDB): RelationshipRepository = {
    val kvs = SsdbKVS[String, String]("di_relationships_test", ssdb)
    new SsdbRelationshipRepository(kvs)
  }

  @Singleton
  @Provides
  def provideRelationshipService(relationshipRepository: RelationshipRepository): RelationshipService = {
    new RelationshipServiceImpl(relationshipRepository)
  }

  @Singleton
  @Provides
  def provideMetricRepository(@Named("mysql") client: JdbcClient): MetricRepository = {
    new MySqlMetricRepository(
      client,
      dbTestName,
      ZConfig.getString("database_schema.table.metric.name"),
      ZConfig.getString("database_schema.table.metric_version.name"),
      ZConfig.getString("database_schema.table.metric_target.name"),
      ZConfig.getString("database_schema.table.metric_scan_dismissed.name")
    )
  }

  @Singleton
  @Provides
  def provideColumnSemanticRepository(@Named("mysql") client: JdbcClient): ColumnSemanticRepository = {
    new MySqlColumnSemanticRepository(
      client,
      dbTestName,
      ZConfig.getString("database_schema.table.column_semantic.name")
    )
  }

  @Singleton
  @Provides
  def provideColumnSemanticService(
      repository: ColumnSemanticRepository,
      schemaClientService: SchemaClientService
  ): ColumnSemanticService = {
    // MockSchemaClientService.getTable answers with one fixed table whatever db and table it is asked for, and the
    // test ClickHouse tables are not in its database list, so the real SchemaClientLookup would reject them. This
    // lookup follows getTable instead, which is also what the catalog reads columns from. Validation against a
    // real schema is covered by ColumnSemanticServiceTest with an InMemorySchemaLookup.
    val lookup = new SchemaLookup {
      override def getTable(orgId: Long, db: String, tbl: String): Future[Option[TableSchema]] =
        schemaClientService.getTable(orgId, db, tbl).map(Option(_))
      override def listTables(orgId: Long): Future[Seq[TableSchema]] = Future.value(Seq.empty)
    }
    new ColumnSemanticServiceImpl(repository, lookup)
  }

  @Singleton
  @Provides
  def provideMetricUsageFinder(dashboardRepository: DashboardRepository): MetricUsageFinder = {
    new MetricUsageFinderImpl(dashboardRepository)
  }

  @Singleton
  @Provides
  def provideMetricHealthChecker(): MetricHealthChecker = {
    // MockSchemaClientService serves a fixed schema that knows none of the tables the semantic tests create in
    // ClickHouse, so a real checker (even over SchemaClientLookup) would mark every test metric broken. Health
    // logic is covered by MetricHealthCheckerTest with an InMemorySchemaLookup.
    new MetricHealthChecker {
      override def check(orgId: Long, definition: MetricDefinition): Future[Option[String]] = Future.value(None)
    }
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
  def provideCardinalityInferrer(
      relationshipService: RelationshipService,
      queryExecutor: QueryExecutor
  ): CardinalityInferrer = {
    new CardinalityInfererImpl(relationshipService, queryExecutor)
  }

  @Singleton
  @Provides
  def provideSchemaLookup(schemaClientService: SchemaClientService): SchemaLookup = {
    new SchemaClientLookup(schemaClientService)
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
  def provideRlsPolicyRepository(@Named("mysql") client: JdbcClient): RlsPolicyRepository = {
    new MysqlRlsPolicyRepository(client, dbTestName, tblRlsPolicyName)
  }

  @Singleton
  @Provides
  def providesDeletedDirectoryService(
      directoryRepository: DirectoryRepository,
      dashboardRepository: DashboardRepository,
      trashDirectoryRepository: DeletedDirectoryRepository,
      starredDirectoryService: StarredDirectoryService
  ): DeletedDirectoryService = {
    new DeletedDirectoryServiceImpl(
      directoryRepository,
      dashboardRepository,
      trashDirectoryRepository,
      starredDirectoryService = starredDirectoryService,
      shareService = new MockShareService(),
      orgAuthorizationClient = new MockOrgAuthorizationClientService()
    )
  }

  @Singleton
  @Provides
  @Named("root_dir")
  def providerUserIdRootMapping(ssdb: SSDB): SsdbKVS[String, Long] = {
    val userRootDirSsdb = ZConfig.getString("directory.user_root_dir", "test_root_dir")
    SsdbKVS[String, Long](userRootDirSsdb, ssdb)
  }

  @Singleton
  @Provides
  def providesDirectoryService(
      directoryRepository: DirectoryRepository,
      dashboardRepository: DashboardRepository,
      @Named("root_dir") rootDirKvs: SsdbKVS[String, Long],
      deletedDirectoryService: DeletedDirectoryService,
      permissionAssigner: PermissionAssigner
  ): DirectoryService = {
    new DirectoryServiceImpl(
      directoryRepository,
      dashboardRepository,
      new MockProfileClientServiceImpl(),
      new MockShareService(),
      rootDirKvs,
      deletedDirectoryService,
      permissionAssigner
    )
  }

  @Singleton
  @Provides
  def provideConnectionRepository(@Named("mysql") client: JdbcClient): ConnectionRepository = {
    new ConnectionRepositoryImpl(client, dbTestName, tblConnectionName)
  }

  @Singleton
  @Provides
  def provideUserActivityRepository(@Named("mysql") client: JdbcClient): UserActivityRepository = {
    val userActivityRepository = MySqlUserActivityRepository(client, dbTestName, "user_activities")
    userActivityRepository.ensureSchema().syncGet()
    userActivityRepository
  }

  @Singleton
  @Provides
  def providesSshRepository(@Named("mysql") client: JdbcClient): SshKeyRepository = {
    val repository = SshKeyRepositoryImpl(client, dbTestName, "sshkey")
    repository.ensureSchema().syncGet()
    repository
  }

//  @Singleton
//  @Provides
//  def providesTemplateDashboardRepository(@Named("mysql") client: JdbcClient): TemplateDashboardRepository = {
//    val repository = new TemplateDashboardRepositoryImpl(client, dbTestName, "template_dashboard")
//    repository.ensureSchema().syncGet()
//    repository
//  }

  @Provides
  @Singleton
  def providesBigQuerySource(): BigQueryConnection = {
    val credentials = Using(
      Source.fromInputStream(getClass.getClassLoader.getResourceAsStream("credentials/bigquery-dev.json"))
    )(_.mkString)
    BigQueryConnection(
      orgId = 2,
      projectId = "di-insider",
      credentials = credentials,
      location = None
    )
  }

  @Singleton
  @Provides
  def providesSshKeyService(sshRepository: SshKeyRepository): KeyPairService = {
    val sshKeyService = new KeyPairServiceImpl(sshRepository)
    CacheKeyPairService(sshKeyService)
  }
}
