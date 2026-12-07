export const dynamic = "force-dynamic";
import { AppShell } from "@/components/app-shell";
import { getDashboardData } from "@/lib/repository";
import { prisma } from "@/lib/prisma";
import { AdminUsersClient } from "@/components/admin-users-client";

export default async function AdminUsersPage() {
  const data = await getDashboardData();
  const currentUser = data.currentUser;
  
  let isAuthorized = false;
  if (currentUser) {
    const managedUnits = await prisma.orgUnit.findMany({
      where: { managerId: currentUser.id },
      select: { level: true }
    });
    const isLeaderL2 = managedUnits.some(u => u.level === 2);
    const isLeaderL3 = managedUnits.some(u => u.level === 3);
    isAuthorized = currentUser.role === "admin" || currentUser.role === "lead_technician" || isLeaderL2 || isLeaderL3;
  }

  if (!isAuthorized) {
    return (
      <AppShell>
        <section className="eq-panel" style={{ border: '1px solid rgba(245, 158, 11, 0.2)', backgroundColor: 'rgba(245, 158, 11, 0.05)', color: '#fcd34d', padding: '1.25rem' }}>
          Access Denied. You do not have permission to view the personnel directory.
        </section>
      </AppShell>
    );
  }

  const canAssignRoles = currentUser?.role === "admin" || currentUser?.role === "lead_technician";

  return (
    <AppShell>
      <AdminUsersClient profiles={data.profiles} orgUnits={data.orgUnits} canAssignRoles={canAssignRoles} />
    </AppShell>
  );
}
