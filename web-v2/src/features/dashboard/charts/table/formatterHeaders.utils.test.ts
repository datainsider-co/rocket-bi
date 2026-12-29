import { describe, expect, it } from 'vitest';
import { visualizationResponseFromJson, type JsonTableResponse, type TableHeader } from '@/core/query/VisualizationResponse';
import { splitFormatterHeaders } from './formatterHeaders.utils';
import responses from './formatterResponses.fixture.json';
import { headerColumnOf } from './table.utils';

const header = (key: string, extra: Partial<TableHeader> = {}): TableHeader => ({ key, label: key, isGroupBy: false, isTextLeft: false, formatterKey: '', children: [], ...extra });
const group = (label: string, children: TableHeader[]): TableHeader => header('', { label, children });
const formatter = (key: string, formatterKey = 'totalRevenue_background') => header(key, { formatterKey });

const headersOf = (response: unknown) => (visualizationResponseFromJson(response) as JsonTableResponse).headers;

describe('splitFormatterHeaders', () => {
  it('takes the formatters out of a table and finds them for its columns', () => {
    const region = header('region', { isGroupBy: true });
    const revenue = header('total_revenue');
    const background = formatter('hidden');
    const { headers, formatterOf } = splitFormatterHeaders([region, revenue, background]);
    expect(headers).toEqual([region, revenue]);
    expect(formatterOf(revenue, 'totalRevenue_background')).toBe(background);
    expect(formatterOf(revenue, 'totalRevenue_color')).toBeUndefined();
  });

  it('keeps the headers of a table without formatters', () => {
    const headers = [header('region'), group('Offline', [header('a')]), group('Online', [group('C', [header('b')])])];
    const split = splitFormatterHeaders(headers);
    expect(split.headers).toEqual(headers);
    expect(split.formatterOf(header('region'), '')).toBeUndefined();
    expect(splitFormatterHeaders([]).headers).toEqual([]);
  });

  it('makes a column value with one value left a leaf again, under its own label', () => {
    const [region, offline, online] = splitFormatterHeaders(headersOf(responses.pivot.response)).headers;
    expect(region).toMatchObject({ label: 'region', isGroupBy: true });
    expect(offline).toEqual(header('e1015b', { label: 'Offline', total: '1.2792258188999999E8' }));
    expect(online).toEqual(header('d3cac9', { label: 'Online', total: '1.2284877647999996E8' }));
  });

  it("finds a leaf's formatter under its own column value, with its total", () => {
    const { headers, formatterOf } = splitFormatterHeaders(headersOf(responses.pivot.response));
    const found = headers.map(item => formatterOf(item, 'totalRevenue_background'));
    expect(found.map(item => item?.key)).toEqual([undefined, '7fa1f9', '8cfa1d']);
    expect(found[2]?.total).toBe('3.474706551000001E7');
  });

  it('reads the leaf as the only value, like the leaf of a pivot table without formatters', () => {
    const [, offline] = splitFormatterHeaders(headersOf(responses.pivot.response)).headers;
    const columnOf = headerColumnOf(responses.pivot.request);
    expect(offline && columnOf(offline)).toEqual({ name: 'total_revenue', column: responses.pivot.request.values[0] });
    expect(offline && columnOf(offline)).toEqual(columnOf(header('4f5daa', { label: 'Offline' })));
  });

  it('makes only the node that lost a formatter a leaf, not the group above it', () => {
    const { headers, formatterOf } = splitFormatterHeaders([group('2024', [group('Q1', [header('a'), formatter('b')])])]);
    expect(headers).toEqual([group('2024', [header('a', { label: 'Q1' })])]);
    expect(formatterOf(header('a'), 'totalRevenue_background')?.key).toBe('b');
  });

  it('keeps a group with several values left, or with one group left', () => {
    const several = splitFormatterHeaders([group('Offline', [header('a'), header('b'), formatter('c')])]);
    expect(several.headers).toEqual([group('Offline', [header('a'), header('b')])]);
    expect(several.formatterOf(header('b'), 'totalRevenue_background')?.key).toBe('c');
    const nested = splitFormatterHeaders([group('Offline', [group('C', [header('a')]), formatter('c')])]);
    expect(nested.headers).toEqual([group('Offline', [group('C', [header('a')])])]);
  });

  it('does not change its input', () => {
    const input = [group('Offline', [header('a'), formatter('b')])];
    const copy = structuredClone(input);
    splitFormatterHeaders(input);
    expect(input).toEqual(copy);
  });
});
