export const dynamic = "force-dynamic";

import { getDashboardData } from "@/lib/repository";
import { QrPortalClient } from "@/components/qrhub/QrPortalClient";

export default async function QrHubPage() {
  const data = await getDashboardData();

  return (
    <QrPortalClient
      initialMachines={data.machines}
      initialBookings={data.bookings}
      currentUser={data.currentUser}
      profiles={data.profiles}
      orgUnits={data.orgUnits}
      trainingRecords={data.trainingRecords}
    />
  );
}
