import type { TableHeader } from '@/core/query/VisualizationResponse';

/**
 * The hidden columns v1 queries for conditional formatting (`setting.formatters`). The server returns them among the
 * others, with a `formatter_key`: beside the columns they format, or under each column value of a pivot table.
 */

/** The formatter column with this `formatter_key` beside a header, under the same parent. */
export type FormatterOf = (header: TableHeader, key: string) => TableHeader | undefined;

export interface SplitHeaders {
  /** The headers to show. */
  headers: TableHeader[];
  formatterOf: FormatterOf;
}

/** A flatten table's normal columns come with an empty `formatter_key`, other tables' without one (read as empty). */
const isFormatter = (header: TableHeader) => header.formatterKey !== '';

/**
 * Takes the formatter columns out of a table's headers. With formatters, the server splits a pivot table's column value
 * even for one value (`Offline > [total_revenue, formatter]`); once they are out it is a leaf again, as without them.
 */
export function splitFormatterHeaders(headers: readonly TableHeader[]): SplitHeaders {
  /** The formatters beside each leaf, by the leaf's key, which is its cell's key and so its own. */
  const beside = new Map<string, readonly TableHeader[]>();

  const shownOf = (siblings: readonly TableHeader[]): TableHeader[] => {
    const formatters = siblings.filter(isFormatter);
    return siblings
      .filter(header => !isFormatter(header))
      .map(header => {
        if (header.children.length > 0) return shownGroup(header);
        beside.set(header.key, formatters);
        return header;
      });
  };

  const shownGroup = (group: TableHeader): TableHeader => {
    const children = shownOf(group.children);
    const [only, ...others] = children;
    const lostFormatter = group.children.some(isFormatter);
    if (lostFormatter && only && others.length === 0 && only.children.length === 0) return { ...only, label: group.label };
    return { ...group, children };
  };

  return {
    headers: shownOf(headers),
    formatterOf: (header, key) => beside.get(header.key)?.find(formatter => formatter.formatterKey === key)
  };
}
