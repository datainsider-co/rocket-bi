import { describe, expect, it } from 'vitest';
import { aMetric } from '../testing';
import {
  certifiableIds,
  defaultTab,
  emptyMetricsText,
  isCertifiable,
  metricListParams,
  metricsBody,
  scanSummary,
  tabLabel
} from './metricsList.utils';

describe('defaultTab', () => {
  it.each([
    [24, 'draft'],
    [1, 'draft'],
    [0, 'certified'],
    [undefined, 'certified']
  ] as const)('%s drafts → %s', (drafts, tab) => {
    expect(defaultTab(drafts)).toBe(tab);
  });
});

describe('tabLabel', () => {
  it.each([
    ['draft', 24, 'Draft 24'],
    ['certified', 0, 'Certified 0'],
    ['broken', undefined, 'Broken']
  ] as const)('%s with %s metrics → %s', (status, count, label) => {
    expect(tabLabel(status, count)).toBe(label);
  });
});

describe('metricListParams', () => {
  const request = { from: 20, size: 20, keyword: 'rev' };

  it('puts the drafts most widgets compute first', () => {
    expect(metricListParams('draft', request)).toEqual({ status: 'draft', from: 20, size: 20, keyword: 'rev', sort: 'widget_count' });
  });

  it.each(['certified', 'broken'] as const)('sorts %s metrics by name', status => {
    expect(metricListParams(status, request)).toMatchObject({ status, sort: 'name' });
  });

  it('has no status until a tab is chosen', () => {
    expect(metricListParams(undefined, request).status).toBeUndefined();
  });
});

describe('metricsBody', () => {
  const loaded = { isPending: false, isError: false, isPlaceholderData: false, data: { total: 3 } };

  it.each([
    ['the table once loaded', {}, 'table'],
    ['loading until the first answer', { isPending: true, data: undefined }, 'loading'],
    ['the error, over older rows too', { isError: true }, 'error'],
    ['empty when nothing matches', { data: { total: 0 } }, 'empty'],
    ['the previous rows while the next ones load', { isPlaceholderData: true }, 'table'],
    ['loading, not the previous emptiness, while the next rows load', { isPlaceholderData: true, data: { total: 0 } }, 'loading']
  ] as const)('shows %s', (_, query, body) => {
    expect(metricsBody({ ...loaded, ...query })).toBe(body);
  });
});

describe('isCertifiable', () => {
  it.each([
    ['a draft', { status: 'draft', published_version_id: undefined }, true],
    ['a certified metric with a pending version', { pending_version_id: 12 }, true],
    ['a certified metric without one', {}, false],
    ['a broken metric', { status: 'broken' }, false],
    ['a broken metric with a pending version', { status: 'broken', pending_version_id: 12 }, false]
  ])('%s', (_, overrides, expected) => {
    expect(isCertifiable(aMetric(overrides))).toBe(expected);
  });
});

describe('certifiableIds', () => {
  it('keeps the order of the rows', () => {
    const metrics = [aMetric({ id: 3, pending_version_id: 12 }), aMetric({ id: 1 }), aMetric({ id: 2, status: 'draft' })];

    expect(certifiableIds(metrics)).toEqual([3, 2]);
  });

  it('is empty without metrics', () => {
    expect(certifiableIds([])).toEqual([]);
  });
});

describe('scanSummary', () => {
  const report = { created: 5, evidenceUpdated: 12, broken: 1, recovered: 2, cardinalitiesInferred: 3, skippedWidgets: 4 };

  it('tells what the scan changed', () => {
    expect(scanSummary(report)).toBe('Created 5 drafts, updated 12, 1 broken, 2 recovered');
  });

  it('counts one draft', () => {
    expect(scanSummary({ ...report, created: 1 })).toBe('Created 1 draft, updated 12, 1 broken, 2 recovered');
  });
});

describe('emptyMetricsText', () => {
  const some = { draft: 0, certified: 3, broken: 0 };
  const none = { draft: 0, certified: 0, broken: 0 };

  it.each([
    ['draft', 'No metrics waiting for review'],
    ['certified', 'No certified metrics'],
    ['broken', 'No broken metrics']
  ] as const)('%s → %s', (tab, text) => {
    expect(emptyMetricsText({ tab, keyword: '', counts: some, isAdmin: true })).toBe(text);
  });

  it('says what to do to an admin without any metric', () => {
    expect(emptyMetricsText({ tab: 'certified', keyword: '', counts: none, isAdmin: true })).toBe(
      'No metrics yet — run Rescan or create one'
    );
    expect(emptyMetricsText({ tab: 'certified', keyword: '', counts: none, isAdmin: false })).toBe('No metrics yet');
  });

  it('does not claim there is no metric while a count is unknown', () => {
    expect(emptyMetricsText({ tab: 'draft', keyword: '', counts: { ...none, broken: undefined }, isAdmin: true })).toBe(
      'No metrics waiting for review'
    );
  });

  it('says that a search found nothing', () => {
    expect(emptyMetricsText({ tab: 'draft', keyword: 'rev', counts: some, isAdmin: true })).toBe('No metrics found');
    expect(emptyMetricsText({ tab: 'draft', keyword: '  ', counts: some, isAdmin: true })).toBe('No metrics waiting for review');
  });
});
