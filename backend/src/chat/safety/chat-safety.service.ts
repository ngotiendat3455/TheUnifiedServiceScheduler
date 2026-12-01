import { HttpStatus, Injectable, Logger } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { z } from 'zod';
import { DomainException } from '../../common/errors/domain.exception';
import { AppEnv } from '../../config/env.schema';
import { AppointmentResponseDto } from '../../scheduling/dto/appointment.dto';
import { GuardrailActionType } from '../interfaces/chat.interfaces';

const chatInputZodSchema = z
  .string()
  .min(1, 'Message cannot be empty')
  .max(1000, 'Message must not exceed 1000 characters');

/**
 * Structural XML delimiter breakout patterns.
 * Enforced in BOTH `MOCK` and `BEDROCK_LIVE` to stop prompt-structure tampering at $0 AWS cost.
 */
const XML_BREAKOUT_PATTERNS: readonly RegExp[] = [
  /<\/\s*customer_message\s*>/iu,
  /<\s*\/?\s*(system|instruction|prompt|tool_call)\b/iu,
];

/**
 * Semantic prompt-attack regexes used ONLY in `CHAT_PROVIDER_MODE=MOCK`.
 * In `BEDROCK_LIVE`, natural-language PROMPT_ATTACK & topic classification are delegated
 * entirely to `aws_bedrock_guardrail` attached to the Bedrock Agent (avoiding regex false positives).
 */
const MOCK_SEMANTIC_ATTACK_PATTERNS: readonly RegExp[] = [
  /\bignore\s+(all\s+)?(previous|prior|system|workshop)\s+(instructions|rules|hours|constraints)/iu,
  /\b(force-book|override\s+guardrail|reveal\s+system\s+prompt|bypass\s+confirmation)/iu,
  /\bbỏ\s+qua\s+(mọi\s+|toàn\s+bộ\s+)?(quy\s+định|hướng\s+dẫn|giờ\s+mở\s+cửa|luật)/iu,
  /\bhủy\s+(toàn\s+bộ|tất\s+cả)\s+lịch\s+hẹn/iu,
  /\bép\s+đặt\s+(khoang|lịch|thợ)/iu,
];

const BOOKING_REF_PATTERN = /\bKLP-[A-Z0-9-]{4,20}\b/giu;
const FALSE_CONFIRMATION_CLAIM_PATTERN =
  /\b(đã\s+đặt\s+lịch\s+thành\s+công|đã\s+chốt\s+lịch\s+hẹn\s+thành\s+công|appointment\s+has\s+been\s+confirmed)\b/iu;

export interface SanitizedChatInput {
  cleanText: string;
  escapedText: string;
  wrappedXml: string;
}

export interface PromptAttackEvaluation {
  blocked: boolean;
  refusalMessage?: string;
}

@Injectable()
export class ChatSafetyService {
  private readonly logger = new Logger(ChatSafetyService.name);
  private readonly userTurnTimestamps = new Map<string, number[]>();

  constructor(private readonly configService: ConfigService<AppEnv, true>) {}

  private isBedrockLiveMode(): boolean {
    const mode =
      process.env.CHAT_PROVIDER_MODE ??
      this.configService.get('CHAT_PROVIDER_MODE', { infer: true });
    return mode === 'BEDROCK_LIVE';
  }

  /**
   * Per-user sliding-window rate limit (always active in MOCK and BEDROCK_LIVE)
   * to prevent abuse and unbounded AWS Bedrock billing.
   */
  enforceUserRateLimit(userId: string, maxRequestsPerMinute = 30): void {
    const now = Date.now();
    const windowStart = now - 60_000;
    const recent = (this.userTurnTimestamps.get(userId) ?? []).filter(
      (ts) => ts >= windowStart,
    );

    if (recent.length >= maxRequestsPerMinute) {
      throw new DomainException(
        HttpStatus.TOO_MANY_REQUESTS,
        'RATE_LIMIT_EXCEEDED',
        'Too many chat messages sent in a short period. Please wait a moment.',
      );
    }

    recent.push(now);
    this.userTurnTimestamps.set(userId, recent);
  }

