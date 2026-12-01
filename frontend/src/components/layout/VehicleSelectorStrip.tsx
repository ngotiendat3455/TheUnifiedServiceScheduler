'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { Car, Plus, X, Zap } from 'lucide-react';
import { createVehicleAction } from '@/actions/appointments';
import { useI18n } from '@/context/i18n';
import { PowertrainType, VehicleSummary } from '@/types/scheduler';

interface VehicleSelectorStripProps {
  vehicles: VehicleSummary[];
  selectedVehicleId: string;
  onSelectVehicle: (vehicleId: string) => void;
}

export function VehicleSelectorStrip({
  vehicles,
  selectedVehicleId,
  onSelectVehicle,
}: VehicleSelectorStripProps) {
  const router = useRouter();
  const { t } = useI18n();
  const [modalOpen, setModalOpen] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const [vin, setVin] = useState('');
  const [licensePlate, setLicensePlate] = useState('');
  const [make, setMake] = useState('Hyundai');
  const [model, setModel] = useState('Tucson');
  const [year, setYear] = useState(2024);
  const [powertrain, setPowertrain] = useState<PowertrainType>('ICE');
  const [mileage, setMileage] = useState(10000);

  const handleAddVehicle = (e: React.FormEvent) => {
    e.preventDefault();
    setErrorMsg(null);

    startTransition(async () => {
      const res = await createVehicleAction({
        vin,
        licensePlate,
        make,
        model,
        year,
        powertrain,
        currentMileageKm: mileage,
      });

      if (!res.success || !res.data) {
        setErrorMsg(res.error?.message || 'Unable to register vehicle.');
        return;
      }

      onSelectVehicle(res.data.id);
      setModalOpen(false);
      setVin('');
      setLicensePlate('');
      router.refresh();
    });
  };

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-accent px-4 py-3">
        <div className="flex flex-wrap items-center gap-2">
          <span className="mr-1 text-xs font-semibold uppercase tracking-wider text-muted-foreground">
            {t.yourVehicles}:
          </span>
          {vehicles.length === 0 ? (
            <span className="text-xs text-muted-foreground">{t.noVehicles}</span>
          ) : (
            vehicles.map((v) => {
              const active = v.id === selectedVehicleId;
              return (
                <button
                  key={v.id}
                  type="button"
                  onClick={() => onSelectVehicle(v.id)}
                  className={`flex cursor-pointer items-center gap-2 rounded-xl border px-3 py-1.5 text-xs transition ${
                    active
                      ? 'border-secondary bg-secondary/15 font-semibold text-foreground shadow-sm'
                      : 'border-border bg-background/70 text-muted-foreground hover:border-tertiary/60 hover:text-foreground'
                  }`}
                >
                  {v.powertrain === 'EV' ? (
                    <Zap className="h-3.5 w-3.5 text-secondary" />
                  ) : (
                    <Car className="h-3.5 w-3.5 text-tertiary" />
                  )}
                  <span>
                    {v.make} {v.model} • {v.licensePlate}
                  </span>
                  <span className="rounded bg-muted px-1.5 py-0.5 font-mono text-[10px] text-secondary">
                    {v.powertrain} • {v.currentMileageKm.toLocaleString('en-US')} km
                  </span>
                </button>
              );
            })
          )}
        </div>

        <button
          type="button"
          onClick={() => setModalOpen(true)}
          className="flex cursor-pointer items-center gap-1 rounded-xl border border-border bg-muted px-3 py-1.5 text-xs font-medium text-foreground hover:border-secondary"
        >
          <Plus className="h-3.5 w-3.5" />
          {t.addVehicleBtn}
        </button>
      </div>

      {modalOpen && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/70 p-4">
          <div className="w-full max-w-md rounded-2xl border border-border bg-accent p-6 shadow-2xl">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-sm font-bold text-foreground">Register New Vehicle</h3>
              <button
                type="button"
                onClick={() => setModalOpen(false)}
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

            <form onSubmit={handleAddVehicle} className="space-y-3 text-xs">
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-muted-foreground">VIN (17 characters)</label>
                  <input
                    type="text"
                    required
                    minLength={17}
                    maxLength={17}
                    value={vin}
                    onChange={(e) => setVin(e.target.value)}
                    placeholder="1HGCM82633A112233"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 font-mono text-foreground"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-muted-foreground">License Plate</label>
                  <input
                    type="text"
                    required
                    value={licensePlate}
                    onChange={(e) => setLicensePlate(e.target.value)}
                    placeholder="51K-789.10"
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                  />
                </div>
              </div>

              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label className="mb-1 block text-muted-foreground">Make</label>
                  <input
                    type="text"
                    required
                    value={make}
                    onChange={(e) => setMake(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-muted-foreground">Model</label>
                  <input
                    type="text"
                    required
                    value={model}
                    onChange={(e) => setModel(e.target.value)}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                  />
                </div>
              </div>

              <div className="grid grid-cols-3 gap-2">
                <div>
                  <label className="mb-1 block text-muted-foreground">Model Year</label>
                  <input
                    type="number"
                    required
                    min={1980}
                    max={2100}
                    value={year}
                    onChange={(e) => setYear(Number(e.target.value))}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                  />
                </div>
                <div>
                  <label className="mb-1 block text-muted-foreground">Powertrain</label>
                  <select
                    value={powertrain}
                    onChange={(e) => setPowertrain(e.target.value as PowertrainType)}
                    className="w-full rounded-lg border border-border bg-background px-2.5 py-2 text-foreground"
                  >
                    <option value="ICE">ICE</option>
                    <option value="HYBRID">HYBRID</option>
                    <option value="EV">EV</option>
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-muted-foreground">Mileage (km)</label>
                  <input
                    type="number"
                    required
                    min={0}
                    value={mileage}
                    onChange={(e) => setMileage(Number(e.target.value))}
                    className="w-full rounded-lg border border-border bg-background px-3 py-2 text-foreground"
                  />
                </div>
              </div>

              <button
                type="submit"
                disabled={isPending}
                className="w-full cursor-pointer rounded-lg bg-primary py-2 font-semibold text-white hover:bg-primary/90 disabled:opacity-50"
              >
                {isPending ? 'Saving...' : 'Save Vehicle'}
              </button>
            </form>
          </div>
        </div>
      )}
    </>
  );
}
