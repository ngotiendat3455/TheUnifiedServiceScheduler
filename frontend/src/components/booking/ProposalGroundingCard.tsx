'use client';

import {
  AlertTriangle,
  Building2,
  CalendarClock,
  CalendarDays,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  ListChecks,
  ShieldAlert,
} from 'lucide-react';
import {
  AlternativeSlotSuggestion,
  GuidedMenuOption,
  ProposalGroundingCard,
} from '@/types/scheduler';

interface ProposalGroundingCardProps {
  card: ProposalGroundingCard;
  isLatestTurn: boolean;
  isSending: boolean;
  onConfirmProposal: () => void;
  onPickAlternativeSlot: (slot: AlternativeSlotSuggestion) => void;
  onSwitchDate?: (card: ProposalGroundingCard, nextIsoDate: string) => void;
  onSwitchDealership?: (card: ProposalGroundingCard, nextDealershipCode: string) => void;
  onSelectGuidedOption?: (card: ProposalGroundingCard, option: GuidedMenuOption) => void;
}

interface WorkdayChip {
  isoDate: string;
  label: string;
}

const WEEKDAY_VN = ['CN', 'T2', 'T3', 'T4', 'T5', 'T6', 'T7'] as const;

function buildQuickWorkdayChips(activeDate?: string): WorkdayChip[] {
  const chips: WorkdayChip[] = [];
  const cursor = new Date();
  cursor.setHours(12, 0, 0, 0);

  for (let offset = 1; offset <= 10 && chips.length < 3; offset += 1) {
    const d = new Date(cursor);
    d.setDate(cursor.getDate() + offset);
    if (d.getDay() === 0) continue; // Workshop closed on Sunday

    const yyyy = d.getFullYear();
    const mm = String(d.getMonth() + 1).padStart(2, '0');
    const dd = String(d.getDate()).padStart(2, '0');
    const isoDate = `${yyyy}-${mm}-${dd}`;
    const label =
      offset === 1
        ? `Ngày mai (${dd}/${mm})`
        : `${WEEKDAY_VN[d.getDay()]} (${dd}/${mm})`;

    chips.push({ isoDate, label });
  }

  if (activeDate && !chips.some((c) => c.isoDate === activeDate)) {
    const [yyyy, mm, dd] = activeDate.split('-');
    if (yyyy && mm && dd) {
      chips.unshift({ isoDate: activeDate, label: `${dd}/${mm}` });
    }
  }

  return chips.slice(0, 4);
}

