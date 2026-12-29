package co.datainsider.bi.controller.filter

import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.classic.{Logger, LoggerContext}
import ch.qos.logback.core.read.ListAppender
import co.datainsider.bi.controller.http.filter.{DirectoryPermissionFilter, ShareTokenParser}
import co.datainsider.bi.domain.Directory
import co.datainsider.bi.service.{DeletedDirectoryService, DirectoryService}
import co.datainsider.caas.user_profile.client.CaasClientService
import co.datainsider.caas.user_profile.controller.http.filter.parser.MockUserContext
import co.datainsider.common.client.domain.permission.{PermissionResult, Permitted, UnPermitted}
import co.datainsider.share.service.PermissionTokenService
import com.twitter.util.{Await, Future}
import org.mockito.Mockito.{mock, when}
import org.scalatest.FunSuite
import org.slf4j.LoggerFactory

import scala.collection.JavaConverters._

class DirectoryPermissionFilterTest extends FunSuite {
  private val tokens: PermissionTokenService = mock(classOf[PermissionTokenService])
  private val filter = new DirectoryPermissionFilter(
    mock(classOf[CaasClientService]),
    mock(classOf[DirectoryService]),
    mock(classOf[DeletedDirectoryService]),
    "Token-Id",
    tokens
  )

  private def checkOwner(username: String, parentId: Long): PermissionResult = {
    val request = MockUserContext.getLoggedInRequest(1L, username)
    request.uri = s"/directories/create?parent_id=$parentId"
    Await.result(filter.requireDirectoryOwner("parent_id").isPermitted(request))
  }

  Seq("My Data" -> Directory.MyData, "Shared" -> Directory.Shared).foreach {
    case (name, rootId) =>
      test(s"the anonymous user does not own the $name root") {
        assert(checkOwner(ShareTokenParser.getAnonymousUserProfile().username, rootId).isInstanceOf[UnPermitted])
      }

      test(s"a user with an account owns the $name root") {
        assert(checkOwner("member@gmail.com", rootId) == Permitted())
      }
  }

  /** Runs `f` and returns the messages logged by the filter. */
  private def logsOf(f: => Unit): Seq[String] = {
    val context = LoggerFactory.getILoggerFactory.asInstanceOf[LoggerContext]
    val logger: Logger = context.getLogger(classOf[DirectoryPermissionFilter].getName)
    val appender = new ListAppender[ILoggingEvent]()
    appender.setContext(context)
    appender.start()
    logger.addAppender(appender)
    try f
    finally logger.detachAppender(appender)
    appender.list.asScala.map(_.getFormattedMessage)
  }

  test("a refused token is not written to the log") {
    val permission = "1:directory:create:-1"
    when(tokens.isPermitted("secret-token", permission)).thenReturn(Future.False)
    val request = MockUserContext.getLoggedInRequest(1L, ShareTokenParser.getAnonymousUserProfile().username)
    request.uri = "/directories/create?parent_id=-1"
    request.headerMap.set("Token-Id", "secret-token")

    val messages = logsOf {
      val result = Await.result(filter.requireTokenPermission("create", "parent_id").isPermitted(request))
      assert(result.isInstanceOf[UnPermitted])
    }
    assert(messages.exists(_.contains(permission)))
    assert(!messages.exists(_.contains("secret-token")))
  }
}
