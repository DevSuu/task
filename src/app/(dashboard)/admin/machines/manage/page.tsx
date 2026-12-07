export const dynamic = "force-dynamic";
import { AppShell } from "@/components/app-shell";
import { AdminMachineManager } from "@/components/admin-machine-manager";
import { canManageMachines } from "@/lib/access";
import { getDashboardData } from "@/lib/repository";

export default async function ManageMachinesPage() {
  const data = await getDashboardData();

  return (
    <AppShell>
      <div className="eq-title-section">
        <h1 className="eq-title">Machine Manager</h1>
        <p className="eq-subtitle">Add, edit, remove, or adjust equipment information without handling IDs or QR tokens.</p>
      </div>
      {canManageMachines(data.currentUser) ? (
        <AdminMachineManager initialMachines={data.machines} profiles={data.profiles} orgUnits={data.orgUnits} />
      ) : (
        <section className="eq-panel" style={{ border: '1px solid rgba(245, 158, 11, 0.2)', backgroundColor: 'rgba(245, 158, 11, 0.05)', color: '#fcd34d', padding: '1.25rem' }}>
          Admin or lead technician role required.
        </section>
      )}
    </AppShell>
  );
}
