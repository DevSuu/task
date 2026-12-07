import { NextResponse } from "next/server";
import { getServerSession } from "next-auth";
import { authOptions } from "@/lib/auth";
import { ensurePvcOrgUnitsFromMainOrg } from "@/lib/pvc/server";

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!session) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  try {
    const units = await ensurePvcOrgUnitsFromMainOrg();
    const orgUnits = units.map((unit) => ({
      code: unit.id,
      name: unit.name,
      parentCode: unit.parentId,
      sortOrder: unit.level,
    }));

    return NextResponse.json({ orgUnits });
  } catch (error) {
    console.error("PVC Org Units GET Error:", error);
    return NextResponse.json({ error: "Failed to fetch org units" }, { status: 500 });
  }
}
