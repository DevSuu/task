import { mkdir, readFile, writeFile } from "node:fs/promises";
import path from "node:path";
import { readPostgresAppData } from "./db/app-data";
import { isPostgresConfigured } from "./db/postgres";
import { appData } from "./seed";
import type { AppData, AppSettings } from "./types";

const dataDirectory = path.join(process.cwd(), ".data");
const dataFile = path.join(dataDirectory, "app-data.json");
const settingsFile = path.join(dataDirectory, "settings.json");

export async function readAppData(): Promise<AppData> {
  if (isPostgresConfigured()) {
    return readPostgresAppData();
  }

  assertFixtureStoreAllowed();

  try {
    const file = await readFile(dataFile, "utf8");
    return normalizeAppData(JSON.parse(file) as Partial<AppData>);
  } catch {
    return appData;
  }
}

export async function writeAppData(data: AppData) {
  assertFixtureStoreAllowed();
  await mkdir(dataDirectory, { recursive: true });
  await writeFile(dataFile, JSON.stringify(data, null, 2));
}

export async function readAppSettings(): Promise<AppSettings> {
  if (isPostgresConfigured()) {
    const { dbQuery } = await import("./db/postgres");
    const result = await dbQuery<{ value: string }>("select value from app_settings where key = 'qr_base_url' limit 1");
    
    let dynamicBaseUrl: string | undefined;
    try {
      const { headers } = await import("next/headers");
      const headersList = await headers();
      const host = headersList.get("x-forwarded-host") || headersList.get("host");
      const proto = headersList.get("x-forwarded-proto") || "http";
      if (host) {
        if (host.endsWith(".i4t.pro.vn") || host === "i4t.pro.vn") {
          dynamicBaseUrl = "https://qr.i4t.pro.vn";
        } else {
          dynamicBaseUrl = `${proto}://${host}`;
        }
      }
    } catch {
      // Ignore when called outside of request context (e.g. cron, build time)
    }

    return {
      qrBaseUrl: result.rows[0]?.value ?? dynamicBaseUrl ?? process.env.APP_BASE_URL ?? process.env.NEXT_PUBLIC_APP_URL ?? process.env.NEXTAUTH_URL ?? "http://localhost:3000"
    };
  }

  assertFixtureStoreAllowed();

  try {
    const file = await readFile(settingsFile, "utf8");
    return JSON.parse(file) as AppSettings;
  } catch {
    return {
      qrBaseUrl: process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000",
    };
  }
}

export async function writeAppSettings(settings: AppSettings) {
  if (isPostgresConfigured()) {
    const { dbQuery } = await import("./db/postgres");
    await dbQuery(
      "insert into app_settings (key, value, updated_at) values ('qr_base_url', $1, now()) on conflict (key) do update set value = excluded.value, updated_at = now()",
      [settings.qrBaseUrl],
    );
    return;
  }

  assertFixtureStoreAllowed();
  await mkdir(dataDirectory, { recursive: true });
  await writeFile(settingsFile, JSON.stringify(settings, null, 2));
}

function assertFixtureStoreAllowed() {
  if (process.env.NODE_ENV === "production") {
    throw new Error("Fixture .data store is disabled in production. Configure DATABASE_URL.");
  }
}

function normalizeAppData(data: Partial<AppData>): AppData {
  const orgUnits = data.orgUnits && data.orgUnits.length > 0 ? data.orgUnits : appData.orgUnits;
  const profiles = mergeById(appData.profiles, data.profiles ?? []);
  const machines = (data.machines ?? appData.machines).map((machine, index) => ({
    ...machine,
    qrToken: machine.qrToken ?? crypto.randomUUID(),
    ownerLevel3UnitId:
      machine.ownerLevel3UnitId ??
      appData.machines.find((seedMachine) => seedMachine.id === machine.id)?.ownerLevel3UnitId ??
      appData.orgUnits.filter((unit) => unit.level === 3)[index % 6]?.id ??
      "ou-l3-1",
  }));

  return {
    orgUnits,
    profiles,
    machines,
    documents: data.documents ?? appData.documents,
    bookings: data.bookings ?? appData.bookings,
    buffers: data.buffers ?? [],
    trainingRecords: data.trainingRecords ?? appData.trainingRecords,
    notes: data.notes ?? appData.notes,
    consumables: data.consumables ?? appData.consumables,
    waitlist: data.waitlist ?? appData.waitlist,
    notifications: data.notifications ?? [],
    notificationPreferences: data.notificationPreferences ?? appData.notificationPreferences,
  };
}

function mergeById<T extends { id: string }>(seedItems: T[], storedItems: T[]) {
  const storedIds = new Set(storedItems.map((item) => item.id));
  return [...storedItems, ...seedItems.filter((item) => !storedIds.has(item.id))];
}
