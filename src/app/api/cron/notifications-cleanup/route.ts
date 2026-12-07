import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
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
    const fourteenDaysAgo = new Date(now.getTime() - 14 * 24 * 60 * 60 * 1000);
    const thirtyDaysAgo = new Date(now.getTime() - 30 * 24 * 60 * 60 * 1000);

    // 1. Delete read notifications older than 14 days
    const readDeleteResult = await prisma.notification.deleteMany({
      where: {
        isRead: true,
        createdAt: { lt: fourteenDaysAgo }
      }
    });

    // 2. Delete unread notifications older than 30 days
    const unreadDeleteResult = await prisma.notification.deleteMany({
      where: {
        isRead: false,
        createdAt: { lt: thirtyDaysAgo }
      }
    });

    return NextResponse.json({
      success: true,
      deletedReadCount: readDeleteResult.count,
      deletedUnreadCount: unreadDeleteResult.count,
      message: "Notification cleanup completed successfully."
    });
  } catch (error) {
    console.error("Notification cleanup cron error:", error);
    return NextResponse.json({ error: String(error) }, { status: 500 });
  }
}

export async function GET() {
  return NextResponse.json({ error: "Method not allowed" }, { status: 405 });
}
