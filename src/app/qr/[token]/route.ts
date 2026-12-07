import { NextResponse } from "next/server";
import { getDashboardData, getMachineByQrToken } from "@/lib/repository";
import { getPublicBaseUrl } from "@/lib/api/response";

export async function GET(_request: Request, { params }: { params: Promise<{ token: string }> }) {
  const { token } = await params;
  const machine = await getMachineByQrToken(token);
  const baseUrl = getPublicBaseUrl(_request);

  if (!machine) {
    return NextResponse.redirect(new URL("/machines", baseUrl));
  }

  if (machine.qrRetiredAt) {
    if (machine.qrRedirectMachineId) {
      const replacement = (await getDashboardData()).machines.find((candidate) => candidate.id === machine.qrRedirectMachineId);

      if (replacement) {
        return NextResponse.redirect(new URL(`/machines/${replacement.slug}`, baseUrl));
      }
    }

    return NextResponse.redirect(new URL(`/qr/retired?machine=${encodeURIComponent(machine.name)}`, baseUrl));
  }

  return NextResponse.redirect(new URL(`/scan/${machine.qrToken}`, baseUrl));
}
