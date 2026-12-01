'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import { UserCheck } from 'lucide-react';
import { demoLoginAction } from '@/actions/auth';
import { VehicleSelectorStrip } from '@/components/layout/VehicleSelectorStrip';
import {
  AppointmentItem,
  DealershipSummary,
  ServiceTypeItem,
  UserProfile,
} from '@/types/scheduler';
import { BookingModeTabs } from './BookingModeTabs';
import { MyAppointmentsSidebar } from './MyAppointmentsSidebar';

interface BookingPortalClientProps {
  currentUser: UserProfile | null;
  dealerships: DealershipSummary[];
  serviceTypes: ServiceTypeItem[];
  appointments: AppointmentItem[];
}

export function BookingPortalClient({
  currentUser,
  dealerships,
  serviceTypes,
  appointments,
}: BookingPortalClientProps) {
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const vehicles = currentUser?.vehicles ?? [];
  const [selectedVehicleId, setSelectedVehicleId] = useState<string>(vehicles[0]?.id ?? '');

  const effectiveVehicleId = vehicles.some((v) => v.id === selectedVehicleId)
    ? selectedVehicleId
    : (vehicles[0]?.id ?? '');
  const selectedVehicle = vehicles.find((v) => v.id === effectiveVehicleId) ?? null;

  const handleRefresh = () => {
    router.refresh();
  };

  if (!currentUser) {
    return (
      <div className="mx-auto max-w-2xl rounded-2xl border border-border bg-accent p-8 text-center">
        <UserCheck className="mx-auto mb-3 h-10 w-10 text-secondary" />
        <h1 className="text-lg font-bold text-foreground">
          Unified Automotive Service Booking Portal
        </h1>
        <p className="mt-2 text-xs text-muted-foreground">
          Sign in with one click as Demo Vehicle Owner <strong>Minh Nguyen</strong> (Honda CR-V ICE
          &amp; VinFast VF8 EV) to test both the AI Service Advisor and Traditional Time-Slot Wizard.
        </p>
        <button
          type="button"
          disabled={isPending}
          onClick={() => {
            startTransition(async () => {
              await demoLoginAction('CUSTOMER_MINH');
              router.refresh();
            });
          }}
          className="mt-5 cursor-pointer rounded-xl bg-primary px-6 py-2.5 text-xs font-bold text-white hover:bg-primary/90 disabled:opacity-50"
        >
          {isPending ? 'Signing in...' : '1-Click Sign In as Owner: Minh'}
        </button>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      {currentUser.role === 'CUSTOMER' && (
        <VehicleSelectorStrip
          vehicles={vehicles}
          selectedVehicleId={effectiveVehicleId}
          onSelectVehicle={setSelectedVehicleId}
        />
      )}

      <div className="grid gap-5 lg:grid-cols-12">
        <div className="lg:col-span-8">
          <BookingModeTabs
            key={currentUser.id}
            dealerships={dealerships}
            serviceTypes={serviceTypes}
            selectedVehicle={selectedVehicle}
            onRefreshAppointments={handleRefresh}
          />
        </div>
        <div className="lg:col-span-4">
          <MyAppointmentsSidebar
            appointments={appointments}
            onCancelled={handleRefresh}
          />
        </div>
      </div>
    </div>
  );
}
