package co.datainsider.semantic.domain

import co.datainsider.bi.domain.query._

object MetricValidator {
  private val NamePattern = "^[a-z][a-z0-9_]{0,62}$".r
  private val Operators = Set("+", "-", "*", "/")

  def validateName(name: String): Either[String, Unit] =
    if (NamePattern.pattern.matcher(name).matches()) Right(())
    else Left(s"invalid metric name '$name': must match ^[a-z][a-z0-9_]{0,62}$$")

  def validate(d: MetricDefinition, resolve: Long => Option[MetricDefinition]): Either[String, Unit] =
    d match {
      case s: SimpleDefinition => validateSimple(s)
      case r: RatioDefinition  => validateRatio(r, resolve)
    }

  private def validateSimple(s: SimpleDefinition): Either[String, Unit] =
    for {
      _ <- Either.cond(Aggregations.All.contains(s.aggregation), (), s"unsupported aggregation '${s.aggregation}'")
      _ <- Either.cond(s.dbName.nonEmpty && s.tblName.nonEmpty, (), "base table must be specified")
      _ <- validateMeasure(s.measure)
      _ <- s.timeField.map(validateColumnName("time field", _)).getOrElse(Right(()))
      _ <- s.filters.foldLeft[Either[String, Unit]](Right(())) { (acc, c) =>
        acc.flatMap(_ => validateCondition(c, s.dbName, s.tblName))
      }
    } yield ()

  private def validateMeasure(e: MeasureExpr): Either[String, Unit] = e match {
    case ColumnRef(column) =>
      if (column == null || column.isEmpty) Left("measure column must not be empty")
      else validateColumnName("measure column", column)
    case NumberLit(_)      => Right(())
    case BinaryOp(op, l, r) =>
      for {
        _ <- Either.cond(Operators.contains(op), (), s"unsupported operator '$op' in measure")
        _ <- validateMeasure(l)
        _ <- validateMeasure(r)
      } yield ()
  }

  private def validateCondition(c: Condition, db: String, tbl: String): Either[String, Unit] = c match {
    case And(cs) => validateAll(cs, db, tbl)
    case Or(cs)  => validateAll(cs, db, tbl)
    case Equal(f, _, _)              => validateField(f, db, tbl)
    case NotEqual(f, _, _)           => validateField(f, db, tbl)
    case GreaterThan(f, _, _)        => validateField(f, db, tbl)
    case GreaterThanOrEqual(f, _, _) => validateField(f, db, tbl)
    case LessThan(f, _, _)           => validateField(f, db, tbl)
    case LessThanOrEqual(f, _, _)    => validateField(f, db, tbl)
    case In(f, _, _, _)              => validateField(f, db, tbl)
    case NotIn(f, _, _, _)           => validateField(f, db, tbl)
    case Null(f, _)                  => validateField(f, db, tbl)
    case NotNull(f, _)               => validateField(f, db, tbl)
    case Between(f, _, _, _)         => validateField(f, db, tbl)
    case other                       => Left(s"unsupported filter condition ${other.getClass.getSimpleName}")
  }

  private def validateAll(cs: Array[Condition], db: String, tbl: String): Either[String, Unit] =
    cs.foldLeft[Either[String, Unit]](Right(())) { (acc, c) => acc.flatMap(_ => validateCondition(c, db, tbl)) }

  private def validateField(f: Field, db: String, tbl: String): Either[String, Unit] = f match {
    case t: TableField if t.dbName == db && t.tblName == tbl => validateColumnName("filter column", t.fieldName)
    case t: TableField => Left(s"filter on ${t.dbName}.${t.tblName}.${t.fieldName} is not on the base table $db.$tbl")
    case _             => Left("filter must be on a table field of the base table")
  }

  /** Names are written into SQL unquoted, so they must match `SqlIdentifiers.Pattern`. */
  private def validateColumnName(role: String, name: String): Either[String, Unit] =
    Either.cond(
      SqlIdentifiers.isValid(name),
      (),
      s"unsupported $role name '$name': must match ${SqlIdentifiers.Pattern.regex}"
    )

  private def validateRatio(r: RatioDefinition, resolve: Long => Option[MetricDefinition]): Either[String, Unit] = {
    def check(role: String, id: Long): Either[String, Unit] = resolve(id) match {
      case None                  => Left(s"$role metric $id not found")
      case Some(_: SimpleDefinition) => Right(())
      case Some(_)               => Left(s"$role metric $id must be a simple metric")
    }
    for {
      _ <- check("numerator", r.numeratorId)
      _ <- check("denominator", r.denominatorId)
    } yield ()
  }
}
