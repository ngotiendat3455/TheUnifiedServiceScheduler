'use client';

import { createContext, useContext, useState } from 'react';

export type LocaleCode = 'en' | 'vi';

interface I18nMessages {
  navBookingPortal: string;
  navOperationsBoard: string;
  demoSwitchLabel: string;
  personaMinh: string;
  personaLan: string;
  personaHung: string;
  signInRegister: string;
  signOut: string;
  yourVehicles: string;
  noVehicles: string;
  addVehicleBtn: string;
  tabAiBooking: string;
  tabTraditionalBooking: string;
  myAppointmentsTitle: string;
  appointmentsCountUnit: string;
  noAppointments: string;
  cancelAppointmentBtn: string;
  quickPromptsLabel: string;
  newSessionBtn: string;
  sendBtn: string;
  sendingBtn: string;
  chatPlaceholder: string;
  dashboardTitle: string;
  createBlockTimeBtn: string;
  walkInBookingBtn: string;
  syncRollingBtn: string;
}

const EN_MESSAGES: I18nMessages = {
  navBookingPortal: 'Booking Portal',
  navOperationsBoard: 'Workshop Operations',
  demoSwitchLabel: 'Demo Switch',
  personaMinh: 'Owner: Minh',
  personaLan: 'Advisor: Lan',
  personaHung: 'Manager: Hung',
  signInRegister: 'Sign In / Register',
  signOut: 'Sign Out',
  yourVehicles: 'Your Vehicles',
  noVehicles: 'No vehicles registered yet. Click "Add Vehicle" to register one.',
  addVehicleBtn: 'Add Vehicle',
  tabAiBooking: 'AI Service Advisor Chat',
  tabTraditionalBooking: 'Standard Time-Slot Picker',
  myAppointmentsTitle: 'My Appointments',
  appointmentsCountUnit: 'bookings',
  noAppointments: 'No appointments found. Book via AI Assistant or the time-slot picker.',
  cancelAppointmentBtn: 'Cancel Appointment',
  quickPromptsLabel: 'Quick prompts',
  newSessionBtn: 'New Session',
  sendBtn: 'Send',
  sendingBtn: 'Sending...',
  chatPlaceholder: 'Type a message... e.g. "My CR-V is at 40,000 km, is 09:00 open?"',
  dashboardTitle: 'Live Workshop Operations Board',
  createBlockTimeBtn: 'Create Block Time',
  walkInBookingBtn: 'Walk-in Booking',
  syncRollingBtn: 'Sync 60-Day Horizon',
};

const VI_MESSAGES: I18nMessages = {
  navBookingPortal: 'Cổng Đặt Lịch',
  navOperationsBoard: 'Vận Hành Xưởng',
  demoSwitchLabel: 'Chuyển vai trò',
  personaMinh: 'Chủ xe: Anh Minh',
  personaLan: 'Lễ tân: Chị Lan',
  personaHung: 'Quản lý: Anh Hùng',
  signInRegister: 'Đăng nhập / Đăng ký',
  signOut: 'Đăng xuất',
  yourVehicles: 'Xe của bạn',
  noVehicles: 'Chưa có phương tiện nào. Bấm "Thêm xe" để đăng ký.',
  addVehicleBtn: 'Thêm xe',
  tabAiBooking: 'Đặt lịch cùng Trợ lý AI',
  tabTraditionalBooking: 'Chọn khung giờ truyền thống',
  myAppointmentsTitle: 'Lịch hẹn của tôi',
  appointmentsCountUnit: 'lịch',
  noAppointments: 'Chưa có lịch hẹn nào. Hãy đặt lịch qua Trợ lý AI hoặc chọn giờ.',
  cancelAppointmentBtn: 'Hủy lịch hẹn',
  quickPromptsLabel: 'Gợi ý nhanh',
  newSessionBtn: 'Phiên mới',
  sendBtn: 'Gửi',
  sendingBtn: 'Đang gửi...',
  chatPlaceholder: 'Nhập tin nhắn... VD: "OK chốt giúp anh lúc 09:00 nhé"',
  dashboardTitle: 'Bảng Điều Phối Vận Hành Xưởng',
  createBlockTimeBtn: 'Tạo Block Time',
  walkInBookingBtn: 'Đặt lịch Walk-in',
  syncRollingBtn: 'Đồng bộ 60 ngày',
};

const DICTIONARIES: Record<LocaleCode, I18nMessages> = {
  en: EN_MESSAGES,
  vi: VI_MESSAGES,
};

interface I18nContextValue {
  locale: LocaleCode;
  setLocale: (next: LocaleCode) => void;
  t: I18nMessages;
}

const I18nContext = createContext<I18nContextValue>({
  locale: 'en',
  setLocale: () => {},
  t: EN_MESSAGES,
});

export function I18nProvider({ children }: { children: React.ReactNode }) {
  const [locale, setLocale] = useState<LocaleCode>('en');

  return (
    <I18nContext.Provider value={{ locale, setLocale, t: DICTIONARIES[locale] }}>
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  return useContext(I18nContext);
}