export function ProposalGroundingCardView({
  card,
  isLatestTurn,
  isSending,
  onConfirmProposal,
  onPickAlternativeSlot,
  onSwitchDate,
  onSwitchDealership,
  onSelectGuidedOption,
}: ProposalGroundingCardProps) {
  if (card.cardType === 'GUIDED_MENU') {
    return (
      <div className="mt-2.5 rounded-xl border border-secondary/50 bg-background/85 p-3 text-xs">
        <div className="flex items-center gap-1.5 font-bold text-secondary">
          <ListChecks className="h-4 w-4" />
          {card.guidedTitle ?? 'Chọn gói dịch vụ phù hợp'}
        </div>
        {(card.vehicleLabel || card.dealershipName) && (
          <div className="mt-1 text-[11px] text-muted-foreground">
            {[card.vehicleLabel, card.dealershipName].filter(Boolean).join(' • ')}
          </div>
        )}
        {card.guidedOptions && card.guidedOptions.length > 0 && (
          <div className="mt-2.5 grid grid-cols-1 gap-2 sm:grid-cols-2">
            {card.guidedOptions.map((opt) => (
              <button
                key={`${opt.optionType}-${opt.code}`}
                type="button"
                disabled={!isLatestTurn || isSending || !onSelectGuidedOption}
                onClick={() => onSelectGuidedOption?.(card, opt)}
                className="cursor-pointer rounded-xl border border-border bg-accent/60 p-2.5 text-left transition-colors hover:border-secondary hover:bg-secondary/10 disabled:cursor-not-allowed disabled:opacity-50"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="font-semibold text-foreground">{opt.label}</span>
                  {opt.durationMinutes && (
                    <span className="shrink-0 rounded bg-secondary/15 px-1.5 py-0.5 font-mono text-[10px] font-semibold text-secondary">
                      {opt.durationMinutes}m
                    </span>
                  )}
                </div>
                {opt.description && (
                  <div className="mt-1 line-clamp-2 text-[11px] text-muted-foreground">
                    {opt.description}
                  </div>
                )}
                {opt.requiredSkill && (
                  <div className="mt-1.5 font-mono text-[10px] text-tertiary">
                    Skill: {opt.requiredSkill}
                  </div>
                )}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  if (card.cardType === 'OUT_OF_SCOPE_NOTICE') {
    return (
      <div className="mt-2.5 rounded-xl border border-warning/40 bg-warning/10 p-3 text-xs">
        <div className="flex items-center gap-1.5 font-semibold text-warning">
          <ShieldAlert className="h-4 w-4" />
          Out of Online Self-Booking Scope
        </div>
        {card.serviceName && (
          <div className="mt-1 text-foreground/90">{card.serviceName}</div>
        )}
      </div>
    );
  }

  if (card.cardType === 'CONFIRMED_BOOKING') {
    return (
      <div className="mt-2.5 rounded-xl border border-success/50 bg-success/10 p-3 text-xs">
        <div className="flex items-center justify-between gap-2">
          <span className="flex items-center gap-1.5 font-bold text-emerald-300">
            <CheckCircle2 className="h-4 w-4" />
            APPOINTMENT CONFIRMED
          </span>
          {card.bookingReference && (
            <span className="rounded-md bg-emerald-500/20 px-2 py-0.5 font-mono font-bold text-emerald-200">
              #{card.bookingReference}
            </span>
          )}
        </div>
        <div className="mt-2 grid grid-cols-2 gap-1.5 text-foreground/90">
          <div>• Service: {card.serviceName}</div>
          <div>• Dealership: {card.dealershipName}</div>
          <div>• Bay: {card.bayName}</div>
          <div>• Technician: {card.technicianFullName}</div>
        </div>
      </div>
    );
  }

  if (card.cardType === 'CONFLICT_ALTERNATIVES') {
    return (
      <div className="mt-2.5 rounded-xl border border-warning/50 bg-warning/10 p-3 text-xs">
        <div className="flex items-center gap-1.5 font-bold text-warning">
          <AlertTriangle className="h-4 w-4" />
          Slot Conflict — Select an available alternative:
        </div>
        {card.alternativeSlots && card.alternativeSlots.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {card.alternativeSlots.map((slot) => (
              <button
                key={`${slot.date}-${slot.startTime}`}
                type="button"
                disabled={!isLatestTurn || isSending}
                onClick={() => onPickAlternativeSlot(slot)}
                className="cursor-pointer rounded-lg border border-warning/60 bg-background px-2.5 py-1.5 text-xs font-medium text-foreground hover:bg-warning/20 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {slot.date} • {slot.localStartTime}–{slot.localEndTime}
              </button>
            ))}
          </div>
        )}
      </div>
    );
  }

  const otherSlots = (card.alternativeSlots ?? []).filter(
    (slot) =>
      !(slot.date === card.date && slot.localStartTime === card.localStartTime),
  );
  const workdayChips = buildQuickWorkdayChips(card.date);
  const alternateBranch =
    card.dealershipCode === 'HCM_Q7'
      ? { code: 'HCM_Q1', label: 'Đổi sang Quận 1 (HCM_Q1)' }
      : { code: 'HCM_Q7', label: 'Đổi sang Quận 7 (HCM_Q7)' };

  return (
    <div className="mt-2.5 rounded-xl border border-secondary/50 bg-background/80 p-3 text-xs">
      <div className="flex items-center gap-1.5 font-bold text-secondary">
        <ClipboardCheck className="h-4 w-4" />
        PROPOSAL AWAITING CONFIRMATION
      </div>
      <div className="mt-2 space-y-1 text-foreground/90">
        <div>
          • Package:{' '}
          <span className="font-semibold text-foreground">
            {card.serviceName} ({card.serviceCode})
          </span>{' '}
          • {card.durationMinutes}m • Skill{' '}
          <span className="font-mono text-tertiary">{card.requiredSkill}</span>
        </div>
        {card.vehicleLabel && <div>• Vehicle: {card.vehicleLabel}</div>}
        <div className="flex items-center gap-1.5">
          <CalendarClock className="h-3.5 w-3.5 text-tertiary" />
          <span>
            {card.dealershipName} • {card.date} •{' '}
            <strong className="text-secondary">
              {card.localStartTime} – {card.localEndTime}
            </strong>
          </span>
        </div>
      </div>

      {isLatestTurn && (
        <div className="mt-3 space-y-2.5 border-t border-border/60 pt-2.5">
          {/* Primary Confirm + All Available Time Slots for quick 1-click booking */}
          <div className="space-y-1.5">
            <div className="flex items-center gap-1 text-[11px] font-medium text-muted-foreground">
              <Clock className="h-3 w-3 text-secondary" />
              <span>Chọn khung giờ để chốt lịch ngay ({card.date}):</span>
            </div>
            <div className="flex flex-wrap items-center gap-1.5">
              <button
                type="button"
                disabled={isSending}
                onClick={onConfirmProposal}
                className="cursor-pointer rounded-lg bg-success px-3 py-1.5 text-xs font-semibold text-white hover:bg-emerald-500 disabled:opacity-50"
              >
                ✓ Chốt {card.localStartTime}
              </button>
              {otherSlots.map((alt) => (
                <button
                  key={`${alt.date}-${alt.startTime}`}
                  type="button"
                  disabled={isSending}
                  onClick={() => onPickAlternativeSlot(alt)}
                  className="cursor-pointer rounded-lg border border-border bg-muted px-2.5 py-1.5 text-xs font-medium text-foreground hover:border-secondary hover:bg-secondary/15 hover:text-secondary disabled:opacity-50"
                >
                  {alt.localStartTime}
                </button>
              ))}
            </div>
          </div>

          {/* Quick Date & Branch Switchers (zero typing needed) */}
          {(onSwitchDate || onSwitchDealership) && (
            <div className="flex flex-wrap items-center gap-1.5 pt-0.5">
              {onSwitchDate && (
                <>
                  <span className="inline-flex items-center gap-1 text-[11px] text-muted-foreground">
                    <CalendarDays className="h-3 w-3" />
                    Đổi ngày:
                  </span>
                  {workdayChips.map((chip) => {
                    const isActive = chip.isoDate === card.date;
                    return (
                      <button
                        key={chip.isoDate}
                        type="button"
                        disabled={isSending || isActive}
                        onClick={() => onSwitchDate(card, chip.isoDate)}
                        className={`rounded-md border px-2 py-1 text-[11px] transition-colors ${
                          isActive
                            ? 'border-secondary/60 bg-secondary/15 font-semibold text-secondary'
                            : 'cursor-pointer border-border bg-background/70 text-muted-foreground hover:border-secondary hover:text-foreground disabled:opacity-50'
                        }`}
                      >
                        {chip.label}
                      </button>
                    );
                  })}
                </>
              )}

              {onSwitchDealership && card.dealershipCode && (
                <button
                  type="button"
                  disabled={isSending}
                  onClick={() => onSwitchDealership(card, alternateBranch.code)}
                  className="inline-flex cursor-pointer items-center gap-1 rounded-md border border-border bg-background/70 px-2 py-1 text-[11px] text-muted-foreground hover:border-tertiary hover:text-tertiary disabled:opacity-50"
                >
                  <Building2 className="h-3 w-3" />
                  {alternateBranch.label}
                </button>
              )}
            </div>
          )}
        </div>
      )}
    </div>
  );
}
