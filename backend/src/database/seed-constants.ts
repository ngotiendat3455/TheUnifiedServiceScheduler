import { PowertrainType, SkillCode, UserRole } from '@prisma/client';

export const DEMO_DEFAULT_PASSWORD = 'Password@123';

export const DEALERSHIP_CODES = {
  HCM_Q7: 'HCM_Q7',
  HCM_Q1: 'HCM_Q1',
} as const;

export const DEMO_EMAILS = {
  CUSTOMER_MINH: 'minh.nguyen@example.com',
  CUSTOMER_THAO: 'thao.pham@example.com',
  ADVISOR_LAN: 'lan.le@keyloop-demo.vn',
  MANAGER_HUNG: 'hung.tran@keyloop-demo.vn',
  MANAGER_KHOA_Q1: 'khoa.vo@keyloop-demo.vn',
} as const;

export const SERVICE_TYPE_CODES = {
  GENERAL_DIAGNOSTICS: 'GENERAL_DIAGNOSTICS',
  MAINT_MINOR_10K: 'MAINT_MINOR_10K',
  BRAKE_SUSPENSION: 'BRAKE_SUSPENSION',
  AC_CLIMATE_SERVICE: 'AC_CLIMATE_SERVICE',
  MAINT_MAJOR_40K: 'MAINT_MAJOR_40K',
  EV_HV_BATTERY_DIAG: 'EV_HV_BATTERY_DIAG',
} as const;

export interface SeedServiceTypeDefinition {
  code: string;
  name: string;
  description: string;
  durationMinutes: number;
  requiredSkill: SkillCode;
  compatiblePowertrains: PowertrainType[];
  estimatedPriceVnd: bigint;
}

export const SEED_SERVICE_TYPES: readonly SeedServiceTypeDefinition[] = [
  {
    code: SERVICE_TYPE_CODES.GENERAL_DIAGNOSTICS,
    name: 'Kiểm tra & Chẩn đoán lỗi tổng quát',
    description:
      'Kết nối máy chẩn đoán chuyên hãng OBD/Scan tool đọc lỗi điện tử, kiểm tra tổng quát khoang máy và gầm cho các triệu chứng chưa rõ nguyên nhân hoặc nổi đèn cảnh báo.',
    durationMinutes: 45,
    requiredSkill: SkillCode.DIAGNOSTICS,
    compatiblePowertrains: [PowertrainType.ICE, PowertrainType.HYBRID, PowertrainType.EV],
    estimatedPriceVnd: 450_000n,
  },
  {
    code: SERVICE_TYPE_CODES.MAINT_MINOR_10K,
    name: 'Bảo dưỡng định kỳ cấp nhỏ (5k/10k/20k/30k km)',
    description:
      'Thay dầu động cơ chính hãng, lọc dầu, vệ sinh lọc gió và kiểm tra nhanh 20 hạng mục an toàn định kỳ cho xe xăng/dầu và Hybrid.',
    durationMinutes: 60,
    requiredSkill: SkillCode.GENERAL_MAINTENANCE,
    compatiblePowertrains: [PowertrainType.ICE, PowertrainType.HYBRID],
    estimatedPriceVnd: 1_350_000n,
  },
  {
    code: SERVICE_TYPE_CODES.BRAKE_SUSPENSION,
    name: 'Kiểm tra & Bảo dưỡng Phanh – Gầm',
    description:
      'Tháo kiểm tra độ mòn má phanh, đĩa phanh, bảo dưỡng ắc phanh, kiểm tra giảm xóc, rotuyn lái và hệ thống treo khi phanh kêu hoặc gầm rung lắc.',
    durationMinutes: 90,
    requiredSkill: SkillCode.BRAKE_CHASSIS,
    compatiblePowertrains: [PowertrainType.ICE, PowertrainType.HYBRID, PowertrainType.EV],
    estimatedPriceVnd: 950_000n,
  },
  {
    code: SERVICE_TYPE_CODES.AC_CLIMATE_SERVICE,
    name: 'Bảo dưỡng & Sửa chữa Hệ thống Điều hòa',
    description:
      'Đo kiểm áp suất môi chất lạnh, nội soi vệ sinh giàn lạnh khử mùi ẩm mốc, kiểm tra lốc lạnh và quạt gió cabin.',
    durationMinutes: 90,
    requiredSkill: SkillCode.AC_ELECTRICAL,
    compatiblePowertrains: [PowertrainType.ICE, PowertrainType.HYBRID, PowertrainType.EV],
    estimatedPriceVnd: 1_100_000n,
  },
  {
    code: SERVICE_TYPE_CODES.MAINT_MAJOR_40K,
    name: 'Bảo dưỡng định kỳ cấp lớn (40k/80k km)',
    description:
      'Bảo dưỡng toàn diện mốc 40.000 km / 80.000 km: thay toàn bộ dung dịch định kỳ, lọc gió, dầu phanh, bảo dưỡng 4 cụm phanh, đảo lốp và quét lỗi toàn xe.',
    durationMinutes: 120,
    requiredSkill: SkillCode.GENERAL_MAINTENANCE,
    compatiblePowertrains: [PowertrainType.ICE, PowertrainType.HYBRID, PowertrainType.EV],
    estimatedPriceVnd: 3_850_000n,
  },
  {
    code: SERVICE_TYPE_CODES.EV_HV_BATTERY_DIAG,
    name: 'Kiểm tra & Bảo dưỡng Hệ thống Điện cao áp EV/Hybrid',
    description:
      'Chẩn đoán chuyên sâu BMS từng cell pin cao áp, đo điện trở cách điện, kiểm tra bộ sạc OBC/DC-DC và hệ thống làm mát pin bởi kỹ thuật viên chứng chỉ EV_HIGH_VOLTAGE.',
    durationMinutes: 180,
    requiredSkill: SkillCode.EV_HIGH_VOLTAGE,
    compatiblePowertrains: [PowertrainType.HYBRID, PowertrainType.EV],
    estimatedPriceVnd: 2_600_000n,
  },
];

