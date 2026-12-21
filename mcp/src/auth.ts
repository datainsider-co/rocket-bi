/** OAuth resource server pieces (RFC 9728), pure so they are easy to test. */

export interface AuthConfig {
  /** Public origin of this service as clients see it, e.g. http://localhost:8000 */
  publicUrl: string;
  /** Issuer of the authorization server (RocketBI), by default the same origin as `publicUrl` */
  issuer: string;
}

export interface ProtectedResourceMetadata {
  resource: string;
  authorization_servers: string[];
  bearer_methods_supported: ['header'];
  scopes_supported: ['mcp'];
}

const trimSlashes = (url: string): string => url.replace(/\/+$/, '');

export function protectedResourceMetadata(config: AuthConfig): ProtectedResourceMetadata {
  return {
    resource: `${trimSlashes(config.publicUrl)}/mcp`,
    authorization_servers: [trimSlashes(config.issuer)],
    bearer_methods_supported: ['header'],
    scopes_supported: ['mcp']
  };
}

/** `WWW-Authenticate` of a 401: tells the client where to find the metadata. */
export function unauthorizedHeader(config: AuthConfig): string {
  return `Bearer resource_metadata="${trimSlashes(config.publicUrl)}/.well-known/oauth-protected-resource"`;
}

/** `WWW-Authenticate` of a 401 for an expired or revoked token (RFC 6750 §3): the client refreshes or reconnects. */
export function invalidTokenHeader(config: AuthConfig): string {
  return `Bearer error="invalid_token", resource_metadata="${trimSlashes(config.publicUrl)}/.well-known/oauth-protected-resource"`;
}
