'use client';

import { useEffect, useRef, useState } from 'react';
import {
  BookOpen,
  Bot,
  ChevronDown,
  ChevronRight,
  PlusCircle,
  Send,
  ShieldAlert,
  User,
} from 'lucide-react';
import { useI18n } from '@/context/i18n';
import {
  ActiveChatSession,
  AlternativeSlotSuggestion,
  ChatGuidedAction,
  ChatHistoryMessage,
  ChatTurnResponse,
  GuidedMenuOption,
  ProposalGroundingCard,
} from '@/types/scheduler';
import { ProposalGroundingCardView } from './ProposalGroundingCard';

interface BookingChatPanelProps {
  selectedVehicleId: string;
  defaultDealershipCode: string;
  onAppointmentMutated: () => void;
}

const QUICK_PROMPTS: ReadonlyArray<{ label: string; desc: string; prompt: string }> = [
  {
    label: 'Bảo dưỡng 10k km',
    desc: 'Thay dầu & kiểm tra định kỳ cơ bản',
    prompt: 'Xe sắp tới mốc bảo dưỡng 10.000 km, tư vấn gói phù hợp và kiểm tra giờ trống giúp anh',
  },
  {
    label: 'Bảo dưỡng 40k km',
    desc: 'Bảo dưỡng lớn mốc 4 vạn km',
    prompt: 'Xe gần 40.000 km cần bảo dưỡng lớn, kiểm tra giúp lịch trống gần nhất',
  },
  {
    label: 'Kiểm tra phanh',
    desc: 'Phanh kêu két két, rung khi thắng',
    prompt: 'Đạp phanh xe thấy kêu két két, kiểm tra giúp giờ trống dịch vụ phanh',
  },
  {
    label: 'Điều hòa yếu',
    desc: 'Kiểm tra gas & làm mát cabin',
    prompt: 'Điều hòa xe làm lạnh yếu, tư vấn gói kiểm tra điều hòa và lịch trống',
  },
  {
    label: 'Lỗi pin / sạc EV',
    desc: 'Cảnh báo pin cao áp cho xe điện',
    prompt: 'Xe điện báo lỗi hệ thống pin cao áp / sạc, kiểm tra giúp giờ trống',
  },
  {
    label: 'Đồng sơn / Bảo hiểm',
    desc: 'Tra cứu chính sách làm thân vỏ',
    prompt: 'Xe bị móp cửa, cho anh hỏi quy định đặt lịch làm đồng sơn',
  },
];