export interface SeedTechnicianDefinition {
  dealershipCode: string;
  employeeCode: string;
  fullName: string;
  skills: SkillCode[];
}

export const SEED_TECHNICIANS: readonly SeedTechnicianDefinition[] = [
  // HCM_Q7 — 4 technicians with deliberate skill tiering for Skill Conservation & EV Rare Skill demos
  {
    dealershipCode: DEALERSHIP_CODES.HCM_Q7,
    employeeCode: 'TECH_Q7_01',
    fullName: 'Trần Văn Bình',
    skills: [SkillCode.GENERAL_MAINTENANCE],
  },
  {
    dealershipCode: DEALERSHIP_CODES.HCM_Q7,
    employeeCode: 'TECH_Q7_02',
    fullName: 'Lê Hoàng Nam',
    skills: [SkillCode.GENERAL_MAINTENANCE, SkillCode.BRAKE_CHASSIS, SkillCode.AC_ELECTRICAL],
  },
  {
    dealershipCode: DEALERSHIP_CODES.HCM_Q7,
    employeeCode: 'TECH_Q7_03',
    fullName: 'Phạm Quốc Khánh',
    skills: [SkillCode.DIAGNOSTICS, SkillCode.BRAKE_CHASSIS],
  },
  {
    dealershipCode: DEALERSHIP_CODES.HCM_Q7,
    employeeCode: 'TECH_Q7_04',
    fullName: 'Nguyễn Minh Tuấn',
    skills: [SkillCode.GENERAL_MAINTENANCE, SkillCode.DIAGNOSTICS, SkillCode.EV_HIGH_VOLTAGE],
  },
  // HCM_Q1 — 2 technicians for cross-dealership isolation tests (Invariant #5)
  {
    dealershipCode: DEALERSHIP_CODES.HCM_Q1,
    employeeCode: 'TECH_Q1_01',
    fullName: 'Đặng Quốc Huy',
    skills: [SkillCode.GENERAL_MAINTENANCE, SkillCode.BRAKE_CHASSIS, SkillCode.AC_ELECTRICAL],
  },
  {
    dealershipCode: DEALERSHIP_CODES.HCM_Q1,
    employeeCode: 'TECH_Q1_02',
    fullName: 'Vũ Đình Khoa',
    skills: [SkillCode.GENERAL_MAINTENANCE, SkillCode.DIAGNOSTICS, SkillCode.EV_HIGH_VOLTAGE],
  },
];

export interface SeedUserDefinition {
  email: string;
  fullName: string;
  phone: string;
  role: UserRole;
  dealershipCode: string | null;
}

export const SEED_USERS: readonly SeedUserDefinition[] = [
  {
    email: DEMO_EMAILS.CUSTOMER_MINH,
    fullName: 'Nguyễn Văn Minh',
    phone: '0901234567',
    role: UserRole.CUSTOMER,
    dealershipCode: null,
  },
  {
    email: DEMO_EMAILS.CUSTOMER_THAO,
    fullName: 'Phạm Thu Thảo',
    phone: '0908765432',
    role: UserRole.CUSTOMER,
    dealershipCode: null,
  },
  {
    email: DEMO_EMAILS.ADVISOR_LAN,
    fullName: 'Lê Thị Lan',
    phone: '0912345678',
    role: UserRole.SERVICE_ADVISOR,
    dealershipCode: DEALERSHIP_CODES.HCM_Q7,
  },
  {
    email: DEMO_EMAILS.MANAGER_HUNG,
    fullName: 'Trần Mạnh Hùng',
    phone: '0987654321',
    role: UserRole.WORKSHOP_MANAGER,
    dealershipCode: DEALERSHIP_CODES.HCM_Q7,
  },
  {
    email: DEMO_EMAILS.MANAGER_KHOA_Q1,
    fullName: 'Võ Đăng Khoa',
    phone: '0933445566',
    role: UserRole.WORKSHOP_MANAGER,
    dealershipCode: DEALERSHIP_CODES.HCM_Q1,
  },
];
