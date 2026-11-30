import * as path from 'node:path';
import * as bcrypt from 'bcrypt';
import { PowertrainType, PrismaClient } from '@prisma/client';
import { parseDateColumnValue } from '../src/common/time/timezone.util';
import { syncRollingHorizon } from '../src/database/roster-generator';
import {
  DEALERSHIP_CODES,
  DEMO_DEFAULT_PASSWORD,
  DEMO_EMAILS,
  SEED_SERVICE_TYPES,
  SEED_TECHNICIANS,
  SEED_USERS,
} from '../src/database/seed-constants';
import { loadServiceGuidesFromDirectory } from '../src/database/service-guide-parser';

const prisma = new PrismaClient();

async function seedDealerships() {
  const q7 = await prisma.dealership.upsert({
    where: { code: DEALERSHIP_CODES.HCM_Q7 },
    update: {
      name: 'Keyloop Auto Service — Chi nhánh Quận 7',
      address: '808 Nguyễn Văn Linh, Phường Tân Phú, Quận 7, TP. Hồ Chí Minh',
      timezone: 'Asia/Ho_Chi_Minh',
      slotStepMinutes: 30,
      isActive: true,
    },
    create: {
      code: DEALERSHIP_CODES.HCM_Q7,
      name: 'Keyloop Auto Service — Chi nhánh Quận 7',
      address: '808 Nguyễn Văn Linh, Phường Tân Phú, Quận 7, TP. Hồ Chí Minh',
      timezone: 'Asia/Ho_Chi_Minh',
      slotStepMinutes: 30,
      isActive: true,
    },
  });

  const q1 = await prisma.dealership.upsert({
    where: { code: DEALERSHIP_CODES.HCM_Q1 },
    update: {
      name: 'Keyloop Auto Service — Chi nhánh Quận 1',
      address: '126 Trần Hưng Đạo, Phường Phạm Ngũ Lão, Quận 1, TP. Hồ Chí Minh',
      timezone: 'Asia/Ho_Chi_Minh',
      slotStepMinutes: 30,
      isActive: true,
    },
    create: {
      code: DEALERSHIP_CODES.HCM_Q1,
      name: 'Keyloop Auto Service — Chi nhánh Quận 1',
      address: '126 Trần Hưng Đạo, Phường Phạm Ngũ Lão, Quận 1, TP. Hồ Chí Minh',
      timezone: 'Asia/Ho_Chi_Minh',
      slotStepMinutes: 30,
      isActive: true,
    },
  });

  const holidays = [
    { date: '2026-09-02', name: 'Quốc Khánh Việt Nam' },
    { date: '2027-01-01', name: 'Tết Dương Lịch 2027' },
    { date: '2027-04-30', name: 'Ngày Giải Phóng Miền Nam' },
    { date: '2027-05-01', name: 'Ngày Quốc Tế Lao Động' },
    { date: '2027-09-02', name: 'Quốc Khánh Việt Nam' },
  ];

  for (const dealership of [q7, q1]) {
    for (const holiday of holidays) {
      const holidayDate = parseDateColumnValue(holiday.date);
      await prisma.dealershipHoliday.upsert({
        where: {
          dealershipId_holidayDate: {
            dealershipId: dealership.id,
            holidayDate,
          },
        },
        update: { name: holiday.name },
        create: {
          dealershipId: dealership.id,
          holidayDate,
          name: holiday.name,
        },
      });
    }
  }

  return new Map<string, string>([
    [q7.code, q7.id],
    [q1.code, q1.id],
  ]);
}