export function BookingChatPanel({
  selectedVehicleId,
  defaultDealershipCode,
  onAppointmentMutated,
}: BookingChatPanelProps) {
  const { t } = useI18n();
  const [sessionId, setSessionId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatHistoryMessage[]>([]);
  const [inputText, setInputText] = useState('');
  const [isLoadingSession, setIsLoadingSession] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [expandedTraceId, setExpandedTraceId] = useState<string | null>(null);
  const [lastTelemetry, setLastTelemetry] = useState<ChatTurnResponse['telemetry'] | null>(
    null,
  );
  const bottomRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    let active = true;
    async function loadActiveSession() {
      setIsLoadingSession(true);
      setErrorMsg(null);
      try {
        const res = await fetch('/api/chat', { method: 'GET', cache: 'no-store' });
        if (!res.ok) {
          if (res.status === 401 && active) {
            setMessages([]);
            setSessionId(null);
          }
          return;
        }
        const data = (await res.json()) as ActiveChatSession;
        if (active) {
          setSessionId(data.id);
          setMessages(data.messages);
        }
      } catch {
        if (active) {
          setErrorMsg('Unable to restore chat session.');
        }
      } finally {
        if (active) {
          setIsLoadingSession(false);
        }
      }
    }
    void loadActiveSession();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    bottomRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [messages.length]);

  const sendChatMessage = async (
    textToSend: string,
    options?: {
      dealershipCode?: string;
      guidedAction?: ChatGuidedAction;
    },
  ) => {
    const trimmed = textToSend.trim();
    if (!trimmed || isSending) return;

    setIsSending(true);
    setErrorMsg(null);
    setInputText('');

    const optimisticUserMsg: ChatHistoryMessage = {
      id: `temp-${Date.now()}`,
      turnNumber: messages.length + 1,
      role: 'USER',
      content: trimmed,
      citations: [],
      groundingCard: null,
      toolTraces: [],
      appointmentId: null,
      createdAt: new Date().toISOString(),
    };
    setMessages((prev) => [...prev, optimisticUserMsg]);

    try {
      const res = await fetch('/api/chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          message: trimmed,
          ...(sessionId ? { sessionId } : {}),
          ...(selectedVehicleId ? { vehicleId: selectedVehicleId } : {}),
          ...(options?.dealershipCode ? { dealershipCode: options.dealershipCode } : {}),
          ...(options?.guidedAction ? { guidedAction: options.guidedAction } : {}),
        }),
      });

      const payload = (await res.json()) as ChatTurnResponse & { message?: string };
      if (!res.ok) {
        setErrorMsg(payload.message || 'Unable to send message to AI Assistant.');
        return;
      }

      setSessionId(payload.sessionId);
      setLastTelemetry(payload.telemetry);

      const assistantMsg: ChatHistoryMessage = {
        id: `ai-${payload.turnNumber}-${Date.now()}`,
        turnNumber: payload.turnNumber,
        role:
          payload.telemetry.guardrailAction === 'BLOCKED_INPUT'
            ? 'SYSTEM_BLOCK'
            : 'ASSISTANT',
        content: payload.reply,
        citations: payload.citations,
        groundingCard: payload.groundingCard,
        toolTraces: payload.trace,
        appointmentId: payload.confirmedAppointment?.id ?? null,
        createdAt: new Date().toISOString(),
      };

      setMessages((prev) => [...prev, assistantMsg]);
      if (
        payload.confirmedAppointment ||
        payload.trace.some((step) => step.toolName === 'cancelMyAppointment')
      ) {
        onAppointmentMutated();
      }
    } catch {
      setErrorMsg('Network error while connecting to AI Assistant.');
    } finally {
      setIsSending(false);
    }
  };

  const handleStartNewSession = async () => {
    setErrorMsg(null);
    setIsSending(true);
    try {
      const res = await fetch('/api/chat?action=new', { method: 'POST' });
      if (res.ok) {
        const data = (await res.json()) as ActiveChatSession;
        setSessionId(data.id);
        setMessages([]);
        setLastTelemetry(null);
      }
    } finally {
      setIsSending(false);
    }
  };

  const handleConfirmProposal = (card: ProposalGroundingCard) => {
    void sendChatMessage(`Xác nhận đặt lịch khung ${card.localStartTime ?? ''} ngày ${card.date ?? ''}`, {
      dealershipCode: card.dealershipCode,
      guidedAction: {
        type: 'CONFIRM_SLOT',
        dealershipCode: card.dealershipCode,
        serviceCode: card.serviceCode,
        vehicleId: card.vehicleId ?? (selectedVehicleId || undefined),
        startTimeIso: card.startTimeIso,
      },
    });
  };

  const handlePickAlternativeSlot = (
    slot: AlternativeSlotSuggestion,
    card: ProposalGroundingCard,
  ) => {
    void sendChatMessage(`Chọn khung ${slot.localStartTime} ngày ${slot.date}`, {
      dealershipCode: card.dealershipCode,
      guidedAction: {
        type: 'CONFIRM_SLOT',
        dealershipCode: card.dealershipCode,
        serviceCode: card.serviceCode,
        vehicleId: card.vehicleId ?? (selectedVehicleId || undefined),
        startTimeIso: slot.startTime,
      },
    });
  };

  const handleSwitchProposalDate = (card: ProposalGroundingCard, nextIsoDate: string) => {
    const pkgLabel = card.serviceName ?? 'gói dịch vụ hiện tại';
    void sendChatMessage(`Đổi sang ngày ${nextIsoDate} (${pkgLabel})`, {
      dealershipCode: card.dealershipCode,
      guidedAction: {
        type: 'SWITCH_DATE',
        dealershipCode: card.dealershipCode,
        serviceCode: card.serviceCode,
        vehicleId: card.vehicleId ?? (selectedVehicleId || undefined),
        date: nextIsoDate,
      },
    });
  };

  const handleSwitchProposalDealership = (
    card: ProposalGroundingCard,
    nextDealershipCode: string,
  ) => {
    const branchLabel = nextDealershipCode === 'HCM_Q1' ? 'Quận 1 (HCM_Q1)' : 'Quận 7 (HCM_Q7)';
    void sendChatMessage(`Đổi sang chi nhánh ${branchLabel}`, {
      dealershipCode: nextDealershipCode,
      guidedAction: {
        type: 'SWITCH_DEALERSHIP',
        dealershipCode: nextDealershipCode,
        serviceCode: card.serviceCode,
        vehicleId: card.vehicleId ?? (selectedVehicleId || undefined),
        date: card.date,
      },
    });
  };

  const handleSelectGuidedOption = (card: ProposalGroundingCard, option: GuidedMenuOption) => {
    if (option.optionType === 'SERVICE') {
      void sendChatMessage(`Chọn gói ${option.label}`, {
        dealershipCode: card.dealershipCode ?? defaultDealershipCode,
        guidedAction: {
          type: 'SELECT_SERVICE',
          serviceCode: option.code,
          dealershipCode: card.dealershipCode ?? defaultDealershipCode,
          vehicleId: card.vehicleId ?? (selectedVehicleId || undefined),
        },
      });
    }
  };

  return (
    <div className="flex h-[600px] flex-col rounded-b-2xl bg-accent/60">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b border-border px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          <span className="text-[11px] font-medium text-muted-foreground">
            {t.quickPromptsLabel}:
          </span>
          <button
            type="button"
            disabled={isSending}
            onClick={() => void sendChatMessage('Menu dịch vụ')}
            className="cursor-pointer rounded-lg border border-secondary/50 bg-secondary/10 px-2.5 py-1 text-[11px] font-semibold text-secondary hover:bg-secondary/20 disabled:opacity-50"
          >
            Menu dịch vụ
          </button>
          {QUICK_PROMPTS.map((item) => (
            <button
              key={item.label}
              type="button"
              disabled={isSending}
              onClick={() => void sendChatMessage(item.prompt)}
              className="cursor-pointer rounded-lg border border-border bg-background/80 px-2.5 py-1 text-[11px] text-muted-foreground hover:border-secondary hover:text-foreground disabled:opacity-50"
            >
              {item.label}
            </button>
          ))}
        </div>

        <button
          type="button"
          onClick={() => void handleStartNewSession()}
          disabled={isSending}
          className="flex cursor-pointer items-center gap-1 rounded-lg border border-border bg-muted px-2.5 py-1 text-[11px] font-medium text-foreground hover:border-secondary"
        >
          <PlusCircle className="h-3.5 w-3.5 text-secondary" />
          {t.newSessionBtn}
        </button>
      </div>

      <div className="flex-1 space-y-4 overflow-y-auto p-4">
        {isLoadingSession ? (
          <div className="py-12 text-center text-xs text-muted-foreground">
            Restoring conversation session from PostgreSQL...
          </div>
        ) : messages.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-border bg-background/40 p-5 text-center text-xs text-muted-foreground">
            <Bot className="mx-auto mb-2 h-8 w-8 text-secondary" />
            <div className="font-semibold text-foreground">
              Keyloop Unified AI Service Advisor
            </div>
            <p className="mt-1">
              Chọn nhanh nhu cầu/triệu chứng bên dưới (hoặc mô tả tự do) để tra cứu Sổ tay kỹ
              thuật và xem khung giờ trống thực tế.
            </p>
            <div className="mt-4 grid grid-cols-2 gap-2 text-left sm:grid-cols-3">
              {QUICK_PROMPTS.map((item) => (
                <button
                  key={item.label}
                  type="button"
                  disabled={isSending}
                  onClick={() => void sendChatMessage(item.prompt)}
                  className="cursor-pointer rounded-xl border border-border bg-background/80 p-2.5 transition-colors hover:border-secondary hover:bg-secondary/10 disabled:opacity-50"
                >
                  <div className="text-xs font-semibold text-foreground">{item.label}</div>
                  <div className="mt-0.5 text-[11px] text-muted-foreground">{item.desc}</div>
                </button>
              ))}
            </div>
          </div>
        ) : (
          messages.map((msg, idx) => {
            const isUser = msg.role === 'USER';
            const isBlocked = msg.role === 'SYSTEM_BLOCK';
            const isLatestTurn = idx === messages.length - 1;
            const traceOpen = expandedTraceId === msg.id;

            return (
              <div
                key={msg.id}
                className={`flex gap-3 ${isUser ? 'justify-end' : 'justify-start'}`}
              >
                {!isUser && (
                  <div
                    className={`mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full ${
                      isBlocked ? 'bg-destructive/20 text-red-300' : 'bg-secondary/20 text-secondary'
                    }`}
                  >
                    {isBlocked ? <ShieldAlert className="h-4 w-4" /> : <Bot className="h-4 w-4" />}
                  </div>
                )}

                <div
                  className={`max-w-[85%] rounded-2xl px-4 py-3 text-xs leading-relaxed ${
                    isUser
                      ? 'bg-primary text-white'
                      : isBlocked
                        ? 'border border-destructive/60 bg-destructive/15 text-red-100'
                        : 'border border-border bg-background/90 text-foreground'
                  }`}
                >
                  {msg.citations.length > 0 && (
                    <div className="mb-2 flex flex-wrap gap-1.5">
                      {msg.citations.map((code) => (
                        <span
                          key={code}
                          className="inline-flex items-center gap-1 rounded-md border border-secondary/40 bg-secondary/10 px-2 py-0.5 text-[11px] font-semibold text-secondary"
                        >
                          <BookOpen className="h-3 w-3" />
                          Source: {code}
                        </span>
                      ))}
                    </div>
                  )}

                  <div className="whitespace-pre-wrap">{msg.content}</div>

                  {msg.groundingCard && (
                    <ProposalGroundingCardView
                      card={msg.groundingCard}
                      isLatestTurn={isLatestTurn}
                      isSending={isSending}
                      onConfirmProposal={() => handleConfirmProposal(msg.groundingCard!)}
                      onPickAlternativeSlot={(slot) =>
                        handlePickAlternativeSlot(slot, msg.groundingCard!)
                      }
                      onSwitchDate={
                        msg.groundingCard.cardType === 'AWAITING_CONFIRMATION'
                          ? handleSwitchProposalDate
                          : undefined
                      }
                      onSwitchDealership={
                        msg.groundingCard.cardType === 'AWAITING_CONFIRMATION'
                          ? handleSwitchProposalDealership
                          : undefined
                      }
                      onSelectGuidedOption={
                        msg.groundingCard.cardType === 'GUIDED_MENU'
                          ? handleSelectGuidedOption
                          : undefined
                      }
                    />
                  )}

                  {msg.toolTraces.length > 0 && (
                    <div className="mt-2.5 border-t border-border/70 pt-2">
                      <button
                        type="button"
                        onClick={() => setExpandedTraceId(traceOpen ? null : msg.id)}
                        className="flex cursor-pointer items-center gap-1 text-[11px] text-muted-foreground hover:text-secondary"
                      >
                        {traceOpen ? (
                          <ChevronDown className="h-3.5 w-3.5" />
                        ) : (
                          <ChevronRight className="h-3.5 w-3.5" />
                        )}
                        Agent Trace ({msg.toolTraces.length} ROC steps:{' '}
                        {msg.toolTraces.map((step) => step.toolName).join(' → ')})
                      </button>

                      {traceOpen && (
                        <div className="mt-2 space-y-1.5 rounded-lg bg-accent p-2 font-mono text-[11px] text-muted-foreground">
                          {msg.toolTraces.map((step) => (
                            <div
                              key={step.step}
                              className="border-b border-border/40 pb-1 last:border-0"
                            >
                              <span className="text-tertiary">
                                #{step.step} {step.toolName}
                              </span>{' '}
                              → <span className="text-emerald-300">{step.outcome}</span>{' '}
                              <span>({step.durationMs}ms)</span>
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  )}
                </div>

                {isUser && (
                  <div className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full bg-primary/30 text-tertiary">
                    <User className="h-4 w-4" />
                  </div>
                )}
              </div>
            );
          })
        )}
        <div ref={bottomRef} />
      </div>

      {errorMsg && (
        <div className="mx-4 mb-2 rounded-lg border border-destructive/50 bg-destructive/15 px-3 py-2 text-xs text-red-200">
          {errorMsg}
        </div>
      )}

      {lastTelemetry && (
        <div className="flex flex-wrap items-center gap-3 border-t border-border/60 bg-background/60 px-4 py-1.5 font-mono text-[10px] text-muted-foreground">
          <span>Mode: {lastTelemetry.providerMode}</span>
          <span>Latency: {lastTelemetry.latencyMs}ms</span>
          <span>CacheRead: {lastTelemetry.cacheReadInputTokens} tok</span>
          <span>Guardrail: {lastTelemetry.guardrailAction}</span>
        </div>
      )}

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendChatMessage(inputText);
        }}
        className="flex items-center gap-2 border-t border-border p-3"
      >
        <input
          type="text"
          value={inputText}
          onChange={(e) => setInputText(e.target.value)}
          disabled={isSending}
          placeholder={t.chatPlaceholder}
          className="flex-1 rounded-xl border border-border bg-background px-4 py-2.5 text-xs text-foreground outline-none focus:border-secondary disabled:opacity-50"
        />
        <button
          type="submit"
          disabled={isSending || !inputText.trim()}
          className="flex cursor-pointer items-center gap-1.5 rounded-xl bg-primary px-4 py-2.5 text-xs font-semibold text-white hover:bg-primary/90 disabled:opacity-50"
        >
          <Send className="h-3.5 w-3.5" />
          {isSending ? t.sendingBtn : t.sendBtn}
        </button>
      </form>
    </div>
  );
}
