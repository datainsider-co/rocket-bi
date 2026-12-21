import type { KyInstance } from 'ky';
import { token, type DiModule } from '@/core/di/Container';
import { ApiClient } from '@/core/http/tokens';
import { asArray, asNumber, asRecord, asString, isRecord, withoutUndefined } from '@/core/json/json';

export interface AuthorizeRequest {
  clientId: string;
  redirectUri: string;
  codeChallenge: string;
  codeChallengeMethod: string;
  state?: string;
  scope?: string;
  resource?: string;
}

export interface AuthorizeCheck {
  clientName: string;
  redirectUri: string;
  username: string;
  organizationName: string;
}

export interface ConnectedApp {
  clientId: string;
  clientName: string;
  grantedAt: number;
  /** Unset when the app was never used. */
  lastUsedAt?: number;
}

export interface OAuthService {
  /** Validates the request and says who would be granting access. Fails for an unknown client or unregistered redirect uri. */
  check(request: AuthorizeRequest): Promise<AuthorizeCheck>;
  /** Grants access; resolves to the url to send the browser to (the client's redirect uri with the code). */
  approve(request: AuthorizeRequest): Promise<string>;
  listGrants(): Promise<ConnectedApp[]>;
  revoke(clientId: string): Promise<void>;
}

export const OAuthService = token<OAuthService>('OAuthService');

/** `state` is only part of the approve call: `check` has nothing to do with it. */
function toCheckBody(request: AuthorizeRequest) {
  return withoutUndefined({
    client_id: request.clientId,
    redirect_uri: request.redirectUri,
    code_challenge: request.codeChallenge,
    code_challenge_method: request.codeChallengeMethod,
    scope: request.scope,
    resource: request.resource
  });
}

function toConnectedApp(json: Record<string, unknown>): ConnectedApp {
  const app: ConnectedApp = {
    clientId: asString(json['client_id']),
    clientName: asString(json['client_name']),
    grantedAt: asNumber(json['granted_at'])
  };
  if (typeof json['last_used_at'] === 'number') app.lastUsedAt = json['last_used_at'];
  return app;
}

export class HttpOAuthService implements OAuthService {
  constructor(private readonly http: KyInstance) {}

  async check(request: AuthorizeRequest): Promise<AuthorizeCheck> {
    const json = asRecord(await this.http.post('oauth/authorize/check', { json: toCheckBody(request) }).json());
    return {
      clientName: asString(json['client_name']),
      redirectUri: asString(json['redirect_uri']),
      username: asString(json['username']),
      organizationName: asString(json['organization_name'])
    };
  }

  async approve(request: AuthorizeRequest): Promise<string> {
    const body = withoutUndefined({ ...toCheckBody(request), state: request.state });
    const json = asRecord(await this.http.post('oauth/authorize/approve', { json: body }).json());
    return asString(json['redirect_to']);
  }

  async listGrants(): Promise<ConnectedApp[]> {
    return asArray(await this.http.get('oauth/grants').json()).filter(isRecord).map(toConnectedApp);
  }

  async revoke(clientId: string): Promise<void> {
    await this.http.delete(`oauth/grants/${encodeURIComponent(clientId)}`);
  }
}

export const OAuthModule: DiModule = di => {
  di.bindSingleton(OAuthService, d => new HttpOAuthService(d.get(ApiClient)));
};
