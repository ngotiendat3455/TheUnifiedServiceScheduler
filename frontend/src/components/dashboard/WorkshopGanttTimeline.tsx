'use client';

import { useState, useTransition } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Play,
  ShieldAlert,
  Trash2,
  UserCheck,
  UserX,
  Wrench,
} from 'lucide-react';
import { updateAppointmentStatusAction } from '@/actions/appointments';
import {
  deactivateResourceBlockAction,
  updateBayScheduleStatusAction,
  updateTechnicianRosterAction,
} from '@/actions/operations';
import { calculateTimelineCoords, formatLocalTime } from '@/lib/formatters';
import {
  AppointmentItem,
  DashboardBayRow,
  DashboardTechnicianRow,
  UserRole,
} from '@/types/scheduler';

interface WorkshopGanttTimelineProps {
  timezone: string;
  userRole: UserRole;
  bayRows: DashboardBayRow[];
  technicianRows: DashboardTechnicianRow[];
  onOpenReassignModal: (appt: AppointmentItem) => void;
  onMutated: () => void;
}

const TIMELINE_HOURS = ['08:00', '09:00', '10:00', '11:00', '12:00', '13:00', '14:00', '15:00', '16:00'];

function getAppointmentBlockStyle(status: AppointmentItem['status']): string {
  switch (status) {
    case 'CONFIRMED':
      return 'border-emerald-400/70 bg-emerald-500/20 text-emerald-100';
    case 'AWAITING_REASSIGNMENT':
      return 'border-dashed border-warning bg-warning/20 text-amber-100';
    case 'IN_PROGRESS':
      return 'border-sky-400/70 bg-sky-500/25 text-sky-100';
    case 'COMPLETED':
      return 'border-border bg-muted/80 text-muted-foreground';
    case 'CANCELLED':
      return 'border-destructive/50 bg-destructive/15 text-red-200';
  }
}

