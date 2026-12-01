'use client';

import { useState, useTransition } from 'react';
import { Car, X } from 'lucide-react';
import { createAppointmentAction } from '@/actions/appointments';
import { ServiceTypeItem, VehicleSummary } from '@/types/scheduler';

interface WalkInBookingModalProps {
  open: boolean;
  dealershipId: string;
  date: string;
  serviceTypes: ServiceTypeItem[];
  demoVehicles: VehicleSummary[];
  onClose: () => void;
  onCreated: () => void;
}

export function WalkInBookingModal({
  open,
  dealershipId,
  date,
  serviceTypes,
  demoVehicles,
  onClose,
  onCreated,
}: WalkInBookingModalProps) {
  const [vehicleId, setVehicleId] = useState(demoVehicles[0]?.id ?? '');
  const [serviceTypeId, setServiceTypeId] = useState(serviceTypes[0]?.id ?? '');
  const [startHHMM, setStartHHMM] = useState('10:00');
  const [notes, setNotes] = useState('Walk-in reception desk booking');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  if (!open) return null;

  const effectiveVehicleId = vehicleId || demoVehicles[0]?.id || '';
  const effectiveServiceId = serviceTypeId || serviceTypes[0]?.id || '';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);
    const startTime = new Date(`${date}T${startHHMM}:00+07:00`).toISOString();

    startTransition(async () => {
      const res = await createAppointmentAction({
        dealershipId,
        vehicleId: effectiveVehicleId,
        serviceTypeId: effectiveServiceId,
        startTime,
        bookingChannel: 'WALK_IN',
        customerNotes: notes.trim() || undefined,
      });

      if (!res.success) {
        setErrorMsg(
          res.error ? `${res.error.errorCode}: ${res.error.message}` : 'Walk-in booking failed.',
        );
        return;
      }

      onCreated();
      onClose();
    });
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4">
      <div className="w-full max-w-md rounded-2xl border border-border bg-accent p-6 text-xs shadow-2xl">
        <div className="mb-4 flex items-center justify-between">
          <h3 className="flex items-center gap-2 text-sm font-bold text-foreground">
            <Car className="h-4 w-4 text-secondary" />
            Create Walk-In Appointment ({date})
          </h3>
          <button
            type="button"
            onClick={onClose}
            className="cursor-pointer rounded-lg p-1 text-muted-foreground hover:bg-muted"
          >
            <X className="h-4 w-4" />
          </button>
        </div>

        {errorMsg && (
          <div className="mb-3 rounded-lg border border-destructive/50 bg-destructive/15 px-3 py-2 text-xs text-red-200">
            {errorMsg}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3">
          <div>
            <label className="mb-1 block text-muted-foreground">Customer Vehicle</label>
            <select
              value={effectiveVehicleId}
              onChange={(e) => setVehicleId(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
            >
              {demoVehicles.map((v) => (
                <option key={v.id} value={v.id}>
                  {v.make} {v.model} • {v.licensePlate} ({v.powertrain})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-muted-foreground">Service Package</label>
            <select
              value={effectiveServiceId}
              onChange={(e) => setServiceTypeId(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
            >
              {serviceTypes.map((st) => (
                <option key={st.id} value={st.id}>
                  {st.name} ({st.durationMinutes}m • {st.requiredSkill})
                </option>
              ))}
            </select>
          </div>

          <div>
            <label className="mb-1 block text-muted-foreground">Start Time (Local)</label>
            <input
              type="time"
              required
              value={startHHMM}
              onChange={(e) => setStartHHMM(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
            />
          </div>

          <div>
            <label className="mb-1 block text-muted-foreground">Notes</label>
            <input
              type="text"
              value={notes}
              onChange={(e) => setNotes(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
            />
          </div>

          <div className="flex justify-end gap-2 pt-2">
            <button
              type="button"
              onClick={onClose}
              className="cursor-pointer rounded-lg border border-border bg-muted px-4 py-2 text-muted-foreground hover:text-foreground"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isPending || demoVehicles.length === 0}
              className="cursor-pointer rounded-lg bg-primary px-4 py-2 font-bold text-white hover:bg-primary/90 disabled:opacity-50"
            >
              {isPending ? 'Booking...' : 'Book Walk-In'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
