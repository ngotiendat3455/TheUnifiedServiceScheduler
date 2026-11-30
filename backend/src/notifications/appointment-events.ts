export const APPOINTMENT_EVENTS = {
  CONFIRMED: 'appointment.confirmed',
  CANCELLED: 'appointment.cancelled',
} as const;

export interface AppointmentEmailEventPayload {
  appointmentId: string;
  bookingReference: string;
  customerEmail: string;
  customerFullName: string;
  dealershipName: string;
  dealershipAddress: string;
  dealershipTimezone: string;
  vehicleLabel: string;
  serviceName: string;
  durationMinutes: number;
  startTimeIso: string;
  endTimeIso: string;
  bayName: string;
  bayCode: string;
  technicianFullName: string;
  technicianCode: string;
  cancelledReason?: string | null;
}

export interface DispatchedEmailRecord {
  eventType: typeof APPOINTMENT_EVENTS.CONFIRMED | typeof APPOINTMENT_EVENTS.CANCELLED;
  bookingReference: string;
  to: string;
  subject: string;
  text: string;
  mode: 'SANDBOX' | 'SMTP';
  dispatchedAt: string;
}
