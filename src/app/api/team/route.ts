import { NextResponse } from "next/server";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { getVisibleOrgUnitIdsForOrgPanels, getVisibleUserIdsForOrgPanels, isAdmin , isCurrentAdmin } from "@/lib/authz";
import nodemailer from "nodemailer";
import bcrypt from "bcryptjs";
import crypto from "crypto";
import { SYSTEM_EMAIL_FROM } from "@/lib/emailIdentity";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const visibleUserIds = await getVisibleUserIdsForOrgPanels(session.user);
    const visibleOrgUnitIds = await getVisibleOrgUnitIdsForOrgPanels(session.user);
    const userFilter = isAdmin(session.user) ? {} : { id: { in: visibleUserIds } };

    const { isCurrentAdmin: __isCurrentAdmin1 } = await import("@/lib/authz");
    const __teamActorIsAdmin = await __isCurrentAdmin1(session.user.id);
    const members = await prisma.user.findMany({
      where: userFilter,
      select: {
        id: true,
        name: true,
        email: true,
        role: true,
        velocityPoints: true,
        orgUnit: { select: { id: true, name: true, level: true, parent: { select: { id: true, name: true } } } },
        leaderships: {
          select: {
            id: true,
            title: true,
            scope: true,
            isPrimary: true,
            canApprove: true,
            orgUnit: { select: { id: true, name: true, level: true } }
          },
          orderBy: { createdAt: "asc" }
        }
      },
      orderBy: { orgUnitId: 'asc' }
    });

    const activeTasks = await prisma.task.findMany({
       where: { status: { not: "Done" }, deletedAt: null, isArchived: false },
       select: { 
         id: true, title: true, status: true, dueDate: true, estimatedHours: true, createdAt: true,
         isPrivate: true, creatorId: true,
         _count: { select: { assignees: true } },
         assignees: { select: { id: true } },
         assigneeGroups: { select: { id: true, name: true } }
       }
    });

    const activeEvents = await prisma.event.findMany({
       where: { endTime: { gt: new Date() }, approvalStatus: { not: "CANCELLED" } },
       select: {
          id: true, title: true, startTime: true, endTime: true, isPrivate: true,
          attendees: { select: { id: true } },
          attendeeGroups: { select: { id: true, name: true } }
       }
    });

    const isCallerLeader = session.user.role === "Leader";

    const membersWithTasks = members.map(m => {
       const userTasks = activeTasks.filter(t => {
          const directMatch = t.assignees.some(a => a.id === m.id);
          const groupMatch = t.assigneeGroups.some(g => g.id === m.orgUnit?.id || g.id === m.orgUnit?.parent?.id);
          return directMatch || groupMatch;
       }).map(t => {
          const isOwnedByCaller = t.creatorId === session.user.id || t.assignees.some(a => a.id === session.user.id);
          if (t.isPrivate && !__teamActorIsAdmin && !isOwnedByCaller) {
             return { ...t, title: "🔒 Private Task" };
          }
          return t;
       });
       
       const userEvents = activeEvents.filter(e => {
          const directMatch = e.attendees.some(a => a.id === m.id);
          const groupMatch = e.attendeeGroups.some(g => g.id === m.orgUnit?.id || g.id === m.orgUnit?.parent?.id);
          return directMatch || groupMatch;
       }).map(e => {
          // Fast Redact Privacy Logic for non-admins to protect matrix extraction
          if (e.isPrivate && !__teamActorIsAdmin) {
             const isDirectManager = isCallerLeader && visibleOrgUnitIds.includes(m.orgUnit?.id || "");
             const isAttendee = e.attendees.some(a => a.id === session.user.id);
             if (!isDirectManager && m.id !== session.user.id && !isAttendee) {
                 return { ...e, title: "🔒 Reserved (Private Block)" };
             }
          }
          return e;
       });

       return { ...m, tasksAssigned: userTasks, eventsAssigned: userEvents };
    });

    const orgs = await prisma.orgUnit.findMany({
      where: isAdmin(session.user) ? {} : { id: { in: visibleOrgUnitIds } },
      select: {
        id: true,
        name: true,
        level: true,
        parentId: true,
        parent: { select: { name: true } },
        leaders: {
          select: {
            id: true,
            title: true,
            scope: true,
            isPrimary: true,
            canApprove: true,
            user: { select: { id: true, name: true, email: true, role: true } }
          },
          orderBy: { createdAt: "asc" }
        }
      }
    });

    return NextResponse.json({ members: membersWithTasks, orgs });
  } catch (error) {
    console.error("Team GET Error:", error);
    return NextResponse.json({ error: "Internal Server Error" }, { status: 500 });
  }
}

