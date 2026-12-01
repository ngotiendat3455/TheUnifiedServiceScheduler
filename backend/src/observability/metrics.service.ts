import { Injectable } from '@nestjs/common';
import { BookingChannel } from '@prisma/client';

export type BookingOutcomeMetric =
  | 'confirmed'
  | 'conflict_no_bay'
  | 'conflict_no_tech'
  | 'conflict_slot'
  | 'rejected_4xx';

export interface MetricsSnapshot {
  uptimeSeconds: number;
  booking_attempts_total: Record<string, number>;
  booking_tx_duration_ms: {
    count: number;
    avgMs: number;
    maxMs: number;
    lastMs: number;
  };
  bedrock_invocation_latency_ms: {
    count: number;
    avgMs: number;
    maxMs: number;
    lastMs: number;
  };
  ai_token_telemetry_total: {
    inputTokens: number;
    outputTokens: number;
    cacheWriteInputTokens: number;
    cacheReadInputTokens: number;
  };
}

@Injectable()
export class MetricsService {
  private readonly startedAtMs = Date.now();
  private readonly bookingCounters = new Map<string, number>();

  private txCount = 0;
  private txTotalMs = 0;
  private txMaxMs = 0;
  private txLastMs = 0;

  private aiCount = 0;
  private aiTotalMs = 0;
  private aiMaxMs = 0;
  private aiLastMs = 0;

  private inputTokensTotal = 0;
  private outputTokensTotal = 0;
  private cacheWriteTokensTotal = 0;
  private cacheReadTokensTotal = 0;

  recordBookingAttempt(
    channel: BookingChannel,
    outcome: BookingOutcomeMetric,
    txDurationMs: number,
  ): void {
    const key = `channel=${channel.toLowerCase()},result=${outcome}`;
    this.bookingCounters.set(key, (this.bookingCounters.get(key) ?? 0) + 1);

    this.txCount += 1;
    this.txTotalMs += txDurationMs;
    this.txLastMs = txDurationMs;
    if (txDurationMs > this.txMaxMs) {
      this.txMaxMs = txDurationMs;
    }
  }

  recordAiInvocation(params: {
    latencyMs: number;
    inputTokens: number;
    outputTokens: number;
    cacheWriteInputTokens: number;
    cacheReadInputTokens: number;
  }): void {
    this.aiCount += 1;
    this.aiTotalMs += params.latencyMs;
    this.aiLastMs = params.latencyMs;
    if (params.latencyMs > this.aiMaxMs) {
      this.aiMaxMs = params.latencyMs;
    }

    this.inputTokensTotal += params.inputTokens;
    this.outputTokensTotal += params.outputTokens;
    this.cacheWriteTokensTotal += params.cacheWriteInputTokens;
    this.cacheReadTokensTotal += params.cacheReadInputTokens;
  }

  getSnapshot(): MetricsSnapshot {
    const attemptsRecord: Record<string, number> = {};
    for (const [key, value] of this.bookingCounters.entries()) {
      attemptsRecord[key] = value;
    }

    return {
      uptimeSeconds: Math.round((Date.now() - this.startedAtMs) / 1000),
      booking_attempts_total: attemptsRecord,
      booking_tx_duration_ms: {
        count: this.txCount,
        avgMs: this.txCount > 0 ? Number((this.txTotalMs / this.txCount).toFixed(2)) : 0,
        maxMs: this.txMaxMs,
        lastMs: this.txLastMs,
      },
      bedrock_invocation_latency_ms: {
        count: this.aiCount,
        avgMs: this.aiCount > 0 ? Number((this.aiTotalMs / this.aiCount).toFixed(2)) : 0,
        maxMs: this.aiMaxMs,
        lastMs: this.aiLastMs,
      },
      ai_token_telemetry_total: {
        inputTokens: this.inputTokensTotal,
        outputTokens: this.outputTokensTotal,
        cacheWriteInputTokens: this.cacheWriteTokensTotal,
        cacheReadInputTokens: this.cacheReadTokensTotal,
      },
    };
  }
}
