/** Calls the RocketBI API as the user who owns the token. */

export const SESSION_INVALID = 'RocketBI authorization expired or revoked, reconnect RocketBI in your AI client';

export class RocketBiError extends Error {
  readonly status: number;

  constructor(status: number, message: string) {
    super(message);
    this.name = 'RocketBiError';
    this.status = status;
  }
}

/** What the tools need from RocketBI; tests pass a fake. */
export interface RocketBi {
  get<T>(path: string): Promise<T>;
  post<T>(path: string, body: unknown): Promise<T>;
}

/**
 * Sends the OAuth access token as `Authorization: Bearer <token>`. Bodies are sent and
 * returned as the server writes them (snake_case); no key is converted.
 */
export class RocketBiClient implements RocketBi {
  private readonly baseUrl: string;
  private readonly token: string;
  private readonly fetchFn: typeof fetch;

  constructor(baseUrl: string, token: string, fetchFn: typeof fetch = fetch) {
    this.baseUrl = baseUrl.replace(/\/+$/, '');
    this.token = token;
    this.fetchFn = fetchFn;
  }

  get<T>(path: string): Promise<T> {
    return this.send<T>('GET', path);
  }

  post<T>(path: string, body: unknown): Promise<T> {
    return this.send<T>('POST', path, body);
  }

  private async send<T>(method: string, path: string, body?: unknown): Promise<T> {
    const headers: Record<string, string> = { Authorization: `Bearer ${this.token}`, Accept: 'application/json' };
    if (body !== undefined) headers['Content-Type'] = 'application/json';
    const response = await this.fetchFn(`${this.baseUrl}${path}`, {
      method,
      headers,
      ...(body === undefined ? {} : { body: JSON.stringify(body) })
    });
    const text = await response.text();
    if (response.status === 401) throw new RocketBiError(401, SESSION_INVALID);
    if (!response.ok) throw new RocketBiError(response.status, this.scrub(errorMessage(text, response.status)));
    return (text ? JSON.parse(text) : undefined) as T;
  }

  /** Never lets the token reach a message. */
  private scrub(message: string): string {
    return this.token ? message.split(this.token).join('***') : message;
  }
}

/** RocketBI errors are `{ code, reason, message }`; anything else is reported by status. */
function errorMessage(text: string, status: number): string {
  try {
    const json: unknown = JSON.parse(text);
    if (json && typeof json === 'object' && 'message' in json && typeof json.message === 'string' && json.message) {
      return json.message;
    }
  } catch {
    // not JSON
  }
  return `RocketBI request failed with HTTP ${status}`;
}