export async function POST(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { name, email, orgUnitId, role } = await request.json();
    
    // Strict Authorization Protocol: Only Admins
    if (!(await isCurrentAdmin(session.user.id))) {
        return NextResponse.json({ error: "Forbidden. Only Administrators may initialize workforce." }, { status: 403 });
    }

    const requestedRole = role === "Admin"
      ? "Admin"
      : role === "Leader"
        ? "Leader"
        : role === "Student"
          ? "Student"
          : "Employee";

    if (!["Admin", "Student"].includes(requestedRole) && !orgUnitId) {
      return NextResponse.json({ error: "Organization unit is required for Employee/Leader users" }, { status: 400 });
    }

    if (orgUnitId) {
      const orgUnit = await prisma.orgUnit.findUnique({ where: { id: orgUnitId }, select: { id: true, level: true } });
      if (!orgUnit) return NextResponse.json({ error: "Organization unit not found" }, { status: 400 });
      if (requestedRole === "Employee" && orgUnit.level !== 2 && orgUnit.level !== 3) {
        return NextResponse.json({ error: "Employee users must be assigned to a Level 2 or Level 3 unit" }, { status: 400 });
      }
      if (requestedRole === "Student") {
        return NextResponse.json({ error: "Student users should not be assigned to an organization unit" }, { status: 400 });
      }
    }

    // Generate a random temporary password instead of a shared default. The plaintext is
    // emailed to the new user once and never persisted; the DB only stores the bcrypt hash.
    const tempPassword = crypto.randomBytes(9).toString("base64url");
    const hashedTempPassword = await bcrypt.hash(tempPassword, 10);

    const newUser = await prisma.user.create({
      data: {
        name,
        email,
        password: hashedTempPassword,
        role: requestedRole,
        orgUnitId: orgUnitId || null
      },
      select: { id: true, name: true, email: true, role: true, velocityPoints: true, orgUnit: { select: { id: true, name: true, level: true } } }
    });

    // Fire Initializer Email
    try {
      const transporter = nodemailer.createTransport({
        host: process.env.SMTP_HOST || "smtp.example.com",
        port: Number(process.env.SMTP_PORT) || 587,
        auth: {
          user: process.env.SMTP_USER || "user",
          pass: process.env.SMTP_PASS || "pass",
        },
      });

      const loginLink = `${process.env.NEXTAUTH_URL || 'http://localhost:3004'}/login`;

      await transporter.sendMail({
        from: SYSTEM_EMAIL_FROM,
        to: email,
        subject: "Welcome: TaskFlow Enterprise Access Granted",
        html: `<h2>Deployment Notification</h2>
               <p>Hello ${name},</p>
               <p>An administrator has successfully provisioned a workspace portal account for you.</p>
               <br/>
               <p><strong>Assigned Organizational Unit:</strong> ${newUser.orgUnit?.name || "System"}</p>
               <p><strong>Designated Level Security:</strong> ${newUser.role}</p>
               <br/>
               <p>Your temporary initialization credentials are as follows:</p>
               <p>Email: <b>${email}</b></p>
               <p>Password: <b>${tempPassword}</b></p>
               <br/>
               <a href="${loginLink}" style="padding:10px 20px;background:#f97316;color:white;text-decoration:none;border-radius:5px;display:inline-block;margin-top:10px;">Access Secure Gateway Now</a>
               <br/><br/>
               <p><i>We strongly enforce utilizing the password recovery modules to select a custom credential matrix immediately following your first successful login phase.</i></p>`,
      });
      console.log(`Onboarding email successfully queued for ${email}`);
    } catch (emailError) {
      console.log("Non-fatal: Email service not active. Account created silently.");
    }

    return NextResponse.json(newUser, { status: 201 });
  } catch (error: any) {
    console.error("Team POST Error:", error);
    if (error.code === 'P2002') return NextResponse.json({ error: "Email already exists" }, { status: 400 });
    return NextResponse.json({ error: "Failed to create team member" }, { status: 500 });
  }
}

export async function DELETE(request: Request) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const url = new URL(request.url);
    const targetUserId = url.searchParams.get("id");
    
    if (!targetUserId) return NextResponse.json({ error: "Missing ID" }, { status: 400 });

    if (!(await isCurrentAdmin(session.user.id))) {
        return NextResponse.json({ error: "Forbidden. Administrators only." }, { status: 403 });
    }

    // Self-delete guard: an admin must not be able to remove their own account through this endpoint.
    if (targetUserId === session.user.id) {
        return NextResponse.json({ error: "Admins cannot delete their own account." }, { status: 400 });
    }

    const targetUser = await prisma.user.findUnique({ where: { id: targetUserId }});
    if (!targetUser) return NextResponse.json({ error: "Not found" }, { status: 404 });

    await prisma.user.delete({ where: { id: targetUserId }});

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Team DELETE Error:", error);
    return NextResponse.json({ error: "Failed" }, { status: 500 });
  }
}
