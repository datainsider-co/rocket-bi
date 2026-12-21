import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { act, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { LoginResponse } from '@/core/auth/LoginResponse';
import type { Metric } from '@/core/semantic/Metric';
import { SemanticService, type MetricPage } from '@/core/semantic/SemanticService';
import { clearSession, saveSession } from '@/core/session/session';
import { fakeAuthenticationService, renderAppAt } from '@/features/auth/testing';
import { ApiError } from '@/shared/http/ApiError';
import { aMetric, anAdmin, definitionJson, fakeSemanticService } from '../testing';

type List = SemanticService['list'];
type Params = Parameters<List>[0];

const aDraft = (id: number, display_name: string) =>
  aMetric({ id, name: `m_${id}`, display_name, status: 'draft', published_version_id: undefined });
const NET = aDraft(1, 'Net revenue');
const GROSS = aDraft(2, 'Gross revenue');
const DRAFTS = [NET, GROSS, aDraft(3, 'Orders')];
const CERTIFIED = [aMetric({ id: 7 }), aMetric({ id: 8, name: 'cost', display_name: 'Cost', pending_version_id: 12 })];

/** `GET /semantic/metrics` over what `metrics` gives at the time of each call. */
function pageOf(metrics: readonly Metric[], { status, keyword = '', from, size }: Params): MetricPage {
  const found = metrics.filter(metric => (!status || metric.status === status) && metric.displayName.toLowerCase().includes(keyword));
  return { total: found.length, data: found.slice(from, from + size) };
}

/** A server whose metrics can change (`setMetrics`). */
function aServer(initial: readonly Metric[]) {
  let metrics = initial;
  return {
    list: vi.fn<List>(async params => pageOf(metrics, params)),
    setMetrics: (next: readonly Metric[]) => {
      metrics = next;
    }
  };
}

const listOf = (metrics: readonly Metric[]) => aServer(metrics).list;

function setup(overrides: Partial<SemanticService>, user = anAdmin()) {
  const service = fakeSemanticService(overrides);
  const router = renderAppAt('/data-warehouse/metrics', fakeAuthenticationService({}, user), [di => di.bindValue(SemanticService, service)]);
  return { router, service, user: userEvent.setup() };
}

/** The pages of rows asked for; counts ask for one row. */
const pagesAsked = (list: SemanticService['list']) =>
  vi.mocked(list).mock.calls.map(([params]) => params).filter(params => params.size === 20);

const pick = async (user: ReturnType<typeof userEvent.setup>, name: string) =>
  user.click(await screen.findByRole('checkbox', { name: `Select ${name}` }));

const CERTIFY = /Certify \d+ selected/;

beforeEach(() => saveSession('ssid-1', 60));
afterEach(() => clearSession());

describe('MetricsPage tabs', () => {
  it('opens on the drafts, those most widgets compute first', async () => {
    const { service } = setup({ list: listOf([...DRAFTS, ...CERTIFIED]) });

    expect(await screen.findByRole('link', { name: 'Net revenue' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Draft 3', selected: true })).toBeInTheDocument();
    expect(await screen.findByRole('tab', { name: 'Certified 2' })).toBeInTheDocument();
    expect(pagesAsked(service.list)).toEqual([{ status: 'draft', sort: 'widget_count', from: 0, size: 20, keyword: undefined }]);
  });

  it('opens on the certified metrics, by name, without any draft', async () => {
    const { service } = setup({ list: listOf(CERTIFIED) });

    expect(await screen.findByRole('link', { name: 'Cost' })).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Certified 2', selected: true })).toBeInTheDocument();
    expect(pagesAsked(service.list)).toEqual([expect.objectContaining({ status: 'certified', sort: 'name' })]);
  });

  describe('while the drafts are being counted', () => {
    /** The count of drafts waits for `answer`; everything else is immediate. */
    function slowDraftCount() {
      let answer = () => {};
      const counted = new Promise<void>(resolve => (answer = resolve));
      const list = vi.fn<List>(async params => {
        if (params.status === 'draft' && params.size === 1) await counted;
        return pageOf([...DRAFTS, ...CERTIFIED], params);
      });
      return { list, answer: () => act(async () => answer()) };
    }

    it('shows no tab rather than one it may have to leave', async () => {
      const { list, answer } = slowDraftCount();
      const { service } = setup({ list });

      expect(await screen.findByRole('tab', { name: 'Certified 2' })).toBeInTheDocument();
      expect(screen.queryByRole('tab', { selected: true })).not.toBeInTheDocument();
      expect(pagesAsked(service.list)).toEqual([]);

      await answer();

      expect(await screen.findByRole('tab', { name: 'Draft 3', selected: true })).toBeInTheDocument();
      expect(pagesAsked(service.list).map(params => params.status)).toEqual(['draft']);
    });

    it('keeps the tab the user picked', async () => {
      const { list, answer } = slowDraftCount();
      const { user } = setup({ list });

      await user.click(await screen.findByRole('tab', { name: 'Certified 2' }));
      expect(await screen.findByRole('link', { name: 'Cost' })).toBeInTheDocument();
      await answer();

      expect(await screen.findByRole('tab', { name: 'Draft 3' })).toBeInTheDocument();
      expect(screen.getByRole('tab', { name: 'Certified 2', selected: true })).toBeInTheDocument();
    });
  });

  it('works without the counts', async () => {
    const list = vi.fn<List>(async params => {
      if (params.size === 1) throw new ApiError('Failed to count', 500, 'internal_error');
      return pageOf([...DRAFTS, ...CERTIFIED], params);
    });
    const { user } = setup({ list });

    expect(await screen.findByRole('link', { name: 'Cost' })).toBeInTheDocument();
    await user.click(screen.getByRole('tab', { name: 'Draft' }));

    expect(await screen.findByRole('link', { name: 'Net revenue' })).toBeInTheDocument();
  });

  it('retries after an error', async () => {
    const server = aServer(CERTIFIED);
    let isDown = true;
    const list = vi.fn<List>(async params => {
      if (isDown) throw new ApiError('Failed to fetch', 500, 'internal_error');
      return server.list(params);
    });
    const { user } = setup({ list });

    expect(await screen.findByText('Failed to fetch')).toBeInTheDocument();
    isDown = false;
    await user.click(screen.getByRole('button', { name: 'Try Again' }));

    expect(await screen.findByRole('link', { name: 'Cost' })).toBeInTheDocument();
    expect(await screen.findByRole('tab', { name: 'Certified 2' })).toBeInTheDocument();
  });

  it('searches once typing pauses, in every tab', async () => {
    const { service, user } = setup({ list: listOf([...DRAFTS, ...CERTIFIED]) });
    await screen.findByRole('link', { name: 'Orders' });

    await user.type(screen.getByRole('textbox', { name: 'Search metrics' }), 'rev');

    await waitFor(() => expect(screen.queryByRole('link', { name: 'Orders' })).not.toBeInTheDocument());
    expect(screen.getByRole('link', { name: 'Gross revenue' })).toBeInTheDocument();
    expect(pagesAsked(service.list).map(params => params.keyword)).toEqual([undefined, 'rev']);

    await user.click(screen.getByRole('tab', { name: 'Certified 2' }));
    expect(await screen.findByRole('link', { name: 'Revenue' })).toBeInTheDocument();
    expect(screen.queryByRole('link', { name: 'Cost' })).not.toBeInTheDocument();
  });

  it('tells an admin how to start', async () => {
    setup({});

    expect(await screen.findByText('No metrics yet — run Rescan or create one')).toBeInTheDocument();
  });
});

describe('MetricsPage rows', () => {
  it('opens a metric, once', async () => {
    const { router, user } = setup({ list: listOf(CERTIFIED) });

    await user.click(await screen.findByRole('link', { name: 'Cost' }));
    await waitFor(() => expect(router.state.location.pathname).toBe('/data-warehouse/metrics/8'));
    await act(() => router.navigate(-1));

    expect(router.state.location.pathname).toBe('/data-warehouse/metrics');
    await user.click(await screen.findByText('cost'));
    await waitFor(() => expect(router.state.location.pathname).toBe('/data-warehouse/metrics/8'));
  });

  it('shows the value of the last full month', async () => {
    const query = vi.fn<SemanticService['query']>(async () => ({ headers: ['revenue'], records: [[1200]] }));
    setup({ list: listOf([aMetric({ id: 7 })]), query });

    expect(await screen.findByText('$1,200.00')).toBeInTheDocument();
    expect(query.mock.calls[0]?.[0]).toMatchObject({ metricIds: [7], timeRange: { from: expect.stringMatching(/-01$/) } });
  });

  it('does not ask for the value of a metric without a time field, nor let it affect the others', async () => {
    const query = vi.fn<SemanticService['query']>(async () => ({ headers: ['cost'], records: [[30]] }));
    const timeless = aMetric({ id: 9, display_name: 'Timeless', definition: definitionJson({ time_field: undefined }) });
    setup({ list: listOf([timeless, ...CERTIFIED]), query });

    expect(await screen.findByLabelText('No value: This metric has no time field')).toHaveTextContent('—');
    await waitFor(() => expect(screen.getAllByText('$30.00')).toHaveLength(2));
    expect(query.mock.calls.map(([request]) => request.metricIds)).toEqual([[7], [8]]);
  });

  describe('of a ratio', () => {
    const ratio = aMetric({ id: 9, display_name: 'Margin', definition: { class_name: 'ratio', numerator_id: 7, denominator_id: 8 } });
    const timeless = aMetric({ id: 8, display_name: 'Cost', definition: definitionJson({ time_field: undefined }) });

    it('has no value when a component has no time field', async () => {
      const query = vi.fn<SemanticService['query']>(async () => ({ headers: [], records: [[1]] }));
      setup({ list: listOf([aMetric({ id: 7 }), timeless, ratio]), query });

      expect(await screen.findByLabelText('No value: "Cost" has no time field')).toBeInTheDocument();
      expect(screen.getByText('Revenue ÷ Cost')).toBeInTheDocument();
      expect(query.mock.calls.map(([request]) => request.metricIds)).toEqual([[7]]);
    });

    it('leaves it to the server when the components cannot be loaded', async () => {
      const query = vi.fn<SemanticService['query']>(async () => ({ headers: ['margin'], records: [[0.5]] }));
      const list = vi.fn<List>(async params => {
        if (params.size === 1000) throw new ApiError('Failed to fetch', 500, 'internal_error');
        return pageOf([ratio], params);
      });
      setup({ list, query });

      expect(await screen.findByText('$0.50')).toBeInTheDocument();
      expect(screen.getByText('#7 ÷ #8')).toBeInTheDocument();
    });
  });

  it('is read-only for those who are not admins', async () => {
    setup({ list: listOf([...DRAFTS, ...CERTIFIED]) }, new LoginResponse());

    expect(await screen.findByRole('link', { name: 'Net revenue' })).toBeInTheDocument();
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: /Rescan/ })).not.toBeInTheDocument();
  });
});

describe('MetricsPage certify', () => {
  it('certifies the picked metrics, then reloads', async () => {
    const server = aServer(DRAFTS);
    const certify = vi.fn<SemanticService['certify']>(async () => {
      server.setMetrics([aDraft(3, 'Orders')]);
      return [];
    });
    const { user } = setup({ list: server.list, certify });

    await pick(user, 'Net revenue');
    await pick(user, 'Gross revenue');
    await user.click(screen.getByRole('button', { name: /Certify 2 selected/ }));

    expect(await screen.findByText('Certified 2 metrics')).toBeInTheDocument();
    expect(certify).toHaveBeenCalledWith([1, 2]);
    expect(await screen.findByRole('tab', { name: 'Draft 1', selected: true })).toBeInTheDocument();
    await waitFor(() => expect(screen.queryByRole('link', { name: 'Net revenue' })).not.toBeInTheDocument());
    expect(screen.queryByRole('button', { name: CERTIFY })).not.toBeInTheDocument();
  });

  it("shows the server's message and keeps the selection when it refuses", async () => {
    const certify = vi.fn<SemanticService['certify']>(async () => {
      throw new ApiError("metric 'm_1' is broken: column gone", 400, 'bad_request');
    });
    const { user } = setup({ list: listOf(DRAFTS), certify });

    await pick(user, 'Net revenue');
    await pick(user, 'Orders');
    await user.click(screen.getByRole('button', { name: /Certify 2 selected/ }));

    expect(await screen.findByText("metric 'm_1' is broken: column gone")).toBeInTheDocument();
    expect(screen.getByRole('checkbox', { name: 'Select Net revenue' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Select Orders' })).toBeChecked();
    expect(screen.getByRole('checkbox', { name: 'Select Gross revenue' })).not.toBeChecked();
    expect(screen.getByRole('button', { name: /Certify 2 selected/ })).toBeInTheDocument();
  });

  it('stays on Draft once its last metric is certified', async () => {
    const server = aServer([NET, ...CERTIFIED]);
    const certify = vi.fn<SemanticService['certify']>(async () => {
      server.setMetrics(CERTIFIED);
      return [];
    });
    const { user } = setup({ list: server.list, certify });

    await pick(user, 'Net revenue');
    await user.click(screen.getByRole('button', { name: CERTIFY }));

    expect(await screen.findByText('No metrics waiting for review')).toBeInTheDocument();
    expect(screen.getByRole('tab', { name: 'Draft 0', selected: true })).toBeInTheDocument();
    expect(screen.getByText('Certified 1 metric')).toBeInTheDocument();
  });

  it('goes back to a page with rows once the last page is certified', async () => {
    const twenty = Array.from({ length: 20 }, (_, index) => aDraft(index + 100, `Draft ${index}`));
    const server = aServer([...twenty, NET]);
    const certify = vi.fn<SemanticService['certify']>(async () => {
      server.setMetrics(twenty);
      return [];
    });
    const { user } = setup({ list: server.list, certify });

    await user.click(await screen.findByRole('listitem', { name: '2' }));
    await pick(user, 'Net revenue');
    await user.click(screen.getByRole('button', { name: CERTIFY }));

    expect(await screen.findByRole('link', { name: 'Draft 0' })).toBeInTheDocument();
    expect(screen.getByRole('listitem', { name: '1' })).toHaveClass('ant-pagination-item-active');
  });
});

describe('MetricsPage selection', () => {
  const many = Array.from({ length: 21 }, (_, index) => aDraft(index + 100, `Draft ${index}`));

  it('is dropped with the page', async () => {
    const { user } = setup({ list: listOf(many) });
    await pick(user, 'Draft 0');
    expect(screen.getByRole('button', { name: /Certify 1 selected/ })).toBeInTheDocument();

    await user.click(screen.getByRole('listitem', { name: '2' }));
    expect(await screen.findByRole('link', { name: 'Draft 20' })).toBeInTheDocument();
    expect(screen.queryByRole('button', { name: CERTIFY })).not.toBeInTheDocument();

    await user.click(screen.getByRole('listitem', { name: '1' }));
    expect(await screen.findByRole('checkbox', { name: 'Select Draft 0' })).not.toBeChecked();
  });

  it('is dropped with the tab', async () => {
    const { user } = setup({ list: listOf([...DRAFTS, ...CERTIFIED]) });
    await pick(user, 'Net revenue');

    await user.click(screen.getByRole('tab', { name: 'Certified 2' }));
    await pick(user, 'Cost');
    expect(screen.getByRole('button', { name: /Certify 1 selected/ })).toBeInTheDocument();

    await user.click(screen.getByRole('tab', { name: 'Draft 3' }));
    expect(await screen.findByRole('checkbox', { name: 'Select Net revenue' })).not.toBeChecked();
    expect(screen.queryByRole('button', { name: CERTIFY })).not.toBeInTheDocument();
  });

  it('is dropped by a search', async () => {
    const { user } = setup({ list: listOf(DRAFTS) });
    await pick(user, 'Net revenue');

    await user.type(screen.getByRole('textbox', { name: 'Search metrics' }), 'net');

    await waitFor(() => expect(screen.queryByRole('link', { name: 'Orders' })).not.toBeInTheDocument());
    expect(screen.getByRole('checkbox', { name: 'Select Net revenue' })).not.toBeChecked();
    expect(screen.queryByRole('button', { name: CERTIFY })).not.toBeInTheDocument();
  });
});

describe('MetricsPage actions', () => {
  it('rescans, then reloads', async () => {
    const server = aServer([]);
    let finish = () => {};
    const scan = vi.fn<SemanticService['scan']>(async () => {
      await new Promise<void>(resolve => (finish = resolve));
      server.setMetrics(DRAFTS);
      return { created: 3, evidenceUpdated: 12, broken: 1, recovered: 2, cardinalitiesInferred: 0, skippedWidgets: 0 };
    });
    const { user } = setup({ list: server.list, scan });

    await user.click(await screen.findByRole('button', { name: /Rescan/ }));
    await user.click(screen.getByRole('button', { name: /Rescan/ }));
    expect(scan).toHaveBeenCalledOnce();
    await act(async () => finish());

    expect(await screen.findByText('Created 3 drafts, updated 12, 1 broken, 2 recovered')).toBeInTheDocument();
    expect(await screen.findByRole('tab', { name: 'Draft 3' })).toBeInTheDocument();
  });

  it('says when a scan is already running', async () => {
    const message = 'a metric scan is already running for this organization';
    const scan = vi.fn<SemanticService['scan']>(async () => {
      throw new ApiError(message, 400, 'bad_request');
    });
    const { user } = setup({ scan });

    await user.click(await screen.findByRole('button', { name: /Rescan/ }));

    expect(await screen.findByText(message)).toBeInTheDocument();
  });

  it('opens the form of a new metric', async () => {
    const { router, user } = setup({});

    await user.click(await screen.findByRole('button', { name: 'New metric' }));

    await waitFor(() => expect(router.state.location.pathname).toBe('/data-warehouse/metrics/new'));
  });
});
