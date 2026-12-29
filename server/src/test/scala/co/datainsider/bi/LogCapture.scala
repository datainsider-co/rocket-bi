package co.datainsider.bi

import ch.qos.logback.classic.spi.ILoggingEvent
import ch.qos.logback.classic.{Logger, LoggerContext}
import ch.qos.logback.core.read.ListAppender
import org.slf4j.LoggerFactory

import scala.collection.JavaConverters._

object LogCapture {

  /** Runs `f` and returns the messages logged meanwhile by `source`. */
  def logsOf(source: Class[_])(f: => Unit): Seq[String] = {
    val context = LoggerFactory.getILoggerFactory.asInstanceOf[LoggerContext]
    val logger: Logger = context.getLogger(source.getName)
    val appender = new ListAppender[ILoggingEvent]()
    appender.setContext(context)
    appender.start()
    logger.addAppender(appender)
    try f
    finally logger.detachAppender(appender)
    appender.list.asScala.map(_.getFormattedMessage)
  }
}
