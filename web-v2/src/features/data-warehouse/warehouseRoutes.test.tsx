import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { SemanticService } from '@/core/semantic/SemanticService';
import { clearSession, saveSession } from '@/core/session/session';
import { fakeAuthenticationService, renderAppAt } from '@/features/auth/testing';
import { aMetricDetail, anAdmin, fakeSemanticService } from './metrics/testing';

beforeEach(() => saveSession('ssid-1', 60));
afterEach(() => clearSession());

describe('Data Warehouse routes', () => {
  it.each([
    ['/data-warehouse/databases/all', 'All Databases'],
    ['/data-warehouse/schema', 'Schema'],
    ['/data-warehouse/query-editor', 'Query Analysis'],
    ['/data-warehouse/relationship', 'Relationship'],
    ['/data-warehouse/metrics', 'Metrics']
  ])('%s shows %s', async (path, title) => {
    renderAppAt(path, fakeAuthenticationService());

    expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument();
  });

  it.each(['/data-warehouse', '/data-warehouse/databases', '/data-warehouse/databases/trash', '/data-management/schema'])(
    '%s goes to the database listing',
    async path => {
      const router = renderAppAt(path, fakeAuthenticationService());

      await waitFor(() => expect(router.state.location.pathname).toBe('/data-warehouse/databases/all'));
      expect(await screen.findByRole('heading', { name: 'All Databases' })).toBeInTheDocument();
    }
  );
});

describe('metric routes', () => {
  const asAdmin = () => fakeAuthenticationService({}, anAdmin());
  const NO_PERMISSION = "You don't have permission to edit metrics";

  it('/data-warehouse/metrics/:id shows that metric to everyone', async () => {
    const get = vi.fn<SemanticService['get']>(async id => aMetricDetail({ id, display_name: 'Net revenue' }));
    renderAppAt('/data-warehouse/metrics/7', fakeAuthenticationService(), [
      di => di.bindValue(SemanticService, fakeSemanticService({ get }))
    ]);

    expect(await screen.findByRole('heading', { name: /Net revenue/ })).toBeInTheDocument();
    expect(get.mock.calls[0]?.[0]).toBe(7);
  });

  it.each([
    ['/data-warehouse/metrics/new', 'New metric'],
    ['/data-warehouse/metrics/7/edit', 'Edit metric']
  ])('%s shows the form to an admin', async (path, title) => {
    renderAppAt(path, asAdmin());

    expect(await screen.findByRole('heading', { name: title })).toBeInTheDocument();
    expect(screen.queryByText(NO_PERMISSION)).not.toBeInTheDocument();
  });

  it.each(['/data-warehouse/metrics/new', '/data-warehouse/metrics/7/edit'])('%s is refused to anyone else', async path => {
    renderAppAt(path, fakeAuthenticationService());

    expect(await screen.findByText(NO_PERMISSION)).toBeInTheDocument();
    expect(screen.queryByRole('heading', { name: /metric$/ })).not.toBeInTheDocument();
  });

  it.each(['abc', '0', '-5', '1.5', 'revenue-7'].flatMap(id => [`/data-warehouse/metrics/${id}`, `/data-warehouse/metrics/${id}/edit`]))(
    '%s is not found',
    async path => {
      renderAppAt(path, asAdmin());

      expect(await screen.findByText('Page not found')).toBeInTheDocument();
    }
  );
});
