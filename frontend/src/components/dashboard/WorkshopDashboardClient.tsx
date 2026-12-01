'use client';

import { useState, useTransition } from 'react';
import { useRouter } from 'next/navigation';
import {
  ChevronLeft,
  ChevronRight,
  Plus,
  RefreshCw,
  ShieldAlert,
  Wrench,
} from 'lucide-react';
import { demoLoginAction } from '@/actions/auth';
import { fetchDailyDashboardAction, syncRollingRosterAction } from '@/actions/operations';
import { useI18n } from '@/context/i18n';
import { shiftDateStr } from '@/lib/formatters';
import {
  AppointmentItem,
  DailyDashboardData,
  ServiceTypeItem,
  UserProfile,
  VehicleSummary,
} from '@/types/scheduler';
import { AwaitingReassignmentPanel } from './AwaitingReassignmentPanel';
import { CreateBlockTimeModal } from './CreateBlockTimeModal';
import { OperationsKpiStrip } from './OperationsKpiStrip';
import { PreArrivalQueuePanel } from './PreArrivalQueuePanel';
import { ReassignmentModal } from './ReassignmentModal';
import { WalkInBookingModal } from './WalkInBookingModal';
import { WorkshopGanttTimeline } from './WorkshopGanttTimeline';

interface WorkshopDashboardClientProps {
  currentUser: UserProfile | null;
  initialDashboard: DailyDashboardData | null;
  serviceTypes: ServiceTypeItem[];
  demoVehicles: VehicleSummary[];
}

