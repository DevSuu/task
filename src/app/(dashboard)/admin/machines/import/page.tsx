export const dynamic = "force-dynamic";
import { AppShell } from "@/components/app-shell";
import { BulkMachineImporter } from "@/components/bulk-machine-importer";
import { canManageMachines } from "@/lib/access";
import { getDashboardData } from "@/lib/repository";

export default async function ImportMachinesPage() {
  const data = await getDashboardData();

  return (
    <AppShell>
      <div className="eq-title-section">
        <h1 className="eq-title">Import Machines</h1>
        <p className="eq-subtitle">Create many machine profiles at once. Each imported machine receives its own QR code automatically.</p>
      </div>
      {canManageMachines(data.currentUser) ? (
        <BulkMachineImporter />
      ) : (
        <section className="eq-panel" style={{ border: '1px solid rgba(245, 158, 11, 0.2)', backgroundColor: 'rgba(245, 158, 11, 0.05)', color: '#fcd34d', padding: '1.25rem' }}>
          Admin or lead technician role required.
        </section>
      )}
    </AppShell>
  );
}
