import { Request } from 'express';
import { ExtractJwt, JwtFromRequestFunction } from 'passport-jwt';

interface CookieBearingRequest extends Request {
  cookies: Record<string, string | undefined>;
}

const bearerExtractor = ExtractJwt.fromAuthHeaderAsBearerToken();

/**
 * Dual-Token Extractor:
 * 1. First checks the HttpOnly cookie (`kss_access_token` by default) for Next.js browser requests.
 * 2. Falls back to `Authorization: Bearer <token>` for Swagger UI, cURL harnesses, and API clients.
 */
export function createDualJwtExtractor(cookieName: string): JwtFromRequestFunction {
  return (req: Request): string | null => {
    const cookieReq = req as CookieBearingRequest;
    const cookieToken = cookieReq.cookies?.[cookieName];
    if (typeof cookieToken === 'string' && cookieToken.trim().length > 0) {
      return cookieToken.trim();
    }
    return bearerExtractor(req);
  };
}
