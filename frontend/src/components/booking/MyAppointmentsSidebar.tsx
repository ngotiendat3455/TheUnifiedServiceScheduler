'use client';

import { useState, useTransition } from 'react';
import {
  AlertTriangle,
  Calendar,
  Car,
  CheckCircle2,
  Clock,
  MapPin,
  UserCheck,
  Wrench,
  XCircle,
} from 'lucide-react';
import { cancelAppointmentAction } from '@/actions/appointments';
import { useI18n } from '@/context/i18n';
import { formatLocalDate, formatLocalTime } from '@/lib/formatters';
import { AppointmentItem } from '@/types/scheduler';

interface MyAppointmentsSidebarProps {
  appointments: AppointmentItem[];
  onCancelled: () => void;
}

function getStatusBadge(status: AppointmentItem['status']): {
  label: string;
  className: string;
} {
  switch (status) {
    case 'CONFIRMED':
      return {
        label: 'CONFIRMED',
        className: 'border-success/40 bg-success/15 text-emerald-300',
      };
    case 'AWAITING_REASSIGNMENT':
      return {
        label: 'AWAITING REASSIGNMENT',
        className: 'border-warning/60 bg-warning/15 text-amber-300',
      };
    case 'IN_PROGRESS':
      return {
        label: 'IN PROGRESS',
        className: 'border-info/50 bg-info/15 text-sky-300',
      };
    case 'COMPLETED':
      return {
        label: 'COMPLETED',
        className: 'border-border bg-muted text-muted-foreground',
      };
    case 'CANCELLED':
      return {
        label: 'CANCELLED',
        className: 'border-destructive/40 bg-destructive/15 text-red-300',
      };
  }
}

export function MyAppointmentsSidebar({
  appointments,
  onCancelled,
}: MyAppointmentsSidebarProps) {
  const { t } = useI18n();
  const [isPending, startTransition] = useTransition();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleCancel = (id: string) => {
    setErrorMsg(null);
    startTransition(async () => {
      const res = await cancelAppointmentAction(id, 'Customer cancelled via portal');
      if (!res.success) {
        setErrorMsg(res.error?.message || 'Unable to cancel appointment.');
        return;
      }
      onCancelled();
    });
  };

  return (
    <aside className="rounded-2xl border border-border bg-accent p-4">
      <div className="mb-3 flex items-center justify-between">
        <h2 className="text-sm font-bold uppercase tracking-wide text-foreground">
          {t.myAppointmentsTitle}
        </h2>
        <span className="rounded-full bg-muted px-2.5 py-0.5 text-[11px] font-semibold text-secondary">
          {appointments.length} {t.appointmentsCountUnit}
        </span>
      </div>

      {errorMsg && (
        <div className="mb-3 rounded-lg border border-destructive/50 bg-destructive/15 px-3 py-2 text-xs text-red-200">
          {errorMsg}
        </div>
      )}

      {appointments.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-background/40 p-6 text-center text-xs text-muted-foreground">
          {t.noAppointments}
        </div>
      ) : (
        <div className="max-h-[600px] space-y-3 overflow-y-auto pr-1">
          {appointments.map((appt) => {
            const badge = getStatusBadge(appt.status);
            const tz = appt.dealership.timezone;
            const localDate = formatLocalDate(appt.startTime, tz);
            const localStart = formatLocalTime(appt.startTime, tz);
            const localEnd = formatLocalTime(appt.endTime, tz);
            const canCancel =
              appt.status === 'CONFIRMED' || appt.status === 'AWAITING_REASSIGNMENT';

            return (
              <div
                key={appt.id}
                className={`rounded-xl border p-3.5 text-xs ${
                  appt.status === 'AWAITING_REASSIGNMENT'
                    ? 'border-dashed border-warning bg-warning/5'
                    : 'border-border bg-background/80'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono text-[11px] font-bold text-tertiary">
                    #{appt.bookingReference}
                  </span>
                  <span className="rounded bg-muted px-1.5 py-0.5 text-[10px] text-muted-foreground">
                    {appt.bookingChannel}
                  </span>
                </div>

                <div className="mt-2 flex flex-wrap items-center gap-1.5">
                  <span
                    className={`rounded-md border px-2 py-0.5 text-[10px] font-bold ${badge.className}`}
                  >
                    {badge.label}
                  </span>
                  {appt.status === 'CONFIRMED' && (
                    <span
                      className={`inline-flex items-center gap-1 rounded-md border px-2 py-0.5 text-[10px] font-medium ${
                        appt.arrivalConfirmationStatus === 'VERIFIED'
                          ? 'border-secondary/40 bg-secondary/10 text-secondary'
                          : 'border-border bg-muted text-muted-foreground'
                      }`}
                    >
                      {appt.arrivalConfirmationStatus === 'VERIFIED' ? (
                        <>
                          <CheckCircle2 className="h-3 w-3" /> Pre-Arrival Verified
                        </>
                      ) : (
                        <>
                          <Clock className="h-3 w-3" /> Unverified
                        </>
                      )}
                    </span>
                  )}
                </div>

                <div className="mt-2.5 space-y-1 text-foreground/90">
                  <div className="flex items-center gap-1.5 font-semibold text-foreground">
                    <Car className="h-3.5 w-3.5 text-secondary" />
                    {appt.vehicle.make} {appt.vehicle.model} ({appt.vehicle.licensePlate})
                  </div>
                  <div className="flex items-center gap-1.5">
                    <Wrench className="h-3.5 w-3.5 text-tertiary" />
                    {appt.serviceType.name} ({appt.serviceType.durationMinutes}m)
                  </div>
                  <div className="flex items-center gap-1.5">
                    <MapPin className="h-3.5 w-3.5 text-muted-foreground" />
                    {appt.dealership.code} • <Calendar className="h-3 w-3" /> {localDate} •{' '}
                    <strong>
                      {localStart}–{localEnd}
                    </strong>
                  </div>
                  <div className="flex items-center gap-1.5 text-muted-foreground">
                    <UserCheck className="h-3.5 w-3.5" />
                    {appt.serviceBay.bayCode} • Tech: {appt.technician.fullName}
                  </div>
                </div>

                {appt.status === 'AWAITING_REASSIGNMENT' && (
                  <div className="mt-2 flex items-start gap-1.5 rounded-lg bg-warning/15 p-2 text-[11px] text-amber-200">
                    <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0 text-warning" />
                    <span>
                      Workshop is reassigning resources ({appt.reassignmentReason || 'Operational exception'}).
                    </span>
                  </div>
                )}

                {canCancel && (
                  <button
                    type="button"
                    disabled={isPending}
                    onClick={() => handleCancel(appt.id)}
                    className="mt-3 flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-destructive/50 bg-destructive/10 py-1.5 text-[11px] font-semibold text-red-200 hover:bg-destructive/25 disabled:opacity-50"
                  >
                    <XCircle className="h-3.5 w-3.5" />
                    {t.cancelAppointmentBtn}
                  </button>
                )}
              </div>
            );
          })}
        </div>
      )}
    </aside>
  );
}
