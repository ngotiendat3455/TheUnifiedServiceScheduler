'use client';

import { AlertTriangle, CalendarCheck2, Gauge, PhoneCall } from 'lucide-react';
import { DailyDashboardData } from '@/types/scheduler';

interface OperationsKpiStripProps {
  metrics: DailyDashboardData['metrics'];
}

export function OperationsKpiStrip({ metrics }: OperationsKpiStripProps) {
  const activeCount = metrics.confirmedCount + metrics.inProgressCount;
  const utilizationPct = Math.round(metrics.bayUtilizationRate * 100);

  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      <div className="rounded-2xl border border-border bg-accent p-4">
        <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          <span>Active Bookings</span>
          <CalendarCheck2 className="h-4 w-4 text-emerald-400" />
        </div>
        <div className="mt-2 text-2xl font-bold text-foreground">{activeCount}</div>
        <div className="mt-1 text-[11px] text-muted-foreground">
          {metrics.confirmedCount} Confirmed • {metrics.inProgressCount} In Progress •{' '}
          {metrics.completedCount} Completed
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-accent p-4">
        <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          <span>1h Pre-Arrival Check</span>
          <PhoneCall className="h-4 w-4 text-secondary" />
        </div>
        <div className="mt-2 text-2xl font-bold text-secondary">
          {metrics.pendingPreArrivalCount}
        </div>
        <div className="mt-1 text-[11px] text-muted-foreground">
          Unverified appointments awaiting confirmation call
        </div>
      </div>

      <div
        className={`rounded-2xl border p-4 ${
          metrics.awaitingReassignmentCount > 0
            ? 'border-warning/70 bg-warning/10'
            : 'border-border bg-accent'
        }`}
      >
        <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          <span>Awaiting Reassignment</span>
          <AlertTriangle
            className={`h-4 w-4 ${
              metrics.awaitingReassignmentCount > 0 ? 'text-warning' : 'text-muted-foreground'
            }`}
          />
        </div>
        <div
          className={`mt-2 text-2xl font-bold ${
            metrics.awaitingReassignmentCount > 0 ? 'text-warning' : 'text-foreground'
          }`}
        >
          {metrics.awaitingReassignmentCount}
        </div>
        <div className="mt-1 text-[11px] text-muted-foreground">
          {metrics.awaitingReassignmentCount > 0
            ? 'Action required by Workshop Manager'
            : 'All active bookings have valid Bay & Tech'}
        </div>
      </div>

      <div className="rounded-2xl border border-border bg-accent p-4">
        <div className="flex items-center justify-between text-[11px] font-semibold uppercase tracking-wider text-muted-foreground">
          <span>Bay Utilization</span>
          <Gauge className="h-4 w-4 text-tertiary" />
        </div>
        <div className="mt-2 text-2xl font-bold text-foreground">{utilizationPct}%</div>
        <div className="mt-1 text-[11px] text-muted-foreground">
          Scheduled lift capacity occupied on selected date
        </div>
      </div>
    </div>
  );
}
