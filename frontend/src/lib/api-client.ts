export const AUTH_COOKIE_NAME = process.env.AUTH_COOKIE_NAME || 'kss_access_token';

export function getApiBaseUrl(): string {
  const configured =
    process.env.API_BASE_URL ||
    process.env.NEXT_PUBLIC_API_BASE_URL ||
    'http://localhost:3001/api/v1';
  return configured.replace(/\/+$/, '');
}

export interface BackendErrorPayload {
  statusCode?: number;
  errorCode?: string;
  message?: string | string[];
}

export function normalizeBackendError(
  status: number,
  rawPayload: unknown,
): { errorCode: string; message: string; statusCode: number } {
  if (rawPayload && typeof rawPayload === 'object') {
    const payload = rawPayload as BackendErrorPayload;
    const msg = Array.isArray(payload.message)
      ? payload.message.join(', ')
      : payload.message || 'Yêu cầu không thành công.';
    return {
      errorCode: payload.errorCode || `HTTP_${status}`,
      message: msg,
      statusCode: payload.statusCode || status,
    };
  }
  return {
    errorCode: `HTTP_${status}`,
    message: 'Lỗi kết nối tới máy chủ Backend.',
    statusCode: status,
  };
}
