import { BookingPortalClient } from '@/components/booking/BookingPortalClient';
import { serverBackendFetch } from '@/lib/server-api';
import {
  AppointmentItem,
  DealershipSummary,
  ServiceTypeItem,
  UserProfile,
} from '@/types/scheduler';

export const dynamic = 'force-dynamic';

export default async function CustomerPortalPage() {
  const [meRes, dealershipsRes, serviceTypesRes] = await Promise.all([
    serverBackendFetch<UserProfile>('/auth/me', { requireAuth: true }),
    serverBackendFetch<DealershipSummary[]>('/dealerships'),
    serverBackendFetch<ServiceTypeItem[]>('/service-types'),
  ]);

  const currentUser = meRes.success ? meRes.data : null;
  const dealerships = dealershipsRes.success && dealershipsRes.data ? dealershipsRes.data : [];
  const serviceTypes =
    serviceTypesRes.success && serviceTypesRes.data ? serviceTypesRes.data : [];

  let appointments: AppointmentItem[] = [];
  if (currentUser) {
    const apptsRes = await serverBackendFetch<AppointmentItem[]>('/appointments', {
      requireAuth: true,
    });
    appointments = apptsRes.success && apptsRes.data ? apptsRes.data : [];
  }

  return (
    <BookingPortalClient
      currentUser={currentUser}
      dealerships={dealerships}
      serviceTypes={serviceTypes}
      appointments={appointments}
    />
  );
}
