'use server';

import { revalidatePath } from 'next/cache';
import { cookies } from 'next/headers';
import { AUTH_COOKIE_NAME, getApiBaseUrl, normalizeBackendError } from '@/lib/api-client';
import { serverBackendFetch } from '@/lib/server-api';
import {
  ActionEnvelope,
  AuthSessionResponse,
  DemoPersona,
  PowertrainType,
  UserProfile,
} from '@/types/scheduler';

async function persistSessionCookie(accessToken: string): Promise<void> {
  const cookieStore = await cookies();
  cookieStore.set(AUTH_COOKIE_NAME, accessToken, {
    httpOnly: true,
    secure: process.env.COOKIE_SECURE === 'true',
    sameSite: 'lax',
    path: '/',
    maxAge: 24 * 60 * 60,
  });
}

export async function demoLoginAction(
  persona: DemoPersona,
): Promise<ActionEnvelope<UserProfile>> {
  const result = await serverBackendFetch<AuthSessionResponse>('/auth/demo-login', {
    method: 'POST',
    body: { persona },
  });

  if (result.success && result.data) {
    await persistSessionCookie(result.data.accessToken);
    revalidatePath('/');
    revalidatePath('/dashboard');
    return { success: true, data: result.data.user, error: null };
  }

  return { success: false, data: null, error: result.error };
}

export async function loginAction(input: {
  email: string;
  password: string;
}): Promise<ActionEnvelope<UserProfile>> {
  const result = await serverBackendFetch<AuthSessionResponse>('/auth/login', {
    method: 'POST',
    body: input,
  });

  if (result.success && result.data) {
    await persistSessionCookie(result.data.accessToken);
    revalidatePath('/');
    revalidatePath('/dashboard');
    return { success: true, data: result.data.user, error: null };
  }

  return { success: false, data: null, error: result.error };
}

export async function registerAction(input: {
  email: string;
  password: string;
  fullName: string;
  phone: string;
  initialVehicle?: {
    vin: string;
    licensePlate: string;
    make: string;
    model: string;
    year: number;
    powertrain: PowertrainType;
    currentMileageKm?: number;
  };
}): Promise<ActionEnvelope<UserProfile>> {
  try {
    const res = await fetch(`${getApiBaseUrl()}/auth/register`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(input),
      cache: 'no-store',
    });

    const text = await res.text();
    const parsed = text ? (JSON.parse(text) as unknown) : null;
    if (!res.ok) {
      return { success: false, data: null, error: normalizeBackendError(res.status, parsed) };
    }

    const session = parsed as AuthSessionResponse;
    await persistSessionCookie(session.accessToken);
    revalidatePath('/');
    revalidatePath('/dashboard');
    return { success: true, data: session.user, error: null };
  } catch {
    return {
      success: false,
      data: null,
      error: {
        errorCode: 'BACKEND_UNREACHABLE',
        message: 'Không thể kết nối tới NestJS Backend.',
        statusCode: 503,
      },
    };
  }
}

export async function logoutAction(): Promise<ActionEnvelope<{ success: boolean }>> {
  await serverBackendFetch<{ success: boolean }>('/auth/logout', { method: 'POST' });
  const cookieStore = await cookies();
  cookieStore.delete(AUTH_COOKIE_NAME);
  revalidatePath('/');
  revalidatePath('/dashboard');
  return { success: true, data: { success: true }, error: null };
}
