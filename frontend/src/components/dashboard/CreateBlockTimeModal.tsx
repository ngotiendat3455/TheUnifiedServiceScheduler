'use client';

import { useState, useTransition } from 'react';
import { Wrench, X } from 'lucide-react';
import { createResourceBlockAction } from '@/actions/operations';
import {
  DashboardBayRow,
  DashboardTechnicianRow,
  ResourceBlockType,
} from '@/types/scheduler';

interface CreateBlockTimeModalProps {
  open: boolean;
  date: string;
  bayRows: DashboardBayRow[];
  technicianRows: DashboardTechnicianRow[];
  onClose: () => void;
  onCreated: () => void;
}

export function CreateBlockTimeModal({
  open,
  date,
  bayRows,
  technicianRows,
  onClose,
  onCreated,
}: CreateBlockTimeModalProps) {
  const [targetType, setTargetType] = useState<'bay' | 'tech'>('bay');
  const [selectedBayId, setSelectedBayId] = useState(bayRows[0]?.serviceBayId ?? '');
  const [selectedTechId, setSelectedTechId] = useState(
    technicianRows[0]?.technicianId ?? '',
  );
  const [blockType, setBlockType] = useState<ResourceBlockType>('MAINTENANCE');
  const [startHHMM, setStartHHMM] = useState('13:30');
  const [endHHMM, setEndHHMM] = useState('15:30');
  const [reason, setReason] = useState('Hydraulic lift valve inspection');
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  if (!open) return null;

  const effectiveBayId = selectedBayId || bayRows[0]?.serviceBayId || '';
  const effectiveTechId = selectedTechId || technicianRows[0]?.technicianId || '';

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    const startTime = new Date(`${date}T${startHHMM}:00+07:00`).toISOString();
    const endTime = new Date(`${date}T${endHHMM}:00+07:00`).toISOString();

    startTransition(async () => {
      const res = await createResourceBlockAction({
        ...(targetType === 'bay'
          ? { serviceBayId: effectiveBayId }
          : { technicianId: effectiveTechId }),
        startTime,
        endTime,
        blockType,
        reason,
      });

      if (!res.success) {
        setErrorMsg(res.error?.message || 'Unable to create block time.');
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
            <Wrench className="h-4 w-4 text-secondary" />
            Create Intraday Block Time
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
          <div className="grid grid-cols-2 gap-2 rounded-xl bg-background p-1">
            <button
              type="button"
              onClick={() => {
                setTargetType('bay');
                setBlockType('MAINTENANCE');
              }}
              className={`cursor-pointer rounded-lg py-1.5 font-semibold ${
                targetType === 'bay' ? 'bg-primary text-white' : 'text-muted-foreground'
              }`}
            >
              Service Bay
            </button>
            <button
              type="button"
              onClick={() => {
                setTargetType('tech');
                setBlockType('STAFF_UNAVAILABLE');
              }}
              className={`cursor-pointer rounded-lg py-1.5 font-semibold ${
                targetType === 'tech' ? 'bg-primary text-white' : 'text-muted-foreground'
              }`}
            >
              Technician
            </button>
          </div>

          <div>
            <label className="mb-1 block text-muted-foreground">
              {targetType === 'bay' ? 'Select Service Bay' : 'Select Technician'}
            </label>
            {targetType === 'bay' ? (
              <select
                value={effectiveBayId}
                onChange={(e) => setSelectedBayId(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
              >
                {bayRows.map((b) => (
                  <option key={b.serviceBayId} value={b.serviceBayId}>
                    {b.bayCode} — {b.bayName}
                  </option>
                ))}
              </select>
            ) : (
              <select
                value={effectiveTechId}
                onChange={(e) => setSelectedTechId(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
              >
                {technicianRows.map((t) => (
                  <option key={t.technicianId} value={t.technicianId}>
                    {t.fullName} ({t.employeeCode})
                  </option>
                ))}
              </select>
            )}
          </div>

          <div className="grid grid-cols-3 gap-2">
            <div>
              <label className="mb-1 block text-muted-foreground">Block Type</label>
              <select
                value={blockType}
                onChange={(e) => setBlockType(e.target.value as ResourceBlockType)}
                className="w-full rounded-lg border border-border bg-background px-2 py-2 text-foreground"
              >
                <option value="MAINTENANCE">MAINTENANCE</option>
                <option value="STAFF_UNAVAILABLE">STAFF_UNAVAILABLE</option>
                <option value="BREAK">BREAK</option>
              </select>
            </div>
            <div>
              <label className="mb-1 block text-muted-foreground">Start</label>
              <input
                type="time"
                required
                value={startHHMM}
                onChange={(e) => setStartHHMM(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-2.5 py-2 text-foreground"
              />
            </div>
            <div>
              <label className="mb-1 block text-muted-foreground">End</label>
              <input
                type="time"
                required
                value={endHHMM}
                onChange={(e) => setEndHHMM(e.target.value)}
                className="w-full rounded-lg border border-border bg-background px-2.5 py-2 text-foreground"
              />
            </div>
          </div>

          <div>
            <label className="mb-1 block text-muted-foreground">Reason</label>
            <input
              type="text"
              required
              minLength={2}
              value={reason}
              onChange={(e) => setReason(e.target.value)}
              className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
            />
          </div>

          <p className="rounded-lg bg-background/60 p-2 text-[11px] text-muted-foreground">
            Any overlapping CONFIRMED appointments in this window will automatically move to
            AWAITING_REASSIGNMENT while holding their remaining healthy resource.
          </p>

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
              disabled={isPending}
              className="cursor-pointer rounded-lg bg-primary px-4 py-2 font-bold text-white hover:bg-primary/90 disabled:opacity-50"
            >
              {isPending ? 'Saving...' : 'Create Block Time'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