async function seedBaysAndTechnicians(dealershipIdByCode: Map<string, string>) {
  const q7Id = dealershipIdByCode.get(DEALERSHIP_CODES.HCM_Q7)!;
  const q1Id = dealershipIdByCode.get(DEALERSHIP_CODES.HCM_Q1)!;

  const bays = [
    { dealershipId: q7Id, bayCode: 'BAY_01', name: 'Bay #1 — Cầu nâng tiêu chuẩn' },
    { dealershipId: q7Id, bayCode: 'BAY_02', name: 'Bay #2 — Cầu nâng đa năng & EV' },
    { dealershipId: q7Id, bayCode: 'BAY_03', name: 'Bay #3 — Cầu nâng chẩn đoán & Phanh gầm' },
    { dealershipId: q1Id, bayCode: 'BAY_01', name: 'Bay #1 (Q1) — Cầu nâng tiêu chuẩn' },
    { dealershipId: q1Id, bayCode: 'BAY_02', name: 'Bay #2 (Q1) — Cầu nâng đa năng & EV' },
  ];

  for (const bay of bays) {
    await prisma.serviceBay.upsert({
      where: {
        dealershipId_bayCode: {
          dealershipId: bay.dealershipId,
          bayCode: bay.bayCode,
        },
      },
      update: { name: bay.name, isActive: true },
      create: {
        dealershipId: bay.dealershipId,
        bayCode: bay.bayCode,
        name: bay.name,
        isActive: true,
      },
    });
  }

  for (const tech of SEED_TECHNICIANS) {
    const dealershipId = dealershipIdByCode.get(tech.dealershipCode)!;
    await prisma.technician.upsert({
      where: {
        dealershipId_employeeCode: {
          dealershipId,
          employeeCode: tech.employeeCode,
        },
      },
      update: {
        fullName: tech.fullName,
        skills: [...tech.skills],
        workingDaysMask: [1, 2, 3, 4, 5, 6],
        isActive: true,
      },
      create: {
        dealershipId,
        employeeCode: tech.employeeCode,
        fullName: tech.fullName,
        skills: [...tech.skills],
        workingDaysMask: [1, 2, 3, 4, 5, 6],
        isActive: true,
      },
    });
  }
}

async function seedUsersAndVehicles(dealershipIdByCode: Map<string, string>) {
  const passwordHash = await bcrypt.hash(DEMO_DEFAULT_PASSWORD, 10);
  const userIdByEmail = new Map<string, string>();

  for (const u of SEED_USERS) {
    const dealershipId = u.dealershipCode ? dealershipIdByCode.get(u.dealershipCode)! : null;
    const saved = await prisma.user.upsert({
      where: { email: u.email },
      update: {
        fullName: u.fullName,
        phone: u.phone,
        role: u.role,
        dealershipId,
        passwordHash,
      },
      create: {
        email: u.email,
        fullName: u.fullName,
        phone: u.phone,
        role: u.role,
        dealershipId,
        passwordHash,
      },
    });
    userIdByEmail.set(u.email, saved.id);
  }

  const minhId = userIdByEmail.get(DEMO_EMAILS.CUSTOMER_MINH)!;
  const thaoId = userIdByEmail.get(DEMO_EMAILS.CUSTOMER_THAO)!;

  const vehicles = [
    {
      customerId: minhId,
      vin: '1HGCM82633A004352',
      licensePlate: '51K-888.99',
      make: 'Honda',
      model: 'CR-V',
      year: 2024,
      powertrain: PowertrainType.ICE,
      currentMileageKm: 39_800,
    },
    {
      customerId: minhId,
      vin: 'RLVVF8AA000123456',
      licensePlate: '51K-999.88',
      make: 'VinFast',
      model: 'VF8',
      year: 2025,
      powertrain: PowertrainType.EV,
      currentMileageKm: 15_000,
    },
    {
      customerId: thaoId,
      vin: 'JTDBCMFE100654321',
      licensePlate: '51L-246.80',
      make: 'Toyota',
      model: 'Corolla Cross HEV',
      year: 2024,
      powertrain: PowertrainType.HYBRID,
      currentMileageKm: 20_500,
    },
  ];

  for (const v of vehicles) {
    await prisma.vehicle.upsert({
      where: { vin: v.vin },
      update: {
        customerId: v.customerId,
        licensePlate: v.licensePlate,
        make: v.make,
        model: v.model,
        year: v.year,
        powertrain: v.powertrain,
        currentMileageKm: v.currentMileageKm,
      },
      create: v,
    });
  }
}

