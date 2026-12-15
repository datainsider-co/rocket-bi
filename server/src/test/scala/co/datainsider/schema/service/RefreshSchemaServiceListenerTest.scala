package co.datainsider.schema.service

import co.datainsider.caas.user_caas.domain.Page
import co.datainsider.caas.user_profile.client.OrgClientService
import co.datainsider.caas.user_profile.domain.org.Organization
import co.datainsider.schema.domain.RefreshSchemaHistory
import co.datainsider.schema.repository.RefreshSchemaHistoryRepository
import com.twitter.util.{Await, Future}
import co.datainsider.semantic.scan.{MetricScanService, ScanReport, SemanticSchemaRefreshListener}
import co.datainsider.semantic.service.InMemorySchemaLookup
import org.scalatest.FunSuite
import org.mockito.Mockito.mock

class RefreshSchemaServiceListenerTest extends FunSuite {

  private class RecordingListener(result: => Future[Unit] = Future.Done) extends SchemaRefreshListener {
    @volatile var orgIds: Seq[Long] = Seq.empty
    override def onRefreshed(orgId: Long): Future[Unit] = {
      orgIds = orgIds :+ orgId
      result
    }
  }

  private class FakeWorker(body: (Long, RefreshSchemaStage => Unit) => Unit) extends RefreshSchemaWorker {
    override def run(orgId: Long, reportFn: RefreshSchemaStage => Unit): Unit = body(orgId, reportFn)
    override def waitStop(orgId: Long, timeoutMs: Long): Unit = {}
    override def isRunning(orgId: Long): Boolean = false
  }

  private class InMemoryHistory extends RefreshSchemaHistoryRepository {
    private var latest: Option[RefreshSchemaHistory] = None
    override def getLatestHistory(orgId: Long): Future[Option[RefreshSchemaHistory]] = Future.value(latest)
    override def insert(orgId: Long, history: RefreshSchemaHistory): Future[RefreshSchemaHistory] = {
      latest = Some(history)
      Future.value(history)
    }
    override def update(orgId: Long, history: RefreshSchemaHistory): Future[RefreshSchemaHistory] = {
      latest = Some(history)
      Future.value(history)
    }
  }

  private object NeverRunning extends JobStatusService {
    override def isRunning(id: Long): Future[Boolean] = Future.False
    override def setRunning(id: Long, isRunning: Boolean): Future[Unit] = Future.Done
    override def remove(id: Long): Future[Unit] = Future.Done
    override def size(): Future[Int] = Future.value(0)
  }

  private def refresh(worker: RefreshSchemaWorker, listener: SchemaRefreshListener, orgId: Long = 5L): Unit = {
    val service = new RefreshSchemaServiceImpl(
      worker,
      mock(classOf[OrgClientService]),
      new InMemoryHistory,
      NeverRunning,
      listener = listener
    )
    assert(Await.result(service.forceRefreshSchema(orgId, "admin")))
  }

  private def stage(orgId: Long, name: String, status: String) = RefreshSchemaStage(orgId, name, status = status)

  test("a refresh that completes successfully notifies the listener with its org") {
    val listener = new RecordingListener()
    refresh(new FakeWorker((orgId, report) => {
      report(stage(orgId, StageName.ScanTable, StageStatus.Running))
      report(stage(orgId, StageName.Completed, StageStatus.Success))
    }), listener)
    assert(listener.orgIds == Seq(5L))
  }

  test("a worker that throws does not notify the listener") {
    val listener = new RecordingListener()
    refresh(new FakeWorker((_, _) => throw new RuntimeException("boom")), listener)
    assert(listener.orgIds.isEmpty)
  }

  test("a worker that reports a failed completion does not notify the listener") {
    val listener = new RecordingListener()
    refresh(new FakeWorker((orgId, report) => report(stage(orgId, StageName.Completed, StageStatus.Error))), listener)
    assert(listener.orgIds.isEmpty)
  }

  test("a worker that stops before completing does not notify the listener") {
    val listener = new RecordingListener()
    refresh(new FakeWorker((orgId, report) => report(stage(orgId, StageName.ScanTable, StageStatus.Success))), listener)
    assert(listener.orgIds.isEmpty)
  }

  test("a failing listener does not fail the refresh") {
    val listener = new RecordingListener(Future.exception(new RuntimeException("scan failed")))
    refresh(new FakeWorker((orgId, report) => report(stage(orgId, StageName.Completed, StageStatus.Success))), listener)
    assert(listener.orgIds == Seq(5L))
  }

  test("a listener that throws synchronously does not fail the refresh") {
    val listener = new RecordingListener(throw new IllegalStateException("boom"))
    refresh(new FakeWorker((orgId, report) => report(stage(orgId, StageName.Completed, StageStatus.Success))), listener)
    assert(listener.orgIds == Seq(5L))
  }

  test("a listener that blocks does not stall the refresh") {
    val release = new java.util.concurrent.CountDownLatch(1)
    val blocking = new SemanticSchemaRefreshListener(new MetricScanService {
      override def scan(orgId: Long, user: String): Future[ScanReport] = {
        release.await()
        Future.value(ScanReport(0, 0, 0, 0, 0, 0))
      }
    }, new InMemorySchemaLookup(Seq.empty))
    try {
      refresh(new FakeWorker((orgId, report) => report(stage(orgId, StageName.Completed, StageStatus.Success))), blocking)
    } finally release.countDown()
  }
}