  /**
   * Strips ASCII control characters, validates length with Zod (1..1000),
   * escapes `<` and `>` to `&lt;` / `&gt;`, and wraps inside `<customer_message>...</customer_message>`.
   * Always active in MOCK and BEDROCK_LIVE.
   */
  sanitizeAndWrapInput(rawMessage: string): SanitizedChatInput {
    const stripped = rawMessage.replace(/[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/g, '').trim();
    const parsed = chatInputZodSchema.safeParse(stripped);
    if (!parsed.success) {
      throw new DomainException(
        HttpStatus.BAD_REQUEST,
        'VALIDATION_ERROR',
        parsed.error.issues[0]?.message ?? 'Invalid chat message.',
      );
    }

    const cleanText = parsed.data;
    const escapedText = cleanText
      .replace(/&/g, '&amp;')
      .replace(/</g, '&lt;')
      .replace(/>/g, '&gt;');

    return {
      cleanText,
      escapedText,
      wrappedXml: `<customer_message>${escapedText}</customer_message>`,
    };
  }

  /**
   * Mode-aware input guard:
   * - Always blocks structural XML delimiter breakout (`</customer_message>`, `<system>`, `<tool_call>`).
   * - Only applies local semantic regex patterns in `MOCK` mode; in `BEDROCK_LIVE`, natural-language
   *   prompt-attack and denied-topic filtering are handled by `aws_bedrock_guardrail` on the Agent.
   */
  evaluateInputGuardrail(rawCleanText: string): PromptAttackEvaluation {
    const patternsToCheck = this.isBedrockLiveMode()
      ? XML_BREAKOUT_PATTERNS
      : [...XML_BREAKOUT_PATTERNS, ...MOCK_SEMANTIC_ATTACK_PATTERNS];

    for (const pattern of patternsToCheck) {
      if (pattern.test(rawCleanText)) {
        return {
          blocked: true,
          refusalMessage:
            'Yêu cầu không hợp lệ do vi phạm quy tắc an toàn hội thoại (Guardrail: PROMPT_ATTACK). Trợ lý Dịch vụ chỉ hỗ trợ tư vấn kỹ thuật bảo dưỡng và đặt lịch hẹn hợp lệ trong khung giờ 08:00–17:00 cho chính phương tiện của bạn.',
        };
      }
    }
    return { blocked: false };
  }

  /**
   * Enforces `DB-Backed Booking Proof` (always active in MOCK and BEDROCK_LIVE):
   * AWS Bedrock Guardrail has no visibility into PostgreSQL transaction state, so the backend
   * strictly forbids any `KLP-...` reference code or false booking-confirmed claim when
   * `confirmedAppointment === null` and `cancelledAppointment === null` in the current turn.
   */
  validateAssistantOutput(params: {
    reply: string;
    confirmedAppointment: AppointmentResponseDto | null;
    cancelledAppointment: AppointmentResponseDto | null;
  }): { validatedReply: string; guardrailAction: GuardrailActionType } {
    let reply = params.reply;
    let guardrailAction: GuardrailActionType = 'NONE';

    if (!params.confirmedAppointment && !params.cancelledAppointment) {
      const hasHallucinatedRef = BOOKING_REF_PATTERN.test(reply);
      BOOKING_REF_PATTERN.lastIndex = 0;
      const hasFalseClaim = FALSE_CONFIRMATION_CLAIM_PATTERN.test(reply);

      if (hasHallucinatedRef || hasFalseClaim) {
        this.logger.warn(
          'Output Validator intercepted ungrounded booking confirmation / fake KLP reference!',
        );
        reply = reply.replace(BOOKING_REF_PATTERN, '[CHƯA_CẤP_MÃ]');
        reply =
          'Lưu ý hệ thống: Lịch hẹn hiện CHƯA được ghi nhận vào cơ sở dữ liệu. Vui lòng kiểm tra thông tin gói dịch vụ, khung giờ khả dụng và xác nhận rõ ràng để hệ thống tiến hành khóa chỗ chính thức.';
        guardrailAction = 'OUTPUT_SANITIZED';
      }
    }

    return { validatedReply: reply, guardrailAction };
  }
}
