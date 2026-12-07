export const dynamic = "force-dynamic";
import { AppShell } from "@/components/app-shell";
import { getDashboardData } from "@/lib/repository";
import { AdminTrainingClient } from "@/components/admin-training-client";

export default async function AdminTrainingPage() {
  const data = await getDashboardData();
  const currentUser = data.currentUser;
  const isAuthorized = currentUser?.role === "admin" || currentUser?.role === "lead_technician" || currentUser?.role === "safety_officer";

  if (!isAuthorized) {
    return (
      <AppShell>
        <section className="eq-panel" style={{ border: '1px solid rgba(245, 158, 11, 0.2)', backgroundColor: 'rgba(245, 158, 11, 0.05)', color: '#fcd34d', padding: '1.25rem' }}>
          Access Denied. You do not have permission to view training records.
        </section>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <AdminTrainingClient trainingRecords={data.trainingRecords} profiles={data.profiles} machines={data.machines} />
    </AppShell>
  );
}
