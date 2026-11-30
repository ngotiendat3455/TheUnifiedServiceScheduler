import { Request } from 'express';
import { createDualJwtExtractor } from './dual-jwt.extractor';

describe('createDualJwtExtractor', () => {
  const extractor = createDualJwtExtractor('kss_access_token');

  it('prefers HttpOnly cookie token when both cookie and Bearer header are present', () => {
    const mockReq = {
      cookies: { kss_access_token: 'cookie-jwt-token' },
      headers: { authorization: 'Bearer header-jwt-token' },
    } as unknown as Request;

    expect(extractor(mockReq)).toBe('cookie-jwt-token');
  });

  it('falls back to Authorization Bearer token when cookie is absent', () => {
    const mockReq = {
      cookies: {},
      headers: { authorization: 'Bearer header-jwt-token' },
    } as unknown as Request;

    expect(extractor(mockReq)).toBe('header-jwt-token');
  });

  it('returns null when neither cookie nor Bearer token is provided', () => {
    const mockReq = {
      cookies: {},
      headers: {},
    } as unknown as Request;

    expect(extractor(mockReq)).toBeNull();
  });
});