async function seedServiceCatalogAndGuides() {
  const serviceTypeIdByCode = new Map<string, string>();

  for (const st of SEED_SERVICE_TYPES) {
    const saved = await prisma.serviceType.upsert({
      where: { code: st.code },
      update: {
        name: st.name,
        description: st.description,
        durationMinutes: st.durationMinutes,
        requiredSkill: st.requiredSkill,
        compatiblePowertrains: [...st.compatiblePowertrains],
        estimatedPriceVnd: st.estimatedPriceVnd,
        isActive: true,
      },
      create: {
        code: st.code,
        name: st.name,
        description: st.description,
        durationMinutes: st.durationMinutes,
        requiredSkill: st.requiredSkill,
        compatiblePowertrains: [...st.compatiblePowertrains],
        estimatedPriceVnd: st.estimatedPriceVnd,
        isActive: true,
      },
    });
    serviceTypeIdByCode.set(st.code, saved.id);
  }

  const guidesDir = path.resolve(__dirname, '../../docs/service-guides');
  const parsedGuides = loadServiceGuidesFromDirectory(guidesDir);

  let totalChunksSeeded = 0;
  for (const guide of parsedGuides) {
    const recommendedServiceTypeId = guide.recommendedServiceCode
      ? (serviceTypeIdByCode.get(guide.recommendedServiceCode) ?? null)
      : null;

    const savedGuide = await prisma.serviceGuideline.upsert({
      where: { guideId: guide.guideId },
      update: {
        slug: guide.slug,
        title: guide.title,
        category: guide.category,
        contentMarkdown: guide.contentMarkdown,
        compatiblePowertrains: guide.compatiblePowertrains,
        isBookableOnline: guide.isBookableOnline,
        recommendedServiceTypeId,
      },
      create: {
        guideId: guide.guideId,
        slug: guide.slug,
        title: guide.title,
        category: guide.category,
        contentMarkdown: guide.contentMarkdown,
        compatiblePowertrains: guide.compatiblePowertrains,
        isBookableOnline: guide.isBookableOnline,
        recommendedServiceTypeId,
      },
    });

    for (const chunk of guide.chunks) {
      await prisma.ragDocumentChunk.upsert({
        where: {
          guidelineId_chunkIndex: {
            guidelineId: savedGuide.id,
            chunkIndex: chunk.chunkIndex,
          },
        },
        update: {
          sectionHeading: chunk.sectionHeading,
          chunkText: chunk.chunkText,
          metadata: chunk.metadata,
        },
        create: {
          guidelineId: savedGuide.id,
          chunkIndex: chunk.chunkIndex,
          sectionHeading: chunk.sectionHeading,
          chunkText: chunk.chunkText,
          metadata: chunk.metadata,
        },
      });
      totalChunksSeeded += 1;
    }
  }

  return { guidesCount: parsedGuides.length, chunksCount: totalChunksSeeded };
}

export async function runSeed(): Promise<void> {
  const horizonDays = Number.parseInt(process.env.ROLLING_ROSTER_HORIZON_DAYS ?? '60', 10);

  const dealershipIdByCode = await seedDealerships();
  await seedBaysAndTechnicians(dealershipIdByCode);
  await seedUsersAndVehicles(dealershipIdByCode);
  const { guidesCount, chunksCount } = await seedServiceCatalogAndGuides();
  const rosterSummary = await syncRollingHorizon(prisma, { horizonDays });

  process.stdout.write(
    JSON.stringify({
      event: 'db_seed_completed',
      dealerships: dealershipIdByCode.size,
      serviceTypes: SEED_SERVICE_TYPES.length,
      serviceGuides: guidesCount,
      ragChunks: chunksCount,
      rosterSync: rosterSummary,
    }) + '\n',
  );
}

if (require.main === module) {
  runSeed()
    .catch((error: unknown) => {
      process.stderr.write(`Seed failed: ${error instanceof Error ? error.stack : String(error)}\n`);
      process.exitCode = 1;
    })
    .finally(async () => {
      await prisma.$disconnect();
    });
}
