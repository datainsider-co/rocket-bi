import { describe, expect, it } from 'vitest';
import { Directory } from '@/core/directory/Directory';
import { ApiError } from '@/shared/http/ApiError';
import { INVALID_SHARE_LINK_MESSAGE } from '@/shared/session/shareLink';
import { sharedFolderErrorMessage, sharedItemPath } from './sharedFolder.utils';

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
