package co.datainsider.schema.module

import co.datainsider.bi.client.JdbcClient
import co.datainsider.bi.repository.{DashboardRepository, DirectoryRepository}
import co.datainsider.bi.service.{EngineService, QueryExecutor, QueryService, RelationshipService}
import co.datainsider.caas.user_profile.client.OrgClientService
import co.datainsider.schema.client.SchemaClientService
import co.datainsider.schema.repository.{RefreshSchemaHistoryRepository, SchemaMetadataStorage}
import co.datainsider.schema.service.{RefreshSchemaService, SchemaRefreshListener}
import co.datainsider.semantic.module.SemanticModule
import co.datainsider.semantic.repository.MetricRepository
import co.datainsider.semantic.scan.SemanticSchemaRefreshListener
import com.google.inject.name.Names
import com.google.inject.util.Modules
import com.google.inject.{AbstractModule, Guice}
import org.mockito.Mockito.mock
import org.nutz.ssdb4j.spi.SSDB
import org.scalatest.FunSuite

/**
  * Resolves the real SemanticModule and RefreshSchemaModule providers in one injector. Only the external resources they
  * need (databases, ssdb, clients) are stubbed, as are the providers that would otherwise touch a database.
  */
class RefreshSchemaListenerWiringTest extends FunSuite {

  private object Stubs extends AbstractModule {
    private def stub[T](c: Class[T]): Unit = bind(c).toInstance(mock(c))

    override def configure(): Unit = {
      bind(classOf[JdbcClient]).annotatedWith(Names.named("mysql")).toInstance(mock(classOf[JdbcClient]))
      stub(classOf[DashboardRepository])
      stub(classOf[DirectoryRepository])
      stub(classOf[QueryService])
      stub(classOf[QueryExecutor])
      stub(classOf[RelationshipService])
      stub(classOf[SchemaClientService])
      stub(classOf[EngineService])
      stub(classOf[SchemaMetadataStorage])
      stub(classOf[OrgClientService])
      stub(classOf[SSDB])
      stub(classOf[MetricRepository])
      stub(classOf[RefreshSchemaHistoryRepository])
    }
  }

  test("the refresh service is wired with the semantic listener, not the no-op one") {
    val injector = Guice.createInjector(Modules.`override`(SemanticModule, RefreshSchemaModule).`with`(Stubs))
    val listener = injector.getInstance(classOf[SchemaRefreshListener])
    assert(listener.isInstanceOf[SemanticSchemaRefreshListener])

    val service = injector.getInstance(classOf[RefreshSchemaService])
    val field = service.getClass.getDeclaredField("listener")
    field.setAccessible(true)
    assert(field.get(service) eq listener)
  }
}
