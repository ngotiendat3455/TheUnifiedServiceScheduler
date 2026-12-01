'use client';

import { useEffect, useState, useTransition } from 'react';
import { AlertTriangle, Calendar, CheckCircle2, X, XCircle } from 'lucide-react';
import { cancelAppointmentAction } from '@/actions/appointments';
import {
  fetchReplacementOptionsAction,
  manualReassignAction,
  rescheduleAppointmentAction,
} from '@/actions/operations';
import { formatLocalDate, formatLocalTime, shiftDateStr } from '@/lib/formatters';
import {
  AppointmentItem,
  ReplacementOptionsResponse,
  UserRole,
} from '@/types/scheduler';

interface ReassignmentModalProps {
  appointment: AppointmentItem | null;
  userRole: UserRole;
  onClose: () => void;
  onSuccess: () => void;
}

export function ReassignmentModal({
  appointment,
  userRole,
  onClose,
  onSuccess,
}: ReassignmentModalProps) {
  const [options, setOptions] = useState<ReplacementOptionsResponse | null>(null);
  const [loading, setLoading] = useState(false);
  const [selectedTechId, setSelectedTechId] = useState('');
  const [selectedBayId, setSelectedBayId] = useState('');
  const [reschedDate, setReschedDate] = useState('');
  const [reschedTime, setReschedTime] = useState('09:00');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  useEffect(() => {
    if (!appointment) return;
    let active = true;
    const apptId = appointment.id;
    const tz = appointment.dealership.timezone;
    setReschedDate(shiftDateStr(formatLocalDate(appointment.startTime, tz), 1));
    setReschedTime(formatLocalTime(appointment.startTime, tz));
    setErrorMsg(null);
    setLoading(true);

    async function load() {
      const res = await fetchReplacementOptionsAction(apptId);
      if (!active) return;
      setLoading(false);
      if (!res.success || !res.data) {
        setErrorMsg(res.error?.message || 'Unable to load replacement options.');
        return;
      }
      setOptions(res.data);
      setSelectedTechId(res.data.eligibleTechnicians[0]?.id ?? '');
      setSelectedBayId(
        res.data.currentBayStillValid
          ? appointment!.serviceBay.id
          : (res.data.eligibleBays[0]?.id ?? ''),
      );
    }
    void load();
    return () => {
      active = false;
    };
  }, [appointment]);

  if (!appointment) return null;

  const isManager = userRole === 'WORKSHOP_MANAGER';
  const tz = appointment.dealership.timezone;

  const handleConfirmReassign = () => {
    setErrorMsg(null);
    startTransition(async () => {
      const res = await manualReassignAction(appointment.id, {
        ...(selectedTechId ? { technicianId: selectedTechId } : {}),
        ...(selectedBayId ? { serviceBayId: selectedBayId } : {}),
      });
      if (!res.success) {
        setErrorMsg(
          res.error ? `${res.error.errorCode}: ${res.error.message}` : 'Reassignment failed.',
        );
        return;
      }
      onSuccess();
      onClose();
    });
  };

  const handleReschedule = () => {
    setErrorMsg(null);
    const localIsoOffset = `${reschedDate}T${reschedTime}:00+07:00`;
    const utcIso = new Date(localIsoOffset).toISOString();

    startTransition(async () => {
      const res = await rescheduleAppointmentAction(appointment.id, utcIso);
      if (!res.success) {
        setErrorMsg(
          res.error ? `${res.error.errorCode}: ${res.error.message}` : 'Reschedule failed.',
        );
        return;
      }
      onSuccess();
      onClose();
    });
  };

  const handleCancel = () => {
    setErrorMsg(null);
    startTransition(async () => {
      const res = await cancelAppointmentAction(
        appointment.id,
        'Cancelled because no replacement specialist was available',
      );
      if (!res.success) {
        setErrorMsg(res.error?.message || 'Unable to cancel appointment.');
        return;
      }
      onSuccess();
      onClose();
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-lg rounded-2xl border border-border bg-accent p-6 text-xs shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-bold text-warning">
            <AlertTriangle className="h-4 w-4" />
            Manual Resource Reassignment — #{appointment.bookingReference}
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg p-1 text-muted-foreground hover:bg-muted"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        <div className="mb-4 space-y-1 rounded-xl border border-border bg-background/80 p-3">
          <div>
            Vehicle: <strong>{appointment.vehicle.make} {appointment.vehicle.model}</strong> (
            {appointment.vehicle.powertrain})
          </div>
          <div>
            Service: <strong>{appointment.serviceType.name}</strong> ({appointment.serviceType.durationMinutes}m)
            • Required Skill:{' '}
            <span className="font-mono text-secondary">{appointment.serviceType.requiredSkill}</span>
          </div>
          <div>
            Window: {formatLocalDate(appointment.startTime, tz)} •{' '}
            <strong>
              {formatLocalTime(appointment.startTime, tz)} –{' '}
              {formatLocalTime(appointment.endTime, tz)}
            </strong>
          </div>
          <div className="text-warning">
            Exception: {appointment.reassignmentReason || 'Resource conflict'}
          </div>
        </div>

        {errorMsg && (
          <div className="mb-3 rounded-lg border border-destructive/50 bg-destructive/15 px-3 py-2 text-xs text-red-200">
            {errorMsg}
          </div>
        )}

        {loading || !options ? (
          <div className="py-6 text-center text-muted-foreground">
            Scanning qualified technicians &amp; open bays...
          </div>
        ) : (
          <div className="space-y-4">
            <div>
              <label className="mb-1 block font-semibold text-muted-foreground">
                1. Service Bay {options.currentBayStillValid ? '(Held & Valid)' : '(Must Change)'}
              </label>
              <select
                value={selectedBayId}
                onChange={(e) => setSelectedBayId(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
              >
                {options.eligibleBays.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.bayCode} — {b.name} ({b.bookedMinutesOnDate}m booked)
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label className="mb-1 block font-semibold text-muted-foreground">
                2. Replacement Technician (Filtered by {options.requiredSkill})
              </label>

              {options.eligibleTechnicians.length === 0 ? (
                <div className="rounded-xl border border-warning/60 bg-warning/10 p-3 text-amber-200">
                  0 technicians with certification{' '}
                  <strong className="font-mono">{options.requiredSkill}</strong> are available in
                  this time window today. Unqualified mechanics are blocked by Invariant #4.
                </div>
              ) : (
                <select
                  value={selectedTechId}
                  onChange={(e) => setSelectedTechId(e.target.value)}
                  className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                >
                  {options.eligibleTechnicians.map((tech) => (
                    <option key={tech.id} value={tech.id}>
                      {tech.fullName} ({tech.employeeCode}) • {tech.bookedMinutesOnDate}m load
                    </option>
                  ))}
                </select>
              )}
            </div>

            {options.eligibleTechnicians.length > 0 && options.eligibleBays.length > 0 && (
              <button
                type="button"
                disabled={isPending || !isManager}
                onClick={handleConfirmReassign}
                className="flex w-full cursor-pointer items-center justify-center gap-1.5 rounded-xl bg-emerald-600 py-2.5 font-bold text-white hover:bg-emerald-500 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <CheckCircle2 className="h-4 w-4" />
                {isManager
                  ? 'Confirm Reassignment & Restore CONFIRMED'
                  : 'Workshop Manager Role Required to Reassign'}
              </button>
            )}

            <div className="border-t border-border pt-3">
              <div className="mb-2 font-semibold text-secondary">
                Alternative Resolution (Reschedule or Cancel)
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <input
                  type="date"
                  value={reschedDate}
                  onChange={(e) => setReschedDate(e.target.value)}
                  className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-foreground"
                />
                <input
                  type="time"
                  value={reschedTime}
                  onChange={(e) => setReschedTime(e.target.value)}
                  className="rounded-lg border border-border bg-background px-2.5 py-1.5 text-foreground"
                />
                <button
                  type="button"
                  disabled={isPending}
                  onClick={handleReschedule}
                  className="flex cursor-pointer items-center gap-1 rounded-lg bg-primary px-3 py-1.5 font-semibold text-white hover:bg-primary/90 disabled:opacity-50"
                >
                  <Calendar className="h-3.5 w-3.5" />
                  Reschedule
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={handleCancel}
                  className="flex cursor-pointer items-center gap-1 rounded-lg border border-destructive/50 bg-destructive/15 px-3 py-1.5 font-semibold text-red-200 hover:bg-destructive/30 disabled:opacity-50"
                >
                  <XCircle className="h-3.5 w-3.5" />
                  Cancel
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
