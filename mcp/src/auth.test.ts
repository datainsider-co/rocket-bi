import { describe, expect, it } from 'vitest';
import { invalidTokenHeader, protectedResourceMetadata, unauthorizedHeader } from './auth.ts';

const config = { apiUrl: 'http://api', webUrl: 'http://web', publicUrl: 'http://localhost:8000', issuer: 'http://localhost:8000' };

describe('protectedResourceMetadata', () => {
  it('names the /mcp resource and its authorization server', () => {
    expect(protectedResourceMetadata(config)).toEqual({
      resource: 'http://localhost:8000/mcp',
      authorization_servers: ['http://localhost:8000'],
      bearer_methods_supported: ['header'],
      scopes_supported: ['mcp']
    });
  });

  it('strips trailing slashes from the public URL and the issuer', () => {
    const metadata = protectedResourceMetadata({ ...config, publicUrl: 'https://bi.example.com//', issuer: 'https://login.example.com/' });
    expect(metadata.resource).toBe('https://bi.example.com/mcp');
    expect(metadata.authorization_servers).toEqual(['https://login.example.com']);
  });
});

describe('unauthorizedHeader', () => {
  it('points to the protected resource metadata', () => {
    expect(unauthorizedHeader(config)).toBe('Bearer resource_metadata="http://localhost:8000/.well-known/oauth-protected-resource"');
  });

  it('strips trailing slashes from the public URL', () => {
    expect(unauthorizedHeader({ ...config, publicUrl: 'http://localhost:8000/' })).toBe(
      'Bearer resource_metadata="http://localhost:8000/.well-known/oauth-protected-resource"'
    );
  });
});

describe('invalidTokenHeader', () => {
  it('says the token is invalid and points to the protected resource metadata', () => {
    expect(invalidTokenHeader({ ...config, publicUrl: 'http://localhost:8000/' })).toBe(
      'Bearer error="invalid_token", resource_metadata="http://localhost:8000/.well-known/oauth-protected-resource"'
    );
  });
});
