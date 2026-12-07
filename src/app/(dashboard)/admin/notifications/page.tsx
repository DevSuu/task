export const dynamic = "force-dynamic";
import { AppShell } from "@/components/app-shell";
import { getDashboardData } from "@/lib/repository";
import { AdminNotificationsClient } from "@/components/admin-notifications-client";

export default async function AdminNotificationsPage() {
  const data = await getDashboardData();
  const currentUser = data.currentUser;
  const isAuthorized = currentUser?.role === "admin" || currentUser?.role === "lead_technician";

  if (!isAuthorized) {
    return (
      <AppShell>
        <section className="eq-panel" style={{ border: '1px solid rgba(245, 158, 11, 0.2)', backgroundColor: 'rgba(245, 158, 11, 0.05)', color: '#fcd34d', padding: '1.25rem' }}>
          Access Denied. You do not have permission to view notification logs.
        </section>
      </AppShell>
    );
  }

  return (
    <AppShell>
      <AdminNotificationsClient notifications={data.notifications} profiles={data.profiles} preferences={data.notificationPreferences} />
    </AppShell>
  );
}
