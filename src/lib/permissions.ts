import { prisma } from "@/lib/prisma";

export async function getRecursiveManagedGroupIds(userId: string): Promise<string[]> {
  const currentUser = await prisma.user.findUnique({
    where: { id: userId },
    include: { managedUnits: true, leaderships: true }
  });

  const directManagedVars = [
    ...(currentUser?.role === "Leader" && currentUser.orgUnitId ? [currentUser.orgUnitId] : []),
    ...(currentUser?.managedUnits.map(mu => mu.id) || []),
    ...(currentUser?.leaderships.map(leadership => leadership.orgUnitId) || []),
  ];
  
  if (directManagedVars.length === 0) return [];

  const allUnits = await prisma.orgUnit.findMany({ select: { id: true, parentId: true } });
  
  const allManagedGroupIds = new Set(directManagedVars);
  let currentLevelIds = Array.from(allManagedGroupIds);
  
  while (currentLevelIds.length > 0) {
    const children = allUnits.filter(
      u => u.parentId && currentLevelIds.includes(u.parentId) && !allManagedGroupIds.has(u.id)
    );
    const childIds = children.map(u => u.id);
    childIds.forEach(id => allManagedGroupIds.add(id));
    currentLevelIds = childIds;
  }

  return Array.from(allManagedGroupIds) as string[];
}
