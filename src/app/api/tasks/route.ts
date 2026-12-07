import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getRecursiveManagedGroupIds } from "@/lib/permissions";

import { TaskService } from "@/services/taskService";

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const url = new URL(request.url);
  const showArchived = url.searchParams.get("archived") === "true";
  const contextParam = url.searchParams.get("context");
  const context =
    contextParam === "board" || contextParam === "calendar" ? contextParam : "general";

  try {
    // Read role from DB so a freshly-promoted Leader gets the Leader-scoped board view immediately,
    // instead of having to log out and back in for the JWT to refresh.
    const dbUser = await prisma.user.findUnique({
      where: { id: session.user.id },
      select: { role: true },
    });
    const userRole = dbUser?.role || session.user.role || "Employee";
    const page = parseInt(url.searchParams.get("page") || "1");
    const limit = (context === "board" || context === "calendar")
      ? 200
      : parseInt(url.searchParams.get("limit") || "50");


    const tasks = await TaskService.getTasksForUser(
      session.user.id,
      userRole,
      showArchived,
      page,
      limit,
      context
    );

    return NextResponse.json(tasks);
  } catch (error) {
    console.error("GET tasks error:", error);
    return NextResponse.json({ error: "Failed to fetch tasks" }, { status: 500 });
  }
}

import { z } from "zod";
import emitter from "@/lib/eventEmitter";

const createTaskSchema = z.object({
  title: z.string().min(1, "Title is required").max(100),
  description: z.string().optional(),
  status: z.string().optional(),
  taskType: z.string().optional(),
  priority: z.string().optional(),
  dueDate: z.string().optional().nullable(),
  estimatedHours: z.number().optional().nullable(),
  isPrivate: z.boolean().optional(),
  assigneeIds: z.array(z.string()).optional(),
  assigneeGroupIds: z.array(z.string()).optional(),
  boardIds: z.array(z.string()).optional(),
});

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  
  if (!session) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  try {
    const rawBody = await request.json();
    const parsed = createTaskSchema.safeParse(rawBody);
    if (!parsed.success) {
      return NextResponse.json({ error: "Invalid data", details: parsed.error.format() }, { status: 400 });
    }
    const task = await TaskService.createTask(parsed.data, session.user.id);

    // Centralized Logging & Notification (One single high-quality notification)
    const { logActivityAndNotify } = await import("@/lib/activityLogger");
    await logActivityAndNotify(task.id, session.user.id, `đã tạo và phân công nhiệm vụ: "${task.title}"`);

    emitter.emit('global_update');

    return NextResponse.json(task);
  } catch (error) {
    console.error("POST task error:", error);
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}
