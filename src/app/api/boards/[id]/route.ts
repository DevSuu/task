import { NextResponse } from "next/server";
import { isCurrentAdmin } from "@/lib/authz";
import { prisma } from "@/lib/prisma";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";

export async function PATCH(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { id } = await params;
    const { name } = await request.json();

    if (!name || typeof name !== "string") {
      return NextResponse.json({ error: "Invalid board name" }, { status: 400 });
    }

    // Ensure the board belongs to the user (or is admin)
    const board = await prisma.board.findUnique({ where: { id } });
    if (!board) return NextResponse.json({ error: "Board not found" }, { status: 404 });
    
    if (board.userId !== session.user.id && !(await isCurrentAdmin(session.user.id))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    const updatedBoard = await prisma.board.update({
      where: { id },
      data: { name },
    });

    return NextResponse.json(updatedBoard);
  } catch (error) {
    console.error("Failed to update board:", error);
    return NextResponse.json({ error: "Failed to update board" }, { status: 500 });
  }
}

export async function DELETE(
  request: Request,
  { params }: { params: Promise<{ id: string }> }
) {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const { id } = await params;

    // Ensure the board belongs to the user
    const board = await prisma.board.findUnique({ where: { id } });
    if (!board) return NextResponse.json({ error: "Board not found" }, { status: 404 });
    
    if (board.userId !== session.user.id && !(await isCurrentAdmin(session.user.id))) {
      return NextResponse.json({ error: "Forbidden" }, { status: 403 });
    }

    // In Prisma, because tasks and boards have an implicit many-to-many relationship,
    // deleting the board will ONLY delete the records in the join table (_BoardTasks).
    // The actual Tasks will NOT be deleted. They will just lose their association with this board.
    await prisma.board.delete({
      where: { id },
    });

    return NextResponse.json({ success: true });
  } catch (error) {
    console.error("Failed to delete board:", error);
    return NextResponse.json({ error: "Failed to delete board" }, { status: 500 });
  }
}
