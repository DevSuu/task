import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { NotificationEngine } from "@/lib/NotificationEngine";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { isAdmin } from "@/lib/authz";

async function isAuthorizedCronRequest(request: Request) {
  const configuredSecret = process.env.CRON_SECRET;
  const suppliedSecret = request.headers.get("x-cron-secret");
  if (configuredSecret && suppliedSecret === configuredSecret) return true;

  const session = await getServerSession(authOptions);
  return Boolean(session && isAdmin(session.user));
}

export async function POST(request: Request) {
  if (!(await isAuthorizedCronRequest(request))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  try {
    const now = new Date();
    const tomorrow = new Date(now.getTime() + 24 * 60 * 60 * 1000);
    
    // 1. Find tasks Overdue
    const overdueTasks = await prisma.task.findMany({
      where: {
        status: { not: "Done" },
        dueDate: { lt: now },
      },
      select: { 
        id: true, 
        title: true, 
        priority: true,
        assignees: { select: { id: true, name: true } }
      }
    });

    // 2. Find tasks Approaching Deadline (due within next 24h)
    const approachingTasks = await prisma.task.findMany({
      where: {
        status: { not: "Done" },
        dueDate: {
           gte: now,
           lte: tomorrow
        }
      },
      select: { 
        id: true, 
        title: true, 
        priority: true,
        assignees: { select: { id: true, name: true } }
      }
    });

    const systemUser = await prisma.user.findFirst({ where: { role: "Admin" } });

    // Track task SLA digests per user
    type UserSlaDigest = {
      overdue: { id: string; title: string }[];
      approaching: { id: string; title: string }[];
    };
    const userDigestMap = new Map<string, UserSlaDigest>();

    // Process Overdue Tasks
    for (const task of overdueTasks) {
      const recentActivity = await prisma.activity.findFirst({
        where: {
          taskId: task.id,
          actionText: { contains: "SLA Tracker: Task Overdue" },
          createdAt: { gte: new Date(new Date().setHours(0,0,0,0)) }
        }
      });
      
      if (!recentActivity && systemUser) {
           await prisma.activity.create({
             data: { actionText: `SLA Tracker: Task Overdue. Priority is ${task.priority}.`, taskId: task.id, userId: systemUser.id }
           });
           
           // Append to each assignee's digest list
           for (const assignee of task.assignees) {
             if (!userDigestMap.has(assignee.id)) {
               userDigestMap.set(assignee.id, { overdue: [], approaching: [] });
             }
             userDigestMap.get(assignee.id)!.overdue.push({ id: task.id, title: task.title });
           }
      }
    }

    // Process Approaching Tasks
    for (const task of approachingTasks) {
      const recentActivity = await prisma.activity.findFirst({
        where: {
          taskId: task.id,
          actionText: { contains: "SLA Tracker: Approaching Deadline" },
          createdAt: { gte: new Date(new Date().setHours(0,0,0,0)) }
        }
      });
      
      if (!recentActivity && systemUser) {
           await prisma.activity.create({
             data: { actionText: `SLA Tracker: Approaching Deadline within 24h.`, taskId: task.id, userId: systemUser.id }
           });
           
           // Append to each assignee's digest list
           for (const assignee of task.assignees) {
             if (!userDigestMap.has(assignee.id)) {
               userDigestMap.set(assignee.id, { overdue: [], approaching: [] });
             }
             userDigestMap.get(assignee.id)!.approaching.push({ id: task.id, title: task.title });
           }
      }
    }

    // Send single consolidated digest push + in-app notification per user
    for (const [userId, digest] of userDigestMap.entries()) {
      const overdueCount = digest.overdue.length;
      const approachingCount = digest.approaching.length;

      if (overdueCount === 0 && approachingCount === 0) continue;

      let message = "";
      if (overdueCount > 0 && approachingCount > 0) {
        message = `Bạn có ${overdueCount} nhiệm vụ đã quá hạn và ${approachingCount} nhiệm vụ sắp hết hạn cần xử lý gấp.`;
      } else if (overdueCount > 0) {
        message = `Bạn có ${overdueCount} nhiệm vụ đã quá hạn cần xử lý gấp.`;
      } else {
        message = `Bạn có ${approachingCount} nhiệm vụ sắp hết hạn trong 24 giờ tới.`;
      }

      // If exactly 1 task, pass its ID to enable deep-linking, otherwise let it deep-link to general dashboard
      const targetTaskId = (overdueCount === 1 && approachingCount === 0) ? digest.overdue[0].id 
                         : (approachingCount === 1 && overdueCount === 0) ? digest.approaching[0].id 
                         : undefined;

      await NotificationEngine.send({
        userId,
        taskId: targetTaskId,
        title: "Bản tin Lịch trình Daily ⏰",
        body: message,
        type: "SLA_DIGEST"
      });
    }

    return NextResponse.json({ 
      overdueProcessed: overdueTasks.length, 
      approachingProcessed: approachingTasks.length,
      digestsDispatched: userDigestMap.size,
      status: "SLA checks completed with consolidated digests" 
    });
  } catch (error) {
    console.error("SLA Cron error:", error);
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json({ error: "Method not allowed" }, { status: 405 });
}
