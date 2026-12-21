/** Renders rows as a markdown table for clients that only read text. */
export function markdownTable(headers: readonly string[], rows: readonly (readonly unknown[])[]): string {
  if (headers.length === 0) return '(no columns)';
  const cell = (v: unknown) => (v === null || v === undefined ? '' : String(v).replace(/\|/g, '\\|').replace(/\n/g, ' '));
  const lines = [`| ${headers.map(cell).join(' | ')} |`, `| ${headers.map(() => '---').join(' | ')} |`];
  for (const row of rows) lines.push(`| ${headers.map((_, i) => cell(row[i])).join(' | ')} |`);
  return lines.join('\n');
}
