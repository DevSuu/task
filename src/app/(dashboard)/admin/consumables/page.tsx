export const dynamic = "force-dynamic";
import { AppShell } from "@/components/app-shell";
import { getDashboardData } from "@/lib/repository";
import { AdminConsumablesClient } from "@/components/admin-consumables-client";

export default async function AdminConsumablesPage() {
  const data = await getDashboardData();
  const currentUser = data.currentUser;
  const isAuthorized = currentUser?.role === "admin" || currentUser?.role === "lead_technician" || currentUser?.role === "supporting_staff";

  if (!isAuthorized) {
    return (
      <AppShell>
        <section className="eq-panel" style={{ border: '1px solid rgba(245, 158, 11, 0.2)', backgroundColor: 'rgba(245, 158, 11, 0.05)', color: '#fcd34d', padding: '1.25rem' }}>
          Access Denied. You do not have permission to view consumables inventory.
        </section>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <AdminConsumablesClient consumables={data.consumables} machines={data.machines} />
    </AppShell>
  );
}
