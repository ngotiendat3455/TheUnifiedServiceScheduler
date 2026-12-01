'use client';

import { useState } from 'react';
import { Bot, CalendarDays } from 'lucide-react';
import { useI18n } from '@/context/i18n';
import {
  DealershipSummary,
  ServiceTypeItem,
  VehicleSummary,
} from '@/types/scheduler';
import { BookingChatPanel } from './BookingChatPanel';
import { TraditionalBookingWizard } from './TraditionalBookingWizard';

interface BookingModeTabsProps {
  dealerships: DealershipSummary[];
  serviceTypes: ServiceTypeItem[];
  selectedVehicle: VehicleSummary | null;
  onRefreshAppointments: () => void;
}

export function BookingModeTabs({
  dealerships,
  serviceTypes,
  selectedVehicle,
  onRefreshAppointments,
}: BookingModeTabsProps) {
  const { t } = useI18n();
  const [activeTab, setActiveTab] = useState<'ai' | 'traditional'>('ai');

  return (
    <div className="rounded-2xl border border-border bg-accent shadow-lg">
      <div className="grid grid-cols-2 border-b border-border p-1.5">
        <button
          type="button"
          onClick={() => setActiveTab('ai')}
          className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold transition ${
            activeTab === 'ai'
              ? 'bg-primary text-white shadow'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <Bot className="h-4 w-4" />
          {t.tabAiBooking}
        </button>
        <button
          type="button"
          onClick={() => setActiveTab('traditional')}
          className={`flex cursor-pointer items-center justify-center gap-2 rounded-xl py-2.5 text-xs font-bold transition ${
            activeTab === 'traditional'
              ? 'bg-primary text-white shadow'
              : 'text-muted-foreground hover:text-foreground'
          }`}
        >
          <CalendarDays className="h-4 w-4" />
          {t.tabTraditionalBooking}
        </button>
      </div>

      {activeTab === 'ai' ? (
        <BookingChatPanel
          selectedVehicleId={selectedVehicle?.id ?? ''}
          defaultDealershipCode={
            dealerships.find((d) => d.code === 'HCM_Q7')?.code ??
            dealerships[0]?.code ??
            'HCM_Q7'
          }
          onAppointmentMutated={onRefreshAppointments}
        />
      ) : (
        <TraditionalBookingWizard
          dealerships={dealerships}
          serviceTypes={serviceTypes}
          selectedVehicle={selectedVehicle}
          onBookingSuccess={() => onRefreshAppointments()}
        />
      )}
    </div>
  );
}
