'use client';

import { useEffect, useState, useTransition } from 'react';
import {
  AlertTriangle,
  Ban,
  Calendar,
  CheckCircle2,
  Clock,
  MapPin,
  Wrench,
} from 'lucide-react';
import { createAppointmentAction, fetchAvailabilityAction } from '@/actions/appointments';
import { formatVnd, getTomorrowDateStr } from '@/lib/formatters';
import {
  AppointmentItem,
  AvailableSlotItem,
  DealershipSummary,
  ServiceTypeItem,
  VehicleSummary,
} from '@/types/scheduler';

interface TraditionalBookingWizardProps {
  dealerships: DealershipSummary[];
  serviceTypes: ServiceTypeItem[];
  selectedVehicle: VehicleSummary | null;
  onBookingSuccess: (appt: AppointmentItem) => void;
}

export function TraditionalBookingWizard({
  dealerships,
  serviceTypes,
  selectedVehicle,
  onBookingSuccess,
}: TraditionalBookingWizardProps) {
  const [dealershipId, setDealershipId] = useState(dealerships[0]?.id ?? '');
  const [serviceTypeId, setServiceTypeId] = useState('');
  const [date, setDate] = useState(() => getTomorrowDateStr());
  const [slots, setSlots] = useState<AvailableSlotItem[]>([]);
  const [selectedStartTime, setSelectedStartTime] = useState('');
  const [notes, setNotes] = useState('');
  const [isLoadingSlots, setIsLoadingSlots] = useState(false);
  const [isSubmitting, startTransition] = useTransition();
  const [errorBanner, setErrorBanner] = useState<string | null>(null);
  const [successAppt, setSuccessAppt] = useState<AppointmentItem | null>(null);

  useEffect(() => {
    const compatible = serviceTypes.filter(
      (st) => !selectedVehicle || st.compatiblePowertrains.includes(selectedVehicle.powertrain),
    );
    if (compatible.length > 0 && !compatible.some((c) => c.id === serviceTypeId)) {
      setServiceTypeId(compatible[0].id);
    }
  }, [selectedVehicle, serviceTypes, serviceTypeId]);

  const loadSlots = async (
    targetDealershipId: string,
    targetServiceTypeId: string,
    targetDate: string,
    vehicleId?: string,
  ) => {
    if (!targetDealershipId || !targetServiceTypeId || !targetDate) return;
    setIsLoadingSlots(true);
    setErrorBanner(null);
    setSelectedStartTime('');

    const res = await fetchAvailabilityAction({
      dealershipId: targetDealershipId,
      serviceTypeId: targetServiceTypeId,
      date: targetDate,
      vehicleId,
    });

    setIsLoadingSlots(false);
    if (!res.success || !res.data) {
      setSlots([]);
      setErrorBanner(res.error?.message || 'Unable to load available time slots.');
      return;
    }
    setSlots(res.data.availableSlots);
    if (res.data.availableSlots.length > 0) {
      setSelectedStartTime(res.data.availableSlots[0].startTime);
    }
  };

  useEffect(() => {
    void loadSlots(dealershipId, serviceTypeId, date, selectedVehicle?.id);
  }, [dealershipId, serviceTypeId, date, selectedVehicle?.id]);

  const selectedService = serviceTypes.find((s) => s.id === serviceTypeId) ?? null;
  const selectedSlot = slots.find((s) => s.startTime === selectedStartTime) ?? null;

  const handleConfirmBooking = () => {
    if (!selectedVehicle || !dealershipId || !serviceTypeId || !selectedStartTime) return;
    setErrorBanner(null);
    setSuccessAppt(null);

    startTransition(async () => {
      const res = await createAppointmentAction({
        dealershipId,
        vehicleId: selectedVehicle.id,
        serviceTypeId,
        startTime: selectedStartTime,
        bookingChannel: 'WEB',
        customerNotes: notes.trim() || undefined,
      });

      if (!res.success || !res.data) {
        setErrorBanner(
          res.error
            ? `${res.error.errorCode}: ${res.error.message}`
            : 'Booking failed.',
        );
        void loadSlots(dealershipId, serviceTypeId, date, selectedVehicle.id);
        return;
      }

      setSuccessAppt(res.data);
      setNotes('');
      onBookingSuccess(res.data);
      void loadSlots(dealershipId, serviceTypeId, date, selectedVehicle.id);
    });
  };

  return (
    <div className="space-y-5 rounded-b-2xl bg-accent/60 p-5 text-xs">
      <div>
        <div className="mb-2 flex items-center gap-1.5 font-semibold uppercase tracking-wider text-muted-foreground">
          <MapPin className="h-3.5 w-3.5 text-secondary" />
          1. Select Dealership Branch
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {dealerships.map((d) => {
            const active = d.id === dealershipId;
            return (
              <button
                key={d.id}
                type="button"
                onClick={() => setDealershipId(d.id)}
                className={`cursor-pointer rounded-xl border p-3 text-left transition ${
                  active
                    ? 'border-secondary bg-secondary/10 text-foreground'
                    : 'border-border bg-background/70 text-muted-foreground hover:border-tertiary/60'
                }`}
              >
                <div className="font-semibold text-foreground">{d.name}</div>
                <div className="mt-0.5 text-[11px] text-muted-foreground">
                  {d.code} • Hours {d.defaultOpenTime}–{d.defaultCloseTime}
                </div>
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <div className="mb-2 flex items-center gap-1.5 font-semibold uppercase tracking-wider text-muted-foreground">
          <Wrench className="h-3.5 w-3.5 text-secondary" />
          2. Select Service Package{' '}
          {selectedVehicle && (
            <span className="text-secondary">
              ({selectedVehicle.make} {selectedVehicle.model} • {selectedVehicle.powertrain})
            </span>
          )}
        </div>
        <div className="grid gap-2 sm:grid-cols-2">
          {serviceTypes.map((st) => {
            const isCompatible =
              !selectedVehicle ||
              st.compatiblePowertrains.includes(selectedVehicle.powertrain);
            const active = st.id === serviceTypeId;

            return (
              <button
                key={st.id}
                type="button"
                disabled={!isCompatible}
                onClick={() => setServiceTypeId(st.id)}
                className={`rounded-xl border p-3 text-left transition ${
                  !isCompatible
                    ? 'cursor-not-allowed border-border/50 bg-background/30 text-muted-foreground/50'
                    : active
                      ? 'cursor-pointer border-secondary bg-secondary/10 text-foreground'
                      : 'cursor-pointer border-border bg-background/70 text-muted-foreground hover:border-tertiary/60'
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <span className="font-semibold text-foreground">{st.name}</span>
                  <span className="shrink-0 rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-secondary">
                    {st.durationMinutes}m
                  </span>
                </div>
                <div className="mt-1 flex flex-wrap items-center justify-between gap-1 text-[11px]">
                  <span>
                    Skill: <strong className="font-mono text-tertiary">{st.requiredSkill}</strong>
                  </span>
                  <span>{formatVnd(st.estimatedPriceVnd)}</span>
                </div>
                {!isCompatible && (
                  <div className="mt-1.5 flex items-center gap-1 text-[10px] text-warning">
                    <Ban className="h-3 w-3" />
                    Incompatible with {selectedVehicle?.powertrain} powertrain
                  </div>
                )}
              </button>
            );
          })}
        </div>
      </div>

      <div>
        <div className="mb-2 flex flex-wrap items-center justify-between gap-2">
          <div className="flex items-center gap-1.5 font-semibold uppercase tracking-wider text-muted-foreground">
            <Calendar className="h-3.5 w-3.5 text-secondary" />
            3. Date &amp; Real-Time Continuous Slots
          </div>
          <input
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            className="rounded-lg border border-border bg-background px-3 py-1.5 text-xs text-foreground outline-none focus:border-secondary"
          />
        </div>

        {isLoadingSlots ? (
          <div className="rounded-xl border border-border bg-background/50 py-6 text-center text-muted-foreground">
            Checking continuous ServiceBay &amp; Technician availability...
          </div>
        ) : slots.length === 0 ? (
          <div className="rounded-xl border border-warning/40 bg-warning/10 p-4 text-warning">
            No continuous slots available on {date} (holiday closure or insufficient Bay/Skill capacity). Try another date.
          </div>
        ) : (
          <div className="grid grid-cols-3 gap-2 sm:grid-cols-5">
            {slots.map((slot) => {
              const active = slot.startTime === selectedStartTime;
              return (
                <button
                  key={slot.startTime}
                  type="button"
                  onClick={() => setSelectedStartTime(slot.startTime)}
                  className={`cursor-pointer rounded-xl border px-2 py-2 text-center transition ${
                    active
                      ? 'border-secondary bg-primary text-white shadow'
                      : 'border-border bg-background/80 text-foreground hover:border-secondary'
                  }`}
                >
                  <div className="font-mono text-xs font-bold">{slot.localStartTime}</div>
                  <div className="mt-0.5 text-[10px] opacity-80">
                    {slot.availableBaysCount} bay • {slot.availableTechniciansCount} tech
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </div>

      {errorBanner && (
        <div className="flex items-start gap-2 rounded-xl border border-warning/60 bg-warning/15 p-3 text-xs text-amber-200">
          <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0 text-warning" />
          <div>{errorBanner}</div>
        </div>
      )}

      {successAppt && (
        <div className="flex items-start gap-2 rounded-xl border border-success/60 bg-success/15 p-3 text-xs text-emerald-200">
          <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-emerald-400" />
          <div>
            Booked <strong>#{successAppt.bookingReference}</strong> • {successAppt.serviceBay.name}{' '}
            • Technician: <strong>{successAppt.technician.fullName}</strong>
          </div>
        </div>
      )}

      <div className="space-y-2 border-t border-border pt-3">
        <div className="flex flex-wrap items-center justify-between gap-2 text-[11px] text-muted-foreground">
          <span className="flex items-center gap-1">
            <Clock className="h-3.5 w-3.5 text-tertiary" />
            {selectedSlot && selectedService
              ? `Continuous occupancy: ${selectedSlot.localStartTime} – ${selectedSlot.localEndTime} (${selectedService.durationMinutes} min)`
              : 'Select an open time slot above'}
          </span>
        </div>

        <input
          type="text"
          value={notes}
          onChange={(e) => setNotes(e.target.value)}
          placeholder="Optional customer notes for the Service Advisor..."
          className="w-full rounded-xl border border-border bg-background px-3 py-2 text-xs text-foreground outline-none focus:border-secondary"
        />

        <button
          type="button"
          disabled={isSubmitting || !selectedVehicle || !selectedStartTime}
          onClick={handleConfirmBooking}
          className="w-full cursor-pointer rounded-xl bg-primary py-2.5 text-xs font-bold text-white hover:bg-primary/90 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {isSubmitting ? 'Locking Bay & Technician...' : 'Confirm Booking Now'}
        </button>
      </div>
    </div>
  );
}
