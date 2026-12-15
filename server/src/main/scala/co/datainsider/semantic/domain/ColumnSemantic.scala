package co.datainsider.semantic.domain

/** Semantic settings of one warehouse column. Columns without a row keep their schema defaults. */
case class ColumnSemantic(
    orgId: Long,
    dbName: String,
    tblName: String,
    columnName: String,
    displayName: Option[String],
    description: Option[String],
    synonyms: Seq[String],
    hidden: Boolean,
    updatedBy: String,
    updatedAt: Long
)