export function WorkshopDashboardClient({
  currentUser,
  initialDashboard,
  serviceTypes,
  demoVehicles,
}: WorkshopDashboardClientProps) {
  const router = useRouter();
  const { t } = useI18n();
  const [dashboard, setDashboard] = useState<DailyDashboardData | null>(initialDashboard);
  const [selectedDate, setSelectedDate] = useState<string>(initialDashboard?.date ?? '');
  const [blockModalOpen, setBlockModalOpen] = useState(false);
  const [walkInModalOpen, setWalkInModalOpen] = useState(false);
  const [reassignTarget, setReassignTarget] = useState<AppointmentItem | null>(null);
  const [syncNotice, setSyncNotice] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  const isStaff =
    currentUser?.role === 'SERVICE_ADVISOR' || currentUser?.role === 'WORKSHOP_MANAGER';
  const isManager = currentUser?.role === 'WORKSHOP_MANAGER';

  const reloadDashboardForDate = (targetDate: string) => {
    setSelectedDate(targetDate);
    startTransition(async () => {
      const res = await fetchDailyDashboardAction(targetDate);
      if (res.success && res.data) {
        setDashboard(res.data);
      }
      router.refresh();
    });
  };

  const handleManualSync = () => {
    setSyncNotice(null);
    startTransition(async () => {
      const res = await syncRollingRosterAction();
      if (res.success && res.data) {
        setSyncNotice(
          `Synced ${res.data.horizonDays}-day horizon (+${res.data.baySchedulesInserted} bay rows, +${res.data.technicianRostersInserted} roster rows).`,
        );
        if (selectedDate) {
          const refreshed = await fetchDailyDashboardAction(selectedDate);
          if (refreshed.success && refreshed.data) {
            setDashboard(refreshed.data);
          }
        }
      }
    });
  };

  if (!currentUser || !isStaff || !dashboard) {
    return (
      <div className="mx-auto max-w-xl rounded-2xl border border-border bg-accent p-8 text-center">
        <ShieldAlert className="mx-auto mb-3 h-10 w-10 text-warning" />
        <h1 className="text-lg font-bold text-foreground">
          Workshop Staff Access Required
        </h1>
        <p className="mt-2 text-xs text-muted-foreground">
          The Operations Command Center is restricted to Service Advisors and Workshop Managers.
          Switch to a staff demo persona below to inspect the live timeline.
        </p>
        <div className="mt-5 flex flex-wrap justify-center gap-3">
          <button
            type="button"
            disabled={isPending}
            onClick={() => {
              startTransition(async () => {
                await demoLoginAction('ADVISOR_LAN');
                router.refresh();
              });
            }}
            className="cursor-pointer rounded-xl bg-primary px-5 py-2.5 text-xs font-bold text-white hover:bg-primary/90"
          >
            Switch to Service Advisor: Lan
          </button>
          <button
            type="button"
            disabled={isPending}
            onClick={() => {
              startTransition(async () => {
                await demoLoginAction('MANAGER_HUNG');
                router.refresh();
              });
            }}
            className="cursor-pointer rounded-xl bg-secondary px-5 py-2.5 text-xs font-bold text-background hover:bg-secondary/90"
          >
            Switch to Workshop Manager: Hung
          </button>
        </div>
      </div>
    );
  }

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-border bg-accent px-4 py-3">
        <div>
          <h1 className="text-sm font-bold uppercase tracking-wide text-foreground">
            {t.dashboardTitle} — {dashboard.dealership.name}
          </h1>
          <div className="text-[11px] text-muted-foreground">
            {dashboard.dealership.code} • Hours {dashboard.dealership.defaultOpenTime}–
            {dashboard.dealership.defaultCloseTime} ({dashboard.dealership.timezone})
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="flex items-center gap-1 rounded-xl border border-border bg-background p-1">
            <button
              type="button"
              disabled={isPending}
              onClick={() => reloadDashboardForDate(shiftDateStr(selectedDate, -1))}
              className="cursor-pointer rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <ChevronLeft className="h-4 w-4" />
            </button>
            <input
              type="date"
              value={selectedDate}
              onChange={(e) => reloadDashboardForDate(e.target.value)}
              className="bg-transparent px-2 text-xs font-semibold text-foreground outline-none"
            />
            <button
              type="button"
              disabled={isPending}
              onClick={() => reloadDashboardForDate(shiftDateStr(selectedDate, 1))}
              className="cursor-pointer rounded-lg p-1.5 text-muted-foreground hover:bg-muted hover:text-foreground"
            >
              <ChevronRight className="h-4 w-4" />
            </button>
          </div>

          <button
            type="button"
            onClick={() => setBlockModalOpen(true)}
            className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-border bg-muted px-3 py-2 text-xs font-semibold text-foreground hover:border-secondary"
          >
            <Wrench className="h-3.5 w-3.5 text-secondary" />
            {t.createBlockTimeBtn}
          </button>

          <button
            type="button"
            onClick={() => setWalkInModalOpen(true)}
            className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-primary px-3 py-2 text-xs font-semibold text-white hover:bg-primary/90"
          >
            <Plus className="h-3.5 w-3.5" />
            {t.walkInBookingBtn}
          </button>

          {isManager && (
            <button
              type="button"
              disabled={isPending}
              onClick={handleManualSync}
              className="flex cursor-pointer items-center gap-1.5 rounded-xl border border-secondary/50 bg-secondary/10 px-3 py-2 text-xs font-semibold text-secondary hover:bg-secondary/20"
            >
              <RefreshCw className={`h-3.5 w-3.5 ${isPending ? 'animate-spin' : ''}`} />
              {t.syncRollingBtn}
            </button>
          )}
        </div>
      </div>

      {syncNotice && (
        <div className="rounded-xl border border-secondary/50 bg-secondary/10 px-4 py-2 text-xs text-secondary">
          {syncNotice}
        </div>
      )}

      <OperationsKpiStrip metrics={dashboard.metrics} />

      <div className="grid gap-5 xl:grid-cols-12">
        <div className="xl:col-span-8">
          <WorkshopGanttTimeline
            timezone={dashboard.dealership.timezone}
            userRole={currentUser.role}
            bayRows={dashboard.bayRows}
            technicianRows={dashboard.technicianRows}
            onOpenReassignModal={setReassignTarget}
            onMutated={() => reloadDashboardForDate(selectedDate)}
          />
        </div>

        <div className="space-y-4 xl:col-span-4">
          <AwaitingReassignmentPanel
            items={dashboard.awaitingReassignmentQueue}
            onOpenReassignModal={setReassignTarget}
          />
          <PreArrivalQueuePanel
            timezone={dashboard.dealership.timezone}
            items={dashboard.preArrivalQueue}
            onMutated={() => reloadDashboardForDate(selectedDate)}
          />
        </div>
      </div>

      <CreateBlockTimeModal
        open={blockModalOpen}
        date={selectedDate}
        bayRows={dashboard.bayRows}
        technicianRows={dashboard.technicianRows}
        onClose={() => setBlockModalOpen(false)}
        onCreated={() => reloadDashboardForDate(selectedDate)}
      />

      <WalkInBookingModal
        open={walkInModalOpen}
        dealershipId={dashboard.dealership.id}
        date={selectedDate}
        serviceTypes={serviceTypes}
        demoVehicles={demoVehicles}
        onClose={() => setWalkInModalOpen(false)}
        onCreated={() => reloadDashboardForDate(selectedDate)}
      />

      <ReassignmentModal
        appointment={reassignTarget}
        userRole={currentUser.role}
        onClose={() => setReassignTarget(null)}
        onSuccess={() => reloadDashboardForDate(selectedDate)}
      />
    </div>
  );
}
