import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getMentionableOrgUnitIds , isCurrentAdmin } from "@/lib/authz";
import { NotificationEngine } from "@/lib/NotificationEngine";

export async function GET(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
     let visibleOrgIds: string[] = [];

     // DB role so a freshly-demoted admin loses cross-org wiki visibility immediately.
     const { isCurrentAdmin: __isCurrentAdmin } = await import("@/lib/authz");
     const __wikiActorIsAdmin = await __isCurrentAdmin(session.user.id);
     if (__wikiActorIsAdmin) {
         const allOrgs = await prisma.orgUnit.findMany({ select: { id: true } });
         visibleOrgIds = allOrgs.map(o => o.id);
     } else {
         const user = await prisma.user.findUnique({
             where: { id: session.user.id },
             include: { orgUnit: true }
         });

         if (user?.orgUnitId) {
             visibleOrgIds.push(user.orgUnitId);
             
             // Traverse upwards natively
             let currentParentId = user.orgUnit?.parentId;
             while (currentParentId) {
                 visibleOrgIds.push(currentParentId);
                 const parent = await prisma.orgUnit.findUnique({ where: { id: currentParentId }, select: { parentId: true } });
                 currentParentId = parent?.parentId || null;
             }
         }
     }

     const documents = await prisma.wikiDocument.findMany({
         where: { orgUnitId: { in: visibleOrgIds } },
         include: { creator: { select: { id: true, name: true } }, orgUnit: { select: { id: true, name: true, level: true } } },
         orderBy: { updatedAt: 'desc' }
     });

     const orgs = await prisma.orgUnit.findMany({
         where: { id: { in: visibleOrgIds } },
         orderBy: { level: 'asc' }
     });

     return NextResponse.json({ documents, orgs });
  } catch (error) {
     console.error("Wiki GET Error:", error);
     return NextResponse.json({ error: "Failed to fetch Knowledge Base matrices." }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
     const { title, content, orgUnitId } = await request.json();
     if (!title || !content || !orgUnitId) return NextResponse.json({ error: "Missing physical parameters" }, { status: 400 });

     // Org-scope check: caller may only create wiki docs in an org unit they belong to or manage.
     if (!(await isCurrentAdmin(session.user.id))) {
       const allowedOrgIds = await getMentionableOrgUnitIds(session.user.id);
       if (!allowedOrgIds.includes(orgUnitId)) {
         return NextResponse.json({ error: "Forbidden. You cannot publish into this org unit." }, { status: 403 });
       }
     }

     const doc = await prisma.wikiDocument.create({
         data: {
             title,
             content,
             orgUnitId,
             creatorId: session.user.id
         },
         include: { creator: { select: { id: true, name: true } }, orgUnit: { select: { id: true, name: true, level: true } } }
     });

     // Notify all members of the org unit (excluding the creator) in the background
     try {
       const members = await prisma.user.findMany({
         where: { orgUnitId, id: { not: session.user.id } },
         select: { id: true }
       });

       for (const member of members) {
         NotificationEngine.send({
           userId: member.id,
           title: "Tài liệu Wiki mới 📚",
           body: `[Wiki] ${doc.creator?.name || "Một thành viên"} đã công bố tài liệu mới: "${title}" thuộc tổ chức của bạn.`,
           type: "WIKI_PUBLISHED"
         }).catch((err) => console.error("Wiki notification error:", err));
       }
     } catch (notifErr) {
       console.error("Non-fatal: Failed to send Wiki document alerts.", notifErr);
     }

     return NextResponse.json({ success: true, doc });
  } catch (err: any) {
     return NextResponse.json({ error: "Failed to construct Document." }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
     const url = new URL(request.url);
     const docId = url.searchParams.get("id");
     if (!docId) return NextResponse.json({ error: "ID missing" }, { status: 400 });

     const existing = await prisma.wikiDocument.findUnique({ where: { id: docId } });
     if (!existing) return NextResponse.json({ error: "Document not found" }, { status: 404 });

     // Only Creator or Admin can destroy
     if (existing.creatorId !== session.user.id && !(await isCurrentAdmin(session.user.id))) {
         return NextResponse.json({ error: "Forbidden. Matrix breach." }, { status: 403 });
     }

     await prisma.wikiDocument.delete({ where: { id: docId } });

     return NextResponse.json({ success: true });
  } catch (err: any) {
     return NextResponse.json({ error: "Destruction failed." }, { status: 500 });
  }
}
