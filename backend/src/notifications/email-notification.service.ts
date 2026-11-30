import { Injectable, Logger, OnModuleDestroy } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { OnEvent } from '@nestjs/event-emitter';
import * as nodemailer from 'nodemailer';
import { formatLocalDateTimeDisplay } from '../common/time/timezone.util';
import { AppEnv } from '../config/env.schema';
import {
  APPOINTMENT_EVENTS,
  AppointmentEmailEventPayload,
  DispatchedEmailRecord,
} from './appointment-events';

@Injectable()
export class EmailNotificationService implements OnModuleDestroy {
  private readonly logger = new Logger(EmailNotificationService.name);
  private readonly transporter: nodemailer.Transporter;
  private readonly sandboxOutbox: DispatchedEmailRecord[] = [];

  constructor(private readonly configService: ConfigService<AppEnv, true>) {
    const host = this.configService.get('SMTP_HOST', { infer: true });
    const port = this.configService.get('SMTP_PORT', { infer: true });
    this.transporter = nodemailer.createTransport({
      host,
      port,
      secure: false,
    });
  }

  onModuleDestroy(): void {
    this.transporter.close();
  }

  getOutboxSnapshot(): DispatchedEmailRecord[] {
    return [...this.sandboxOutbox];
  }

  clearOutbox(): void {
    this.sandboxOutbox.length = 0;
  }

  @OnEvent(APPOINTMENT_EVENTS.CONFIRMED, { async: true })
  async handleAppointmentConfirmed(payload: AppointmentEmailEventPayload): Promise<void> {
    const localStart = formatLocalDateTimeDisplay(
      new Date(payload.startTimeIso),
      payload.dealershipTimezone,
    );
    const localEnd = formatLocalDateTimeDisplay(
      new Date(payload.endTimeIso),
      payload.dealershipTimezone,
    );

    const subject = `[Keyloop Service] Xác nhận lịch hẹn #${payload.bookingReference}`;
    const text = [
      `Xin chào ${payload.customerFullName},`,
      '',
      `Lịch hẹn bảo dưỡng/sửa chữa của bạn đã được XÁC NHẬN thành công:`,
      `- Mã đặt lịch: ${payload.bookingReference}`,
      `- Chi nhánh: ${payload.dealershipName} (${payload.dealershipAddress})`,
      `- Phương tiện: ${payload.vehicleLabel}`,
      `- Gói dịch vụ: ${payload.serviceName} (${payload.durationMinutes} phút)`,
      `- Thời gian hẹn: ${localStart} -> ${localEnd} (${payload.dealershipTimezone})`,
      `- Khoang sửa chữa: ${payload.bayName} (${payload.bayCode})`,
      `- Kỹ thuật viên phụ trách: ${payload.technicianFullName} (${payload.technicianCode})`,
      '',
      'Lưu ý: Lễ tân sẽ liên hệ xác nhận lại trước giờ hẹn 60 phút. Vui lòng có mặt trước 10 phút.',
    ].join('\n');

    await this.dispatchFaultIsolated(
      APPOINTMENT_EVENTS.CONFIRMED,
      payload.bookingReference,
      payload.customerEmail,
      subject,
      text,
    );
  }

  @OnEvent(APPOINTMENT_EVENTS.CANCELLED, { async: true })
  async handleAppointmentCancelled(payload: AppointmentEmailEventPayload): Promise<void> {
    const localStart = formatLocalDateTimeDisplay(
      new Date(payload.startTimeIso),
      payload.dealershipTimezone,
    );

    const subject = `[Keyloop Service] Đã hủy lịch hẹn #${payload.bookingReference}`;
    const text = [
      `Xin chào ${payload.customerFullName},`,
      '',
      `Lịch hẹn #${payload.bookingReference} (${payload.serviceName} lúc ${localStart}) tại ${payload.dealershipName} đã được HỦY thành công.`,
      payload.cancelledReason ? `- Lý do hủy: ${payload.cancelledReason}` : '',
      '',
      'Khoang sửa chữa và kỹ thuật viên đã được giải phóng. Hẹn gặp lại bạn trong lần đặt lịch tiếp theo.',
    ]
      .filter((line) => line !== undefined)
      .join('\n');

    await this.dispatchFaultIsolated(
      APPOINTMENT_EVENTS.CANCELLED,
      payload.bookingReference,
      payload.customerEmail,
      subject,
      text,
    );
  }

  async sendViaTransport(options: nodemailer.SendMailOptions): Promise<void> {
    await this.transporter.sendMail(options);
  }

  private getDispatchMode(): 'SANDBOX' | 'SMTP' {
    if (process.env.EMAIL_DISPATCH_MODE === 'SMTP') {
      return 'SMTP';
    }
    if (process.env.EMAIL_DISPATCH_MODE === 'SANDBOX') {
      return 'SANDBOX';
    }
    return this.configService.get('EMAIL_DISPATCH_MODE', { infer: true });
  }

  private async dispatchFaultIsolated(
    eventType: DispatchedEmailRecord['eventType'],
    bookingReference: string,
    to: string,
    subject: string,
    text: string,
  ): Promise<void> {
    const mode = this.getDispatchMode();
    const from = this.configService.get('SMTP_FROM', { infer: true });
    const retryDelaysMs = process.env.NODE_ENV === 'test' ? [50, 100] : [500, 1500];

    try {
      if (mode === 'SMTP') {
        let lastError: unknown;
        for (let attempt = 0; attempt <= retryDelaysMs.length; attempt += 1) {
          try {
            await this.sendViaTransport({ from, to, subject, text });
            lastError = undefined;
            break;
          } catch (err: unknown) {
            lastError = err;
            if (attempt < retryDelaysMs.length) {
              await new Promise((resolve) => setTimeout(resolve, retryDelaysMs[attempt]));
            }
          }
        }
        if (lastError) {
          throw lastError;
        }
      }

      const record: DispatchedEmailRecord = {
        eventType,
        bookingReference,
        to,
        subject,
        text,
        mode,
        dispatchedAt: new Date().toISOString(),
      };
      this.sandboxOutbox.push(record);
      this.logger.log(
        JSON.stringify({
          event: 'email_dispatched',
          eventType,
          bookingReference,
          mode,
        }),
      );
    } catch (error: unknown) {
      // Fault Isolation: NEVER rethrow from async post-commit email listener
      this.logger.error(
        JSON.stringify({
          event: 'email_dispatch_failed',
          eventType,
          bookingReference,
          mode,
          reason: error instanceof Error ? error.message : String(error),
        }),
      );
    }
  }
}
