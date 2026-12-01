import { cookies } from 'next/headers';
import { AUTH_COOKIE_NAME, getApiBaseUrl, normalizeBackendError } from './api-client';
import { ActionEnvelope } from '@/types/scheduler';

export async function getAuthTokenFromCookie(): Promise<string | null> {
  const cookieStore = await cookies();
  return cookieStore.get(AUTH_COOKIE_NAME)?.value ?? null;
}

export async function serverBackendFetch<T>(
  path: string,
  options: {
    method?: string;
    body?: unknown;
    requireAuth?: boolean;
  } = {},
): Promise<ActionEnvelope<T>> {
  const token = await getAuthTokenFromCookie();
  if (options.requireAuth && !token) {
    return {
      success: false,
      data: null,
      error: {
        errorCode: 'UNAUTHORIZED',
        message: 'Phiên đăng nhập đã hết hạn. Vui lòng chọn Persona hoặc đăng nhập lại.',
        statusCode: 401,
      },
    };
  }

  try {
    const res = await fetch(`${getApiBaseUrl()}${path}`, {
      method: options.method ?? 'GET',
      headers: {
        'Content-Type': 'application/json',
        ...(token
          ? {
              Authorization: `Bearer ${token}`,
              Cookie: `${AUTH_COOKIE_NAME}=${token}`,
            }
          : {}),
      },
      ...(options.body !== undefined ? { body: JSON.stringify(options.body) } : {}),
      cache: 'no-store',
    });

    const text = await res.text();
    const parsed = text ? (JSON.parse(text) as unknown) : null;

    if (!res.ok) {
      return {
        success: false,
        data: null,
        error: normalizeBackendError(res.status, parsed),
      };
    }

    return {
      success: true,
      data: parsed as T,
      error: null,
    };
  } catch {
    return {
      success: false,
      data: null,
      error: {
        errorCode: 'BACKEND_UNREACHABLE',
        message: 'Không thể kết nối tới NestJS Backend (port 3001).',
        statusCode: 503,
      },
    };
  }
}
