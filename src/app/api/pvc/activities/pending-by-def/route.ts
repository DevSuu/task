import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getPvcUserContext, isPvcAdmin } from "@/lib/pvc/server";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const context = await getPvcUserContext(session.user);
  const where = isPvcAdmin(session.user)
    ? { status: "pending" }
    : {
        status: "pending",
        ...(context.approvalWhere || { id: "__none__" }),
      };

  const grouped = await prisma.pvcActivity.groupBy({
    by: ["activityDefId"],
    where,
    _count: { _all: true },
    orderBy: { activityDefId: "asc" },
  });

  return NextResponse.json({
    items: grouped.map((item) => ({
      activityDefId: item.activityDefId,
      count: item._count._all,
    })),
  });
}