export function WorkshopGanttTimeline({
  timezone,
  userRole,
  bayRows,
  technicianRows,
  onOpenReassignModal,
  onMutated,
}: WorkshopGanttTimelineProps) {
  const [isPending, startTransition] = useTransition();
  const [actionError, setActionError] = useState<string | null>(null);
  const isManager = userRole === 'WORKSHOP_MANAGER';

  const handleToggleBayMaintenance = (bay: DashboardBayRow) => {
    setActionError(null);
    const nextStatus = bay.bayStatus === 'OPEN' ? 'MAINTENANCE' : 'OPEN';
    startTransition(async () => {
      const res = await updateBayScheduleStatusAction(
        bay.scheduleId,
        nextStatus,
        nextStatus === 'MAINTENANCE' ? 'Scheduled bay maintenance' : undefined,
      );
      if (!res.success) {
        setActionError(res.error?.message || 'Unable to update bay status.');
        return;
      }
      onMutated();
    });
  };

  const handleToggleTechSickLeave = (tech: DashboardTechnicianRow) => {
    setActionError(null);
    const nextStatus = tech.attendanceStatus === 'SICK_LEAVE' ? 'ON_DUTY' : 'SICK_LEAVE';
    startTransition(async () => {
      const res = await updateTechnicianRosterAction(
        tech.rosterId,
        nextStatus,
        nextStatus === 'SICK_LEAVE' ? 'Reported sick leave' : undefined,
      );
      if (!res.success) {
        setActionError(res.error?.message || 'Unable to update technician roster.');
        return;
      }
      onMutated();
    });
  };

  const handleRemoveBlock = (blockId: string) => {
    setActionError(null);
    startTransition(async () => {
      const res = await deactivateResourceBlockAction(blockId);
      if (!res.success) {
        setActionError(res.error?.message || 'Unable to remove block time.');
        return;
      }
      onMutated();
    });
  };

  const handleAdvanceStatus = (
    apptId: string,
    targetStatus: 'IN_PROGRESS' | 'COMPLETED',
  ) => {
    setActionError(null);
    startTransition(async () => {
      const res = await updateAppointmentStatusAction(apptId, targetStatus);
      if (!res.success) {
        setActionError(res.error?.message || 'Unable to transition appointment status.');
        return;
      }
      onMutated();
    });
  };

  return (
    <div className="rounded-2xl border border-border bg-accent p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <h2 className="text-sm font-bold uppercase tracking-wide text-foreground">
          Workshop Operations Timeline (08:00 – 17:00)
        </h2>
        <div className="flex flex-wrap items-center gap-3 text-[10px]">
          <span className="flex items-center gap-1 text-emerald-300">
            <span className="h-2.5 w-2.5 rounded-sm bg-emerald-500/60" /> CONFIRMED
          </span>
          <span className="flex items-center gap-1 text-amber-300">
            <span className="h-2.5 w-2.5 rounded-sm border border-dashed border-warning bg-warning/40" />{' '}
            AWAITING REASSIGNMENT
          </span>
          <span className="flex items-center gap-1 text-sky-300">
            <span className="h-2.5 w-2.5 rounded-sm bg-sky-500/60" /> IN PROGRESS
          </span>
          <span className="flex items-center gap-1 text-slate-300">
            <span className="h-2.5 w-2.5 rounded-sm bg-slate-500/60" /> BLOCK TIME
          </span>
        </div>
      </div>

      {actionError && (
        <div className="mb-3 rounded-lg border border-destructive/50 bg-destructive/15 px-3 py-2 text-xs text-red-200">
          {actionError}
        </div>
      )}

      <div className="overflow-x-auto">
        <div className="min-w-[820px]">
          {/* Hour Axis */}
          <div className="grid grid-cols-12 border-b border-border pb-2 text-[11px] font-mono text-muted-foreground">
            <div className="col-span-3 font-sans font-semibold text-foreground">Resource</div>
            <div className="col-span-9 grid grid-cols-9">
              {TIMELINE_HOURS.map((h) => (
                <div key={h} className="border-l border-border/50 pl-1">
                  {h}
                </div>
              ))}
            </div>
          </div>

          {/* Track 1: Service Bays */}
          <div className="mt-3 mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-secondary">
            <Wrench className="h-3.5 w-3.5" />
            Service Bays (Table 1 &amp; Block Time)
          </div>

          <div className="divide-y divide-border/70 rounded-xl border border-border bg-background/50">
            {bayRows.map((bay) => (
              <div key={bay.scheduleId} className="grid grid-cols-12 items-center">
                <div className="col-span-3 flex items-center justify-between gap-2 border-r border-border/70 p-2.5 text-xs">
                  <div>
                    <div className="font-semibold text-foreground">{bay.bayCode}</div>
                    <div className="text-[10px] text-muted-foreground">{bay.bayStatus}</div>
                  </div>
                  {isManager && bay.bayStatus !== 'CLOSED_HOLIDAY' && (
                    <button
                      type="button"
                      disabled={isPending}
                      onClick={() => handleToggleBayMaintenance(bay)}
                      className="cursor-pointer rounded-md border border-border bg-muted px-2 py-1 text-[10px] text-muted-foreground hover:border-warning hover:text-foreground"
                    >
                      {bay.bayStatus === 'OPEN' ? 'Maintenance' : 'Reopen'}
                    </button>
                  )}
                </div>

                <div className="col-span-9 relative h-16 bg-background/30">
                  {bay.bayStatus !== 'OPEN' && (
                    <div className="flex h-full items-center justify-center bg-destructive/15 text-xs font-semibold text-red-300">
                      {bay.bayStatus} {bay.notes ? `• ${bay.notes}` : ''}
                    </div>
                  )}

                  {bay.resourceBlocks.map((block) => {
                    const coords = calculateTimelineCoords(
                      block.startTime,
                      block.endTime,
                      8,
                      17,
                      timezone,
                    );
                    return (
                      <div
                        key={block.id}
                        style={{ left: `${coords.leftPct}%`, width: `${coords.widthPct}%` }}
                        title={`${block.blockType}: ${block.reason}`}
                        className="absolute top-1 bottom-1 z-10 flex items-center justify-between overflow-hidden rounded-lg border border-slate-400/50 bg-slate-700/70 px-2 text-[10px] text-slate-100"
                      >
                        <span className="truncate font-semibold">
                          BLOCK: {block.reason}
                        </span>
                        <button
                          type="button"
                          disabled={isPending}
                          onClick={() => handleRemoveBlock(block.id)}
                          title="Remove Block Time"
                          className="ml-1 shrink-0 cursor-pointer rounded p-0.5 hover:bg-destructive/50"
                        >
                          <Trash2 className="h-3 w-3" />
                        </button>
                      </div>
                    );
                  })}

                  {bay.appointments.map((appt) => {
                    const coords = calculateTimelineCoords(
                      appt.startTime,
                      appt.endTime,
                      8,
                      17,
                      timezone,
                    );
                    const startHHMM = formatLocalTime(appt.startTime, timezone);
                    const endHHMM = formatLocalTime(appt.endTime, timezone);
                    const isAwaiting = appt.status === 'AWAITING_REASSIGNMENT';

                    return (
                      <div
                        key={appt.id}
                        style={{ left: `${coords.leftPct}%`, width: `${coords.widthPct}%` }}
                        className={`absolute top-1.5 bottom-1.5 z-20 flex flex-col justify-between overflow-hidden rounded-lg border px-2 py-1 text-[10px] ${getAppointmentBlockStyle(
                          appt.status,
                        )}`}
                      >
                        <div className="flex items-center justify-between gap-1 font-semibold">
                          <span className="truncate">
                            {appt.bookingReference.slice(-6)} • {appt.vehicle.model}
                          </span>
                          <span className="shrink-0 font-mono">
                            {startHHMM}-{endHHMM}
                          </span>
                        </div>
                        <div className="flex items-center justify-between gap-1">
                          <span className="truncate opacity-90">{appt.technician.fullName}</span>
                          {isAwaiting ? (
                            <button
                              type="button"
                              onClick={() => onOpenReassignModal(appt)}
                              className="shrink-0 cursor-pointer rounded bg-warning px-1.5 py-0.5 text-[9px] font-bold text-background"
                            >
                              Reassign
                            </button>
                          ) : appt.status === 'CONFIRMED' ? (
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => handleAdvanceStatus(appt.id, 'IN_PROGRESS')}
                              title="Check vehicle into bay"
                              className="flex shrink-0 cursor-pointer items-center gap-0.5 rounded bg-sky-600 px-1.5 py-0.5 text-[9px] font-bold text-white hover:bg-sky-500"
                            >
                              <Play className="h-2.5 w-2.5" /> Start
                            </button>
                          ) : appt.status === 'IN_PROGRESS' ? (
                            <button
                              type="button"
                              disabled={isPending}
                              onClick={() => handleAdvanceStatus(appt.id, 'COMPLETED')}
                              title="Mark service completed"
                              className="flex shrink-0 cursor-pointer items-center gap-0.5 rounded bg-emerald-600 px-1.5 py-0.5 text-[9px] font-bold text-white hover:bg-emerald-500"
                            >
                              <CheckCircle2 className="h-2.5 w-2.5" /> Done
                            </button>
                          ) : null}
                        </div>
                      </div>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>

          {/* Track 2: Technicians */}
          <div className="mt-5 mb-1.5 flex items-center gap-1.5 text-[11px] font-bold uppercase tracking-wider text-tertiary">
            <UserCheck className="h-3.5 w-3.5" />
            Technicians &amp; Certifications (Table 2 &amp; Block Time)
          </div>

          <div className="divide-y divide-border/70 rounded-xl border border-border bg-background/50">
            {technicianRows.map((tech) => {
              const isSickOrOff =
                tech.attendanceStatus === 'SICK_LEAVE' || tech.attendanceStatus === 'OFF';

              return (
                <div key={tech.rosterId} className="grid grid-cols-12 items-center">
                  <div className="col-span-3 flex items-center justify-between gap-2 border-r border-border/70 p-2.5 text-xs">
                    <div className="min-w-0">
                      <div className="truncate font-semibold text-foreground">{tech.fullName}</div>
                      <div className="mt-1 flex flex-wrap gap-1">
                        {tech.skills.map((skill) => (
                          <span
                            key={skill}
                            className={`rounded px-1 py-0.5 font-mono text-[9px] ${
                              skill === 'EV_HIGH_VOLTAGE'
                                ? 'bg-secondary/20 font-bold text-secondary'
                                : 'bg-muted text-muted-foreground'
                            }`}
                          >
                            {skill === 'EV_HIGH_VOLTAGE'
                              ? 'EV_HV'
                              : skill === 'GENERAL_MAINTENANCE'
                                ? 'MAINT'
                                : skill === 'BRAKE_CHASSIS'
                                  ? 'BRAKE'
                                  : skill === 'AC_ELECTRICAL'
                                    ? 'AC'
                                    : 'DIAG'}
                          </span>
                        ))}
                      </div>
                    </div>

                    {isManager && tech.attendanceStatus !== 'OFF' && (
                      <button
                        type="button"
                        disabled={isPending}
                        onClick={() => handleToggleTechSickLeave(tech)}
                        className={`shrink-0 cursor-pointer rounded-md border px-2 py-1 text-[10px] font-semibold ${
                          tech.attendanceStatus === 'SICK_LEAVE'
                            ? 'border-emerald-500/50 bg-emerald-500/15 text-emerald-300'
                            : 'border-destructive/50 bg-destructive/15 text-red-200 hover:bg-destructive/30'
                        }`}
                      >
                        {tech.attendanceStatus === 'SICK_LEAVE' ? 'Restore' : 'Sick Leave'}
                      </button>
                    )}
                  </div>

                  <div className="col-span-9 relative h-16 bg-background/30">
                    {isSickOrOff && (
                      <div className="flex h-full items-center justify-center gap-1.5 bg-destructive/15 text-xs font-semibold text-red-300">
                        <UserX className="h-4 w-4" />
                        {tech.attendanceStatus}
                        {tech.absenceReason ? ` • ${tech.absenceReason}` : ''}
                      </div>
                    )}

                    {tech.resourceBlocks.map((block) => {
                      const coords = calculateTimelineCoords(
                        block.startTime,
                        block.endTime,
                        8,
                        17,
                        timezone,
                      );
                      return (
                        <div
                          key={block.id}
                          style={{ left: `${coords.leftPct}%`, width: `${coords.widthPct}%` }}
                          className="absolute top-1 bottom-1 z-10 flex items-center justify-between overflow-hidden rounded-lg border border-slate-400/50 bg-slate-700/70 px-2 text-[10px] text-slate-100"
                        >
                          <span className="truncate font-semibold">BLOCK: {block.reason}</span>
                          <button
                            type="button"
                            disabled={isPending}
                            onClick={() => handleRemoveBlock(block.id)}
                            className="ml-1 shrink-0 cursor-pointer rounded p-0.5 hover:bg-destructive/50"
                          >
                            <Trash2 className="h-3 w-3" />
                          </button>
                        </div>
                      );
                    })}

                    {tech.appointments.map((appt) => {
                      const coords = calculateTimelineCoords(
                        appt.startTime,
                        appt.endTime,
                        8,
                        17,
                        timezone,
                      );
                      const isAwaiting = appt.status === 'AWAITING_REASSIGNMENT';
                      return (
                        <div
                          key={appt.id}
                          style={{ left: `${coords.leftPct}%`, width: `${coords.widthPct}%` }}
                          className={`absolute top-1.5 bottom-1.5 z-20 flex flex-col justify-between overflow-hidden rounded-lg border px-2 py-1 text-[10px] ${getAppointmentBlockStyle(
                            appt.status,
                          )}`}
                        >
                          <div className="flex items-center justify-between gap-1 font-semibold">
                            <span className="truncate">{appt.serviceType.code}</span>
                            {isAwaiting && <AlertTriangle className="h-3 w-3 shrink-0 text-warning" />}
                          </div>
                          <div className="flex items-center justify-between gap-1">
                            <span className="truncate opacity-90">{appt.serviceBay.bayCode}</span>
                            {isAwaiting ? (
                              <span className="flex items-center gap-0.5 text-[9px] font-bold text-warning">
                                <ShieldAlert className="h-2.5 w-2.5" /> Hold
                              </span>
                            ) : (
                              <span className="font-mono text-[9px]">
                                {formatLocalTime(appt.startTime, timezone)}
                              </span>
                            )}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      </div>
    </div>
  );
}
