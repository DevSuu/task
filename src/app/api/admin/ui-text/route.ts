import { authOptions } from "@/lib/auth";
import { readI18nOverrides, writeI18nOverrides } from "@/lib/i18n/overrides.server";
import { defaultTexts, isKnownTextKey, Locale } from "@/lib/i18n/textKeys";
import { getServerSession } from "next-auth";
import { NextResponse } from "next/server";

import { isCurrentAdmin } from "@/lib/authz";

async function isAdminSession(session: unknown): Promise<boolean> {
  if (!session || typeof session !== "object" || !("user" in session)) return false;
  const sessionUser = (session as { user?: unknown }).user;
  if (!sessionUser || typeof sessionUser !== "object" || !("id" in sessionUser)) return false;
  const userId = (sessionUser as { id?: unknown }).id;
  if (typeof userId !== "string") return false;
  // DB role so admin demotion takes effect immediately, not on next JWT refresh.
  return isCurrentAdmin(userId);
}

function isLocale(value: unknown): value is Locale {
  return value === "en" || value === "vi";
}

export async function GET() {
  const session = await getServerSession(authOptions);
  if (!(await isAdminSession(session))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const overrides = await readI18nOverrides();
  return NextResponse.json({
    defaults: defaultTexts,
    overrides,
  });
}

export async function PATCH(request: Request) {
  const session = await getServerSession(authOptions);
  if (!(await isAdminSession(session))) {
    return NextResponse.json({ error: "Forbidden" }, { status: 403 });
  }

  const body = await request.json().catch(() => null);
  const locale = body?.locale;
  const key = body?.key;
  const value = body?.value;

  if (!isLocale(locale) || typeof key !== "string" || typeof value !== "string") {
    return NextResponse.json({ error: "Invalid payload" }, { status: 400 });
  }
  if (!isKnownTextKey(locale, key)) {
    return NextResponse.json({ error: "Unknown text key" }, { status: 400 });
  }

  const overrides = await readI18nOverrides();
  const localeOverrides = { ...(overrides[locale] || {}) };
  const trimmed = value.trim();

  if (!trimmed || trimmed === defaultTexts[locale][key]) {
    delete localeOverrides[key];
  } else {
    localeOverrides[key] = value;
  }

  const saved = await writeI18nOverrides({ ...overrides, [locale]: localeOverrides });
  return NextResponse.json({ success: true, overrides: saved });
}
