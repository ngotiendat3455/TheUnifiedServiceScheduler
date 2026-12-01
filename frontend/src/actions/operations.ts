'use server';

import { revalidatePath } from 'next/cache';
import { serverBackendFetch } from '@/lib/server-api';
import {
  ActionEnvelope,
  AppointmentItem,
  BayDailyStatus,
  DailyDashboardData,
  ReplacementOptionsResponse,
  ResourceBlockItem,
  ResourceBlockType,
  RosterAttendanceStatus,
} from '@/types/scheduler';

export async function fetchDailyDashboardAction(
  date: string,
): Promise<ActionEnvelope<DailyDashboardData>> {
  const search = new URLSearchParams({ date });
  return serverBackendFetch<DailyDashboardData>(
    `/operations/dashboard/daily?${search.toString()}`,
    { requireAuth: true },
  );
}

export async function createResourceBlockAction(input: {
  serviceBayId?: string;
  technicianId?: string;
  startTime: string;
  endTime: string;
  blockType: ResourceBlockType;
  reason: string;
}): Promise<
  ActionEnvelope<{
    resourceBlock: ResourceBlockItem;
    impactedAppointments: AppointmentItem[];
  }>
> {
  const res = await serverBackendFetch<{
    resourceBlock: ResourceBlockItem;
    impactedAppointments: AppointmentItem[];
  }>('/operations/resource-blocks', {
    method: 'POST',
    body: input,
    requireAuth: true,
  });

  if (res.success) {
    revalidatePath('/dashboard');
    revalidatePath('/');
  }
  return res;
}

export async function deactivateResourceBlockAction(
  blockId: string,
): Promise<ActionEnvelope<ResourceBlockItem>> {
  const res = await serverBackendFetch<ResourceBlockItem>(
    `/operations/resource-blocks/${blockId}`,
    {
      method: 'DELETE',
      requireAuth: true,
    },
  );

  if (res.success) {
    revalidatePath('/dashboard');
  }
  return res;
}

export async function updateTechnicianRosterAction(
  rosterId: string,
  attendanceStatus: RosterAttendanceStatus,
  absenceReason?: string,
): Promise<
  ActionEnvelope<{
    roster: { id: string; attendanceStatus: RosterAttendanceStatus };
    impactedAppointments: AppointmentItem[];
  }>
> {
  const res = await serverBackendFetch<{
    roster: { id: string; attendanceStatus: RosterAttendanceStatus };
    impactedAppointments: AppointmentItem[];
  }>(`/operations/rosters/technicians/${rosterId}`, {
    method: 'PATCH',
    body: { attendanceStatus, absenceReason },
    requireAuth: true,
  });

  if (res.success) {
    revalidatePath('/dashboard');
    revalidatePath('/');
  }
  return res;
}

export async function updateBayScheduleStatusAction(
  scheduleId: string,
  bayStatus: BayDailyStatus,
  notes?: string,
): Promise<
  ActionEnvelope<{
    schedule: { id: string; bayStatus: BayDailyStatus };
    impactedAppointments: AppointmentItem[];
  }>
> {
  const res = await serverBackendFetch<{
    schedule: { id: string; bayStatus: BayDailyStatus };
    impactedAppointments: AppointmentItem[];
  }>(`/operations/schedules/bays/${scheduleId}`, {
    method: 'PATCH',
    body: { bayStatus, notes },
    requireAuth: true,
  });

  if (res.success) {
    revalidatePath('/dashboard');
    revalidatePath('/');
  }
  return res;
}

export async function fetchReplacementOptionsAction(
  appointmentId: string,
): Promise<ActionEnvelope<ReplacementOptionsResponse>> {
  return serverBackendFetch<ReplacementOptionsResponse>(
    `/appointments/${appointmentId}/replacement-options`,
    { requireAuth: true },
  );
}

export async function manualReassignAction(
  appointmentId: string,
  input: { technicianId?: string; serviceBayId?: string },
): Promise<ActionEnvelope<AppointmentItem>> {
  const res = await serverBackendFetch<AppointmentItem>(
    `/appointments/${appointmentId}/reassign`,
    {
      method: 'POST',
      body: input,
      requireAuth: true,
    },
  );

  if (res.success) {
    revalidatePath('/dashboard');
    revalidatePath('/');
  }
  return res;
}

export async function rescheduleAppointmentAction(
  appointmentId: string,
  newStartTime: string,
): Promise<ActionEnvelope<AppointmentItem>> {
  const res = await serverBackendFetch<AppointmentItem>(
    `/appointments/${appointmentId}/reschedule`,
    {
      method: 'POST',
      body: { newStartTime },
      requireAuth: true,
    },
  );

  if (res.success) {
    revalidatePath('/dashboard');
    revalidatePath('/');
  }
  return res;
}

export async function syncRollingRosterAction(): Promise<
  ActionEnvelope<{
    horizonDays: number;
    baySchedulesInserted: number;
    technicianRostersInserted: number;
  }>
> {
  const res = await serverBackendFetch<{
    horizonDays: number;
    baySchedulesInserted: number;
    technicianRostersInserted: number;
  }>('/operations/rosters/sync', {
    method: 'POST',
    requireAuth: true,
  });

  if (res.success) {
    revalidatePath('/dashboard');
  }
  return res;
}
