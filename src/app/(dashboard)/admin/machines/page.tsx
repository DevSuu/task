export const dynamic = "force-dynamic";
import { AppShell } from "@/components/app-shell";
import { machineQrDataUrl, machineQrUrl } from "@/lib/qr";
import { getDashboardData } from "@/lib/repository";
import { readAppSettings } from "@/lib/store";
import { AdminMachinesClient } from "@/components/admin-machines-client";

export default async function AdminMachinesPage() {
  const data = await getDashboardData();
  const currentUser = data.currentUser;
  const isAuthorized = currentUser?.role === "admin" || currentUser?.role === "lead_technician";

  if (!isAuthorized) {
    return (
      <AppShell>
        <section className="eq-panel" style={{ border: '1px solid rgba(245, 158, 11, 0.2)', backgroundColor: 'rgba(245, 158, 11, 0.05)', color: '#fcd34d', padding: '1.25rem' }}>
          Access Denied. You do not have permission to administer assets.
        </section>
      </AppShell>
    );
  }

  const settings = await readAppSettings();
  const qrCards = await Promise.all(
    data.machines.map(async (machine) => ({
      machine,
      url: machineQrUrl(machine, settings.qrBaseUrl),
      dataUrl: await machineQrDataUrl(machine, settings.qrBaseUrl),
    })),
  );

  return (
    <AppShell>
      <AdminMachinesClient machines={data.machines} orgUnits={data.orgUnits} settings={settings} qrCards={qrCards} />
    </AppShell>
  );
}
