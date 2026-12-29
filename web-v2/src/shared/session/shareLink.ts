import { ApiErrorReason, isApiError } from '@/shared/http/ApiError';

/** Shown to a visitor whose share link opens nothing: revoked, unknown, or made for something else. */
export const INVALID_SHARE_LINK_MESSAGE = "This link is no longer valid or doesn't give access";

const REFUSED_STATUSES: readonly number[] = [403, 404];
/** `not_authenticated` is the server's answer to a visitor whose token is unknown or revoked. */
const REFUSED_REASONS: readonly string[] = ['not_allowed', 'not_found', ApiErrorReason.notAuthenticated];

/** Whether a visitor's request failed because of their link, not because of the server or the connection. */
export function isRefusedLinkError(error: unknown): boolean {
  return isApiError(error) && (REFUSED_STATUSES.includes(error.status) || REFUSED_REASONS.includes(error.reason));
}
