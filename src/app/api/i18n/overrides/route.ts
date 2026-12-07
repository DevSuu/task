import { readI18nOverrides } from "@/lib/i18n/overrides.server";
import { NextResponse } from "next/server";

export async function GET() {
  const overrides = await readI18nOverrides();
  return NextResponse.json(overrides, {
    headers: { "Cache-Control": "no-store" },
  });
}
