export const dynamic = "force-dynamic";
import { AppShell } from "@/components/app-shell";
import { getDashboardData } from "@/lib/repository";
import { MachinesDirectoryClient } from "@/components/machines-directory-client";

export default async function MachinesPage() {
  const data = await getDashboardData();

  return (
    <AppShell>
      <MachinesDirectoryClient machines={data.machines} bookings={data.bookings} />
    </AppShell>
  );
}
