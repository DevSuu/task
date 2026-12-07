import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getEffectiveRole, getManagedOrgUnitIds, getVisibleUserIdsForOrgPanels, isAdmin } from "@/lib/authz";

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    // DB role so analytics access tier reflects role changes immediately.
    const userRole = (await getEffectiveRole(session.user.id, session.user.role)) || "Employee";
    const effectiveSessionUser = { ...session.user, role: userRole };
    if (isAdmin(effectiveSessionUser)) {
      return NextResponse.json({
        accessLevel: 1,
        personal: null,
        level3: null,
        level2: null,
        level1: { byDivision: [], slaByDivision: [], crossDivTasks: 0, ghostTelemetry: [], dx: { name: "System", tasksCreated: 0, tasksAssigned: 0, meetingsOrganized: 0, meetingsAttended: 0, totalInteractions: 0, headcount: 0 } },
      });
    }

    const currentUser = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { orgUnitId: true, velocityPoints: true, orgUnit: { select: { level: true } } }
    });

    const myGroupId = currentUser?.orgUnitId;
    const managedGroupIds = await getManagedOrgUnitIds(session.user.id);
    const visibleUserIds = await getVisibleUserIdsForOrgPanels(effectiveSessionUser);

    let accessLevel = 4;
    if (userRole === "Leader" || managedGroupIds.length > 0) {
        const myLevel = currentUser?.orgUnit?.level || 3;
        if (myLevel <= 2) accessLevel = 2;
        else accessLevel = 3;
    }

    const accessCondition: any[] = [
      { creatorId: session.user.id },
      { assignees: { some: { id: session.user.id } } }
    ];

    if (myGroupId) {
       accessCondition.push({ assigneeGroups: { some: { id: myGroupId } } });
    }
    if (managedGroupIds.length > 0) {
       accessCondition.push({ assigneeGroups: { some: { id: { in: managedGroupIds } } } });
       accessCondition.push({ assignees: { some: { orgUnitId: { in: managedGroupIds } } } });
    }

    const tasks = await prisma.task.findMany({
      where: { OR: accessCondition },
      include: { 
        assignees: { 
          select: { id: true, name: true, orgUnitId: true } 
        } 
      }
    });

    const fourteenDaysAgo = new Date();
    fourteenDaysAgo.setDate(fourteenDaysAgo.getDate() - 14);

    const [allUnits, myEvents, myWikis, myActs] = await Promise.all([
       prisma.orgUnit.findMany({ select: { id: true, parentId: true, name: true, level: true } }),
       prisma.event.findMany({
         where: { 
           startTime: { gt: fourteenDaysAgo },
           OR: [
             { organizerId: session.user.id },
             { attendees: { some: { id: session.user.id } } }
           ]
         },
         include: { attendees: { select: { id: true } } }
       }),
       prisma.wikiDocument.count({ where: { creatorId: session.user.id } }),
       prisma.activity.findMany({
         where: { userId: session.user.id, createdAt: { gt: fourteenDaysAgo } },
         select: { createdAt: true }
       })
    ]);

    const unitMap = new Map<string, any>();
    allUnits.forEach((u: any) => unitMap.set(u.id, u));

    function traceLevel(startOrgId: string | null, targetLevel: number): string | null {
        if (!startOrgId) return null;
        let curr = startOrgId;
        while (curr) {
            const u = unitMap.get(curr);
            if (!u) return null;
            if (u.level === targetLevel) return u.name;
            if (u.level < targetLevel) return null;
            curr = u.parentId;
        }
        return null;
    }

    const personalDx = { tasksCreated: 0, tasksAssigned: 0, meetingsOrganized: 0, meetingsAttended: 0, totalInteractions: myActs.length, headcount: 1 };
    
    type DxMatrix = { name: string, tasksCreated: number, tasksAssigned: number, meetingsOrganized: number, meetingsAttended: number, totalInteractions: number, headcount: number };
    const orgDx: DxMatrix = { name: "Organization", tasksCreated: 0, tasksAssigned: 0, meetingsOrganized: 0, meetingsAttended: 0, totalInteractions: 0, headcount: 0 };
    
    const managedUserIds = new Set<string>();
    const userToL3 = new Map<string, string>();
    const userToL2 = new Map<string, string>();

    let meetingHours = 0;
    myEvents.forEach((e: any) => {
       const ms = new Date(e.endTime).getTime() - new Date(e.startTime).getTime();
       meetingHours += (ms / (1000 * 60 * 60));
       
       if (e.organizerId === session.user.id) personalDx.meetingsOrganized++;
       if (e.attendees.some((a: any) => a.id === session.user.id)) personalDx.meetingsAttended++;
    });

    const activityPulseArray = Array(14).fill(0);
    myActs.forEach((act: any) => {
        const diffDays = Math.ceil(Math.abs(new Date().getTime() - new Date(act.createdAt).getTime()) / (1000 * 60 * 60 * 24)) - 1; 
        if (diffDays >= 0 && diffDays < 14) activityPulseArray[13 - diffDays]++; 
    });

    const personal = {
        byStatus: { Pending: 0, "In Progress": 0, Review: 0, Done: 0 },
        byPriority: { High: 0, Medium: 0, Low: 0 },
        est: 0, log: 0, onTime: 0, late: 0, points: currentUser?.velocityPoints || 0,
        meetingBurn: meetingHours, wikiCount: myWikis,
        pulse: activityPulseArray.map((val, i) => ({ day: `D-${13-i}`, actions: val }))
    };

    const level3Data = { byAssignee: {} as Record<string, number>, estLogs: {} as Record<string, { est: number, log: number }>, dxByTeam: {} as Record<string, DxMatrix> };
    const level2Data = { byTeam: {} as Record<string, number>, slaByTeam: {} as Record<string, { late: number, onTime: number }>, crossTeamTasks: 0, dxByDivision: {} as Record<string, DxMatrix> };
    const level1Data = { byDivision: {} as Record<string, number>, slaByDivision: {} as Record<string, { late: number, onTime: number }>, crossDivTasks: 0 };

    // PRE-SEED ZERO VALUES FOR ALL DOWNSTREAM DEPENDENCIES
    if (accessLevel <= 3) {
        const managedUsersResult = await prisma.user.findMany({
            where: { id: { in: visibleUserIds } },
            select: { id: true, name: true, orgUnitId: true }
        });
        managedUsersResult.forEach((u: any) => {
            const n = u.name || "Unknown";
            managedUserIds.add(u.id);
            level3Data.byAssignee[n] = 0;
            level3Data.estLogs[n] = { est: 0, log: 0 };

            const l3Name = traceLevel(u.orgUnitId, 3);
            const l2Name = traceLevel(u.orgUnitId, 2);
            
            if (l3Name) {
                if (!level3Data.dxByTeam[l3Name]) level3Data.dxByTeam[l3Name] = { name: l3Name, tasksCreated: 0, tasksAssigned: 0, meetingsOrganized: 0, meetingsAttended: 0, totalInteractions: 0, headcount: 0 };
                level3Data.dxByTeam[l3Name].headcount++;
                userToL3.set(u.id, l3Name);
            }

            if (l2Name) {
                if (!level2Data.dxByDivision[l2Name]) level2Data.dxByDivision[l2Name] = { name: l2Name, tasksCreated: 0, tasksAssigned: 0, meetingsOrganized: 0, meetingsAttended: 0, totalInteractions: 0, headcount: 0 };
                level2Data.dxByDivision[l2Name].headcount++;
                userToL2.set(u.id, l2Name);
            }
            
            orgDx.headcount++;
        });

        // Fetch Unit DX Sub-queries
        if (managedUserIds.size > 0) {
            const arrIds = Array.from(managedUserIds);
            const [unitActs, unitEvents] = await Promise.all([
                prisma.activity.findMany({ where: { userId: { in: arrIds }, createdAt: { gt: fourteenDaysAgo } }, select: { userId: true } }),
                prisma.event.findMany({
                    where: { 
                       startTime: { gt: fourteenDaysAgo },
                       OR: [ { organizerId: { in: arrIds } }, { attendees: { some: { id: { in: arrIds } } } } ]
                    },
                    include: { attendees: { select: { id: true } } }
                })
            ]);
            
            unitActs.forEach((act: any) => {
                const l3 = userToL3.get(act.userId);
                const l2 = userToL2.get(act.userId);
                if (l3 && level3Data.dxByTeam[l3]) level3Data.dxByTeam[l3].totalInteractions++;
                if (l2 && level2Data.dxByDivision[l2]) level2Data.dxByDivision[l2].totalInteractions++;
                orgDx.totalInteractions++;
            });

            unitEvents.forEach((e: any) => {
                const orgL3 = userToL3.get(e.organizerId);
                const orgL2 = userToL2.get(e.organizerId);
                if (orgL3 && level3Data.dxByTeam[orgL3]) level3Data.dxByTeam[orgL3].meetingsOrganized++;
                if (orgL2 && level2Data.dxByDivision[orgL2]) level2Data.dxByDivision[orgL2].meetingsOrganized++;
                if (managedUserIds.has(e.organizerId)) orgDx.meetingsOrganized++;

                e.attendees.forEach((a: any) => { 
                    const attL3 = userToL3.get(a.id);
                    const attL2 = userToL2.get(a.id);
                    if (attL3 && level3Data.dxByTeam[attL3]) level3Data.dxByTeam[attL3].meetingsAttended++;
                    if (attL2 && level2Data.dxByDivision[attL2]) level2Data.dxByDivision[attL2].meetingsAttended++;
                    if (managedUserIds.has(a.id)) orgDx.meetingsAttended++;
                });
            });
        }
    }

    if (accessLevel <= 2) {
        const managedL3Units = allUnits.filter((u: any) => u.level === 3 && (accessLevel === 1 || managedGroupIds.includes(u.id) || managedGroupIds.includes(u.parentId || "")));
        managedL3Units.forEach((u: any) => {
            level2Data.byTeam[u.name] = 0;
            level2Data.slaByTeam[u.name] = { late: 0, onTime: 0 };
        });
    }

    if (accessLevel === 1) {
        const allL2Units = allUnits.filter((u: any) => u.level === 2);
        allL2Units.forEach((u: any) => {
            level1Data.byDivision[u.name] = 0;
            level1Data.slaByDivision[u.name] = { late: 0, onTime: 0 };
        });
    }

    const accessibleUserIdsForUnit = new Set<string>();
    const accessibleUserIdsForGhost = new Set<string>();
    tasks.forEach((t: any) => {
       const isPersonal = t.creatorId === session.user.id || (t.assignees && t.assignees.some((a: any) => a.id === session.user.id));
       const isDone = t.status === "Done";
       let isLate = false;
       
       if (isPersonal) {
           if (t.creatorId === session.user.id) personalDx.tasksCreated++;
           if (t.assignees && t.assignees.some((a: any) => a.id === session.user.id)) personalDx.tasksAssigned++;
       }

       if (accessLevel <= 3) {
           if (t.creatorId && managedUserIds.has(t.creatorId)) {
               const l3 = userToL3.get(t.creatorId);
               const l2 = userToL2.get(t.creatorId);
               if (l3 && level3Data.dxByTeam[l3]) level3Data.dxByTeam[l3].tasksCreated++;
               if (l2 && level2Data.dxByDivision[l2]) level2Data.dxByDivision[l2].tasksCreated++;
               orgDx.tasksCreated++;
           }
           if (t.assignees) {
               t.assignees.forEach((a: any) => { 
                   if (managedUserIds.has(a.id)) {
                       const l3 = userToL3.get(a.id);
                       const l2 = userToL2.get(a.id);
                       if (l3 && level3Data.dxByTeam[l3]) level3Data.dxByTeam[l3].tasksAssigned++;
                       if (l2 && level2Data.dxByDivision[l2]) level2Data.dxByDivision[l2].tasksAssigned++;
                       orgDx.tasksAssigned++;
                   }
               });
           }
       }

       if (isDone) {
          isLate = t.extensionStrikes > 0;
          if (!isLate && (t.originalDueDate || t.dueDate)) {
             const original = t.originalDueDate || t.dueDate;
             const doneD = new Date(t.updatedAt || t.createdAt);
             const origD = new Date(original!);
             doneD.setHours(0,0,0,0);
             origD.setHours(0,0,0,0);
             if (doneD > origD) isLate = true;
          }
       }

       if (isPersonal) {
           if (t.status in personal.byStatus) personal.byStatus[t.status as keyof typeof personal.byStatus]++;
           if (t.priority in personal.byPriority) personal.byPriority[t.priority as keyof typeof personal.byPriority]++;
           personal.est += t.estimatedHours || 0;
           personal.log += t.loggedHours || 0;
           if (isDone) { if (isLate) personal.late++; else personal.onTime++; }
       }

       if (t.assignees && t.assignees.length > 0) {
           const l2TeamSet = new Set<string>();
           const l1DivSet = new Set<string>();

           t.assignees.forEach((a: any) => {
               const inHierarchy = accessLevel === 1 || (a.orgUnitId && managedGroupIds.includes(a.orgUnitId)) || a.orgUnitId === myGroupId;
               
               if (inHierarchy) {
                   const aName = a.name || "Unknown";
                   const l3UnitName = traceLevel(a.orgUnitId, 3);
                   const l2DivName = traceLevel(a.orgUnitId, 2);

                   if (l3UnitName) l2TeamSet.add(l3UnitName);
                   if (l2DivName) l1DivSet.add(l2DivName);
                   accessibleUserIdsForGhost.add(a.id);

                   // LEVEL 3 TAB: Track individuals direct outputs
                   if (accessLevel <= 3) {
                       level3Data.byAssignee[aName] = (level3Data.byAssignee[aName] || 0) + 1;
                       if (!level3Data.estLogs[aName]) level3Data.estLogs[aName] = { est: 0, log: 0 };
                       level3Data.estLogs[aName].est += (t.estimatedHours || 0);
                       level3Data.estLogs[aName].log += (t.loggedHours || 0);
                       accessibleUserIdsForUnit.add(a.id);
                   }

                   // LEVEL 2 TAB: Track L3 Units summarized
                   if (accessLevel <= 2 && l3UnitName) {
                       level2Data.byTeam[l3UnitName] = (level2Data.byTeam[l3UnitName] || 0) + 1;
                       if (isDone) {
                           if (!level2Data.slaByTeam[l3UnitName]) level2Data.slaByTeam[l3UnitName] = { late: 0, onTime: 0 };
                           if (isLate) level2Data.slaByTeam[l3UnitName].late++; else level2Data.slaByTeam[l3UnitName].onTime++;
                       }
                   }

                   // LEVEL 1 TAB: Track L2 Divisions summarized
                   if (accessLevel === 1 && l2DivName) {
                       level1Data.byDivision[l2DivName] = (level1Data.byDivision[l2DivName] || 0) + 1;
                       if (isDone) {
                           if (!level1Data.slaByDivision[l2DivName]) level1Data.slaByDivision[l2DivName] = { late: 0, onTime: 0 };
                           if (isLate) level1Data.slaByDivision[l2DivName].late++; else level1Data.slaByDivision[l2DivName].onTime++;
                       }
                   }
               }
           });
           
           if (l2TeamSet.size > 1 && accessLevel <= 2) level2Data.crossTeamTasks++;
           if (l1DivSet.size > 1 && accessLevel === 1) level1Data.crossDivTasks++;
       }
    });

    let unitLeaderboard: any[] = [];
    if (accessLevel <= 3 && accessibleUserIdsForUnit.size > 0) {
        const tops = await prisma.user.findMany({
            where: { id: { in: Array.from(accessibleUserIdsForUnit) } }, orderBy: { velocityPoints: "desc" }, take: 10, select: { name: true, velocityPoints: true }
        });
        unitLeaderboard = tops.map((p: any) => ({ name: p.name || "Unknown", value: p.velocityPoints }));
    }

    let ghostTelemetry: any[] = [];
    if (accessLevel === 1 && accessibleUserIdsForGhost.size > 0) {
        const ghostUsersData = await prisma.user.findMany({
            where: { id: { in: Array.from(accessibleUserIdsForGhost) } },
            include: { activities: { where: { createdAt: { gt: fourteenDaysAgo } }, take: 1 }, tasksAssigned: { where: { status: { not: "Done" } }, select: { id: true } } }
        });
        ghostTelemetry = ghostUsersData.filter((u: any) => u.activities.length === 0).map((u: any) => ({ name: u.name || "Unknown", pendingTasksCount: u.tasksAssigned.length, velocityPoints: u.velocityPoints }));
    }

    return NextResponse.json({
      accessLevel,
      personal: {
          byStatus: Object.entries(personal.byStatus).map(([name, value]) => ({ name, value })),
          byPriority: Object.entries(personal.byPriority).map(([name, value]) => ({ name, value })),
          timeTracking: [{ name: "Estimated", value: personal.est }, { name: "Logged", value: personal.log }],
          slaStats: [{ name: "On-Time", value: personal.onTime }, { name: "Late", value: personal.late }],
          points: personal.points, meetingBurn: personal.meetingBurn, wikiCount: personal.wikiCount, pulse: personal.pulse,
          dx: personalDx
      },
      level3: {
          byAssignee: Object.entries(level3Data.byAssignee).sort((a,b)=>b[1]-a[1]).slice(0,15).map(([name, value]) => ({ name, value })),
          leaderboard: unitLeaderboard,
          estAccr: Object.entries(level3Data.estLogs).sort((a,b)=>(b[1].est + b[1].log)-(a[1].est + a[1].log)).slice(0,15).map(([name, val]) => ({ name, ...val })),
          dx: Object.values(level3Data.dxByTeam).sort((a,b)=>b.tasksCreated-a.tasksCreated)
      },
      level2: {
          byTeam: Object.entries(level2Data.byTeam).sort((a,b)=>b[1]-a[1]).map(([name, value]) => ({ name, value })),
          slaByTeam: Object.entries(level2Data.slaByTeam).map(([name, val]) => ({ name, ...val })),
          crossTeamTasks: level2Data.crossTeamTasks,
          dx: Object.values(level2Data.dxByDivision).sort((a,b)=>b.tasksCreated-a.tasksCreated)
      },
      level1: {
          byDivision: Object.entries(level1Data.byDivision).sort((a,b)=>b[1]-a[1]).map(([name, value]) => ({ name, value })),
          slaByDivision: Object.entries(level1Data.slaByDivision).map(([name, val]) => ({ name, ...val })),
          crossDivTasks: level1Data.crossDivTasks,
          ghostTelemetry,
          dx: orgDx
      }
    });

  } catch (error) {
    console.error("Analytics Error:", error);
    return NextResponse.json({ error: "Analytics fail" }, { status: 500 });
  }
}
