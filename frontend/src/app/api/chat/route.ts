import { cookies } from 'next/headers';
import { NextRequest, NextResponse } from 'next/server';
import { AUTH_COOKIE_NAME, getApiBaseUrl } from '@/lib/api-client';

async function proxyToBackendChat(
  req: NextRequest,
  targetPath: string,
  method: 'GET' | 'POST',
): Promise<NextResponse> {
  const cookieStore = await cookies();
  const token = cookieStore.get(AUTH_COOKIE_NAME)?.value;

  if (!token) {
    return NextResponse.json(
      {
        errorCode: 'UNAUTHORIZED',
        message: 'Vui lòng đăng nhập hoặc chọn Persona để sử dụng Trợ lý AI.',
      },
      { status: 401 },
    );
  }

  let bodyText: string | undefined;
  if (method === 'POST') {
    bodyText = await req.text();
  }

  try {
    const upstream = await fetch(`${getApiBaseUrl()}${targetPath}`, {
      method,
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${token}`,
        Cookie: `${AUTH_COOKIE_NAME}=${token}`,
        ...(req.headers.get('x-correlation-id')
          ? { 'x-correlation-id': req.headers.get('x-correlation-id') as string }
          : {}),
      },
      ...(bodyText !== undefined && bodyText.length > 0 ? { body: bodyText } : {}),
      cache: 'no-store',
    });

    const payloadText = await upstream.text();
    const responseHeaders = new Headers({ 'Content-Type': 'application/json' });
    const correlationId = upstream.headers.get('x-correlation-id');
    if (correlationId) {
      responseHeaders.set('x-correlation-id', correlationId);
    }

    return new NextResponse(payloadText, {
      status: upstream.status,
      headers: responseHeaders,
    });
  } catch (error: unknown) {
    const detail = error instanceof Error ? error.message : 'Upstream connection failed';
    return NextResponse.json(
      {
        errorCode: 'SERVICE_UNAVAILABLE',
        message: `Không thể kết nối tới Backend API (${detail}). Vui lòng kiểm tra container kss-backend đã khởi động xong chưa.`,
      },
      { status: 503 },
    );
  }
}

export async function GET(req: NextRequest): Promise<NextResponse> {
  return proxyToBackendChat(req, '/chat/sessions/active', 'GET');
}

export async function POST(req: NextRequest): Promise<NextResponse> {
  const action = req.nextUrl.searchParams.get('action');
  if (action === 'new') {
    return proxyToBackendChat(req, '/chat/sessions/new', 'POST');
  }
  return proxyToBackendChat(req, '/chat/messages', 'POST');
}
