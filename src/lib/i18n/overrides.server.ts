import { access, readFile } from "fs/promises";
import path from "path";
import { prisma } from "@/lib/prisma";

export type I18nOverrides = {
  en?: Record<string, string>;
  vi?: Record<string, string>;
};

const DATA_DIR = path.join(process.cwd(), "data");
const OVERRIDES_PATH = path.join(DATA_DIR, "i18n-overrides.json");

function normalizeOverrides(value: unknown): I18nOverrides {
  const result: I18nOverrides = { en: {}, vi: {} };
  if (!value || typeof value !== "object") return result;
  const valueRecord = value as Record<string, unknown>;

  for (const locale of ["en", "vi"] as const) {
    const source = valueRecord[locale];
    if (!source || typeof source !== "object") continue;
    for (const [key, text] of Object.entries(source)) {
      if (typeof key === "string" && typeof text === "string") {
        result[locale]![key] = text;
      }
    }
  }

  return result;
}

function hasEntries(overrides: I18nOverrides) {
  return Boolean(Object.keys(overrides.en || {}).length || Object.keys(overrides.vi || {}).length);
}

function rowsToOverrides(rows: Array<{ locale: string; key: string; value: string }>): I18nOverrides {
  const result: I18nOverrides = { en: {}, vi: {} };

  for (const row of rows) {
    if (row.locale === "en" || row.locale === "vi") {
      result[row.locale]![row.key] = row.value;
    }
  }

  return result;
}

async function readLegacyFileOverrides(): Promise<I18nOverrides> {
  try {
    const raw = await readFile(OVERRIDES_PATH, "utf8");
    return normalizeOverrides(JSON.parse(raw));
  } catch (error: unknown) {
    if (error && typeof error === "object" && "code" in error && error.code === "ENOENT") {
      return { en: {}, vi: {} };
    }
    throw error;
  }
}

async function persistOverrides(overrides: I18nOverrides) {
  const normalized = normalizeOverrides(overrides);

  await prisma.$transaction(async (tx) => {
    for (const locale of ["en", "vi"] as const) {
      const entries = Object.entries(normalized[locale] || {});
      const keys = entries.map(([key]) => key);

      if (keys.length > 0) {
        await tx.uiTextOverride.deleteMany({
          where: {
            locale,
            key: { notIn: keys },
          },
        });
      } else {
        await tx.uiTextOverride.deleteMany({ where: { locale } });
      }

      for (const [key, value] of entries) {
        await tx.uiTextOverride.upsert({
          where: { locale_key: { locale, key } },
          update: { value },
          create: { locale, key, value },
        });
      }
    }
  });

  return normalized;
}

export async function readI18nOverrides(): Promise<I18nOverrides> {
  const rows = await prisma.uiTextOverride.findMany({
    select: { locale: true, key: true, value: true },
  });
  const dbOverrides = rowsToOverrides(rows);
  if (hasEntries(dbOverrides)) return dbOverrides;

  const legacyOverrides = await readLegacyFileOverrides();
  if (!hasEntries(legacyOverrides)) return dbOverrides;

  try {
    await access(OVERRIDES_PATH);
    await persistOverrides(legacyOverrides);
  } catch {
    // If the legacy file disappears between read and import, return the already-read data.
  }

  return legacyOverrides;
}

export async function writeI18nOverrides(overrides: I18nOverrides) {
  return persistOverrides(overrides);
}
