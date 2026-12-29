import { describe, expect, it } from 'vitest';
import { Directory } from '@/core/directory/Directory';
import { ApiError } from '@/shared/http/ApiError';
import { INVALID_SHARE_LINK_MESSAGE } from '@/shared/session/shareLink';
import { sharedFolderError, sharedFolderErrorMessage, sharedItemPath } from './sharedFolder.utils';

const SALES = new Directory({ id: 8, name: 'Sales', directory_type: 'directory' });
const KPI = new Directory({ id: 3, name: 'KPI', directory_type: 'dashboard', dashboard_id: 5 });
const QUERY = new Directory({ id: 4, name: 'Top customers', directory_type: 'queries', dashboard_id: 6 });

describe('sharedItemPath', () => {
  it('opens a folder as a share link of its own', () => {
    expect(sharedItemPath(SALES, 'abc')).toBe('/shared/sales-8?token=abc');
  });

  it('opens a dashboard by its dashboard id', () => {
    expect(sharedItemPath(KPI, 'abc')).toBe('/dashboard/kpi-5?token=abc');
  });

  it('encodes the token, so it is read back as it was', () => {
    const path = sharedItemPath(SALES, 'a+b/c=');

    expect(path).toBe('/shared/sales-8?token=a%2Bb%2Fc%3D');
    expect(new URL(path ?? '', 'http://app.test').searchParams.get('token')).toBe('a+b/c=');
  });

  it('has no page for a saved query', () => {
    expect(sharedItemPath(QUERY, 'abc')).toBeUndefined();
  });
});

describe('sharedFolderErrorMessage', () => {
  it('blames the link when the server refuses it', () => {
    expect(sharedFolderErrorMessage(new ApiError('no permission', 401, 'not_allowed'))).toBe(INVALID_SHARE_LINK_MESSAGE);
  });

  it('keeps any other message', () => {
    expect(sharedFolderErrorMessage(new ApiError('Request timed out', 0, 'timeout'))).toBe('Request timed out');
  });
});

describe('sharedFolderError', () => {
  const refused = new ApiError('directory not found', 404, 'not_found');
  const failed = new ApiError('internal error', 500, 'internal_error');
  const timedOut = new ApiError('Request timed out', 0, 'timeout');

  it('is a refusal of either request first', () => {
    expect(sharedFolderError({ error: failed, data: undefined }, refused)).toBe(refused);
    expect(sharedFolderError({ error: refused, data: undefined }, failed)).toBe(refused);
    expect(sharedFolderError({ error: null, data: [] }, refused)).toBe(refused);
  });

  it("is the items' error before the folder's", () => {
    expect(sharedFolderError({ error: failed, data: undefined }, timedOut)).toBe(failed);
  });

  it("is the folder's error only while there are no items", () => {
    expect(sharedFolderError({ error: null, data: undefined }, failed)).toBe(failed);
    expect(sharedFolderError({ error: null, data: [] }, failed)).toBeUndefined();
  });

  it('is nothing when nothing failed', () => {
    expect(sharedFolderError({ error: null, data: undefined }, null)).toBeUndefined();
  });
});
