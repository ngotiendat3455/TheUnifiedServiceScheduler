'use client';

import { AlertTriangle, ArrowRight, Ban } from 'lucide-react';
import { formatLocalDate, formatLocalTime } from '@/lib/formatters';
import { AppointmentItem } from '@/types/scheduler';

interface AwaitingReassignmentPanelProps {
  items: AppointmentItem[];
  onOpenReassignModal: (appt: AppointmentItem) => void;
}

export function AwaitingReassignmentPanel({
  items,
  onOpenReassignModal,
}: AwaitingReassignmentPanelProps) {
  return (
    <section className="rounded-2xl border border-border bg-accent p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-warning">
          <AlertTriangle className="h-4 w-4" />
          Awaiting Reassignment ({items.length})
        </h3>
      </div>

      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-background/40 p-4 text-center text-xs text-muted-foreground">
          No bookings require manual resource reassignment.
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((appt) => {
            const tz = appt.dealership.timezone;
            return (
              <div
                key={appt.id}
                className="rounded-xl border border-dashed border-warning bg-warning/10 p-3 text-xs"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-mono font-bold text-amber-200">
                    #{appt.bookingReference}
                  </span>
                  <span className="font-mono text-[11px] text-muted-foreground">
                    {formatLocalDate(appt.startTime, tz)} •{' '}
                    {formatLocalTime(appt.startTime, tz)}–{formatLocalTime(appt.endTime, tz)}
                  </span>
                </div>

                <div className="mt-1.5 font-semibold text-foreground">
                  {appt.vehicle.make} {appt.vehicle.model} • {appt.serviceType.name}
                </div>
                <div className="mt-1 text-[11px] text-amber-200">
                  Reason: {appt.reassignmentReason || 'Resource unavailable'} • Skill:{' '}
                  <span className="font-mono">{appt.serviceType.requiredSkill}</span>
                </div>

                <div className="mt-2.5 flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => onOpenReassignModal(appt)}
                    className="flex flex-1 cursor-pointer items-center justify-center gap-1 rounded-lg bg-warning px-3 py-1.5 text-[11px] font-bold text-background hover:bg-amber-400"
                  >
                    Resolve / Reassign
                    <ArrowRight className="h-3.5 w-3.5" />
                  </button>
                  <button
                    type="button"
                    disabled
                    title="Cannot start service while appointment is in AWAITING_REASSIGNMENT"
                    className="flex cursor-not-allowed items-center gap-1 rounded-lg border border-border bg-muted/60 px-2.5 py-1.5 text-[10px] text-muted-foreground opacity-60"
                  >
                    <Ban className="h-3 w-3" /> Start
                  </button>
                </div>
              </div>
            );
          })}
        </div>
      )}
    </section>
  );
}
