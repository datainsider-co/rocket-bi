import { describe, expect, it } from 'vitest';
import { ApiError } from '@/shared/http/ApiError';
import { isRefusedLinkError } from './shareLink';

describe('isRefusedLinkError', () => {
  it.each([
    ['a token for something else', new ApiError('no permission', 401, 'not_allowed')],
    ['a forbidden item', new ApiError('forbidden', 403, 'unknown')],
    ['an unknown or revoked token', new ApiError('login required', 401, 'not_authenticated')],
    ['a missing item', new ApiError('gone', 404, 'unknown')],
    ['a missing item sent with another status', new ApiError('gone', 400, 'not_found')]
  ])('is true for %s', (_, error) => {
    expect(isRefusedLinkError(error)).toBe(true);
  });

  it.each([
    ['a server error', new ApiError('oops', 500, 'internal_error')],
    ['no connection', new ApiError('Cannot connect to the server', 0, 'network_error')],
    ['any other error', new Error('not_allowed')],
    ['no error', null]
  ])('is false for %s', (_, error) => {
    expect(isRefusedLinkError(error)).toBe(false);
  });
});
