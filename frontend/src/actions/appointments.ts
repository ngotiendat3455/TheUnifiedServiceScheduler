'use server';

import { revalidatePath } from 'next/cache';
import { serverBackendFetch } from '@/lib/server-api';
import {
  ActionEnvelope,
  AppointmentItem,
  AppointmentStatus,
  AvailabilityResponse,
  BookingChannel,
  PowertrainType,
  VehicleSummary,
} from '@/types/scheduler';

export async function fetchAvailabilityAction(params: {
  dealershipId: string;
  serviceTypeId: string;
  date: string;
  vehicleId?: string;
}): Promise<ActionEnvelope<AvailabilityResponse>> {
  const search = new URLSearchParams({
    dealershipId: params.dealershipId,
    serviceTypeId: params.serviceTypeId,
    date: params.date,
  });
  if (params.vehicleId) {
    search.set('vehicleId', params.vehicleId);
  }
  return serverBackendFetch<AvailabilityResponse>(`/availability?${search.toString()}`);
}

export async function createAppointmentAction(input: {
  dealershipId: string;
  vehicleId: string;
  serviceTypeId: string;
  startTime: string;
  bookingChannel?: BookingChannel;
  customerNotes?: string;
}): Promise<ActionEnvelope<AppointmentItem>> {
  const res = await serverBackendFetch<AppointmentItem>('/appointments', {
    method: 'POST',
    body: input,
    requireAuth: true,
  });

  if (res.success) {
    revalidatePath('/');
    revalidatePath('/dashboard');
  }
  return res;
}

export async function cancelAppointmentAction(
  appointmentId: string,
  reason?: string,
): Promise<ActionEnvelope<AppointmentItem>> {
  const res = await serverBackendFetch<AppointmentItem>(
    `/appointments/${appointmentId}/cancel`,
    {
      method: 'PATCH',
      body: reason ? { reason } : {},
      requireAuth: true,
    },
  );

  if (res.success) {
    revalidatePath('/');
    revalidatePath('/dashboard');
  }
  return res;
}

export async function verifyArrivalAction(
  appointmentId: string,
): Promise<ActionEnvelope<AppointmentItem>> {
  const res = await serverBackendFetch<AppointmentItem>(
    `/appointments/${appointmentId}/verify-arrival`,
    {
      method: 'PATCH',
      requireAuth: true,
    },
  );

  if (res.success) {
    revalidatePath('/');
    revalidatePath('/dashboard');
  }
  return res;
}

export async function updateAppointmentStatusAction(
  appointmentId: string,
  status: Extract<AppointmentStatus, 'IN_PROGRESS' | 'COMPLETED'>,
): Promise<ActionEnvelope<AppointmentItem>> {
  const res = await serverBackendFetch<AppointmentItem>(
    `/appointments/${appointmentId}/status`,
    {
      method: 'PATCH',
      body: { status },
      requireAuth: true,
    },
  );

  if (res.success) {
    revalidatePath('/');
    revalidatePath('/dashboard');
  }
  return res;
}

export async function createVehicleAction(input: {
  vin: string;
  licensePlate: string;
  make: string;
  model: string;
  year: number;
  powertrain: PowertrainType;
  currentMileageKm?: number;
}): Promise<ActionEnvelope<VehicleSummary>> {
  const res = await serverBackendFetch<VehicleSummary>('/vehicles', {
    method: 'POST',
    body: input,
    requireAuth: true,
  });

  if (res.success) {
    revalidatePath('/');
  }
  return res;
}
