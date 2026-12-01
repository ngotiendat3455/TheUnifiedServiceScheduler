'use client';

import { useState, useTransition } from 'react';
import { Check, Phone, X } from 'lucide-react';
import { cancelAppointmentAction, verifyArrivalAction } from '@/actions/appointments';
import { formatLocalTime } from '@/lib/formatters';
import { PreArrivalQueueItem } from '@/types/scheduler';

interface PreArrivalQueuePanelProps {
  timezone: string;
  items: PreArrivalQueueItem[];
  onMutated: () => void;
}

export function PreArrivalQueuePanel({
  timezone,
  items,
  onMutated,
}: PreArrivalQueuePanelProps) {
  const [isPending, startTransition] = useTransition();
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleVerify = (appointmentId: string) => {
    setErrorMsg(null);
    startTransition(async () => {
      const res = await verifyArrivalAction(appointmentId);
      if (!res.success) {
        setErrorMsg(res.error?.message || 'Unable to verify arrival.');
        return;
      }
      onMutated();
    });
  };

  const handleCancelNoShow = (appointmentId: string) => {
    setErrorMsg(null);
    startTransition(async () => {
      const res = await cancelAppointmentAction(
        appointmentId,
        'Customer cancelled during 1-hour pre-arrival call',
      );
      if (!res.success) {
        setErrorMsg(res.error?.message || 'Unable to cancel appointment.');
        return;
      }
      onMutated();
    });
  };

  return (
    <section className="rounded-2xl border border-border bg-accent p-4">
      <div className="mb-3 flex items-center justify-between">
        <h3 className="flex items-center gap-1.5 text-xs font-bold uppercase tracking-wide text-secondary">
          <Phone className="h-4 w-4" />
          1h Pre-Arrival Queue ({items.length})
        </h3>
      </div>

      {errorMsg && (
        <div className="mb-2 rounded-lg border border-destructive/50 bg-destructive/15 px-3 py-2 text-xs text-red-200">
          {errorMsg}
        </div>
      )}

      {items.length === 0 ? (
        <div className="rounded-xl border border-dashed border-border bg-background/40 p-4 text-center text-xs text-muted-foreground">
          No unverified arrivals in the upcoming queue.
        </div>
      ) : (
        <div className="space-y-2.5">
          {items.map((item) => (
            <div
              key={item.appointmentId}
              className="rounded-xl border border-border bg-background/80 p-3 text-xs"
            >
              <div className="flex items-center justify-between gap-2">
                <span className="font-mono font-bold text-secondary">
                  {formatLocalTime(item.startTime, timezone)} • #{item.bookingReference}
                </span>
              </div>
              <div className="mt-1 font-semibold text-foreground">
                {item.customerFullName} • {item.customerPhone}
              </div>
              <div className="mt-0.5 text-[11px] text-muted-foreground">
                {item.vehicleLabel} • {item.bayName} • {item.technicianFullName}
              </div>

              <div className="mt-2.5 grid grid-cols-2 gap-2">
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleVerify(item.appointmentId)}
                  className="flex cursor-pointer items-center justify-center gap-1 rounded-lg bg-emerald-600 py-1.5 text-[11px] font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
                >
                  <Check className="h-3.5 w-3.5" />
                  Verify Arrival
                </button>
                <button
                  type="button"
                  disabled={isPending}
                  onClick={() => handleCancelNoShow(item.appointmentId)}
                  className="flex cursor-pointer items-center justify-center gap-1 rounded-lg border border-destructive/50 bg-destructive/15 py-1.5 text-[11px] font-semibold text-red-200 hover:bg-destructive/30 disabled:opacity-50"
                >
                  <X className="h-3.5 w-3.5" />
                  Cancel &amp; Free Slot
                </button>
              </div>
            </div>
          ))}
        </div>
      )}
    </section>
  );
}
