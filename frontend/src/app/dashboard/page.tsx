import { WorkshopDashboardClient } from '@/components/dashboard/WorkshopDashboardClient';
import { getTomorrowDateStr } from '@/lib/formatters';
import { serverBackendFetch } from '@/lib/server-api';
import {
  DailyDashboardData,
  ServiceTypeItem,
  UserProfile,
  VehicleSummary,
} from '@/types/scheduler';

export const dynamic = 'force-dynamic';

export default async function WorkshopDashboardPage() {
  const [meRes, serviceTypesRes] = await Promise.all([
    serverBackendFetch<UserProfile>('/auth/me', { requireAuth: true }),
    serverBackendFetch<ServiceTypeItem[]>('/service-types'),
  ]);

  const currentUser = meRes.success ? meRes.data : null;
  const serviceTypes =
    serviceTypesRes.success && serviceTypesRes.data ? serviceTypesRes.data : [];

  const isStaff =
    currentUser?.role === 'SERVICE_ADVISOR' || currentUser?.role === 'WORKSHOP_MANAGER';

  let initialDashboard: DailyDashboardData | null = null;
  let demoVehicles: VehicleSummary[] = [];

  if (isStaff) {
    const defaultDate = getTomorrowDateStr(currentUser?.dealership?.timezone ?? 'Asia/Ho_Chi_Minh');
    const dashRes = await serverBackendFetch<DailyDashboardData>(
      `/operations/dashboard/daily?date=${defaultDate}`,
      { requireAuth: true },
    );
    initialDashboard = dashRes.success ? dashRes.data : null;

    // Fetch Minh's seeded vehicles for convenient 1-click Walk-In showcase booking
    const minhRes = await serverBackendFetch<{ user: UserProfile }>('/auth/demo-login', {
      method: 'POST',
      body: { persona: 'CUSTOMER_MINH' },
    });
    if (minhRes.success && minhRes.data?.user?.vehicles) {
      demoVehicles = minhRes.data.user.vehicles;
    }
  }

  return (
    <WorkshopDashboardClient
      currentUser={currentUser}
      initialDashboard={initialDashboard}
      serviceTypes={serviceTypes}
      demoVehicles={demoVehicles}
    />
  );
}
