import { en } from "./dictionaries/en";
import { vi } from "./dictionaries/vi";

export type Locale = "en" | "vi";

function flattenTextKeys(value: unknown, prefix = ""): Record<string, string> {
  if (typeof value === "string") {
    return prefix ? { [prefix]: value } : {};
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};

  return Object.entries(value).reduce<Record<string, string>>((acc, [key, child]) => {
    Object.assign(acc, flattenTextKeys(child, prefix ? `${prefix}.${key}` : key));
    return acc;
  }, {});
}

export const defaultTexts: Record<Locale, Record<string, string>> = {
  en: flattenTextKeys(en),
  vi: flattenTextKeys(vi),
};

export function isKnownTextKey(locale: Locale, key: string) {
  return Object.prototype.hasOwnProperty.call(defaultTexts[locale], key);
}

export function mergeFlatOverrides<T extends Record<string, unknown>>(dictionary: T, overrides: Record<string, string> = {}): T {
  const next: Record<string, unknown> = { ...dictionary };

  for (const [path, text] of Object.entries(overrides)) {
    const parts = path.split(".");
    let cursor: Record<string, unknown> | null = next;

    for (let i = 0; i < parts.length - 1; i++) {
      const part = parts[i];
      const current = cursor[part];
      if (!current || typeof current !== "object" || Array.isArray(current)) {
        cursor = null;
        break;
      }
      cursor[part] = { ...current };
      cursor = cursor[part] as Record<string, unknown>;
    }

    if (!cursor) continue;
    const leaf = parts[parts.length - 1];
    if (typeof cursor[leaf] === "string") cursor[leaf] = text;
  }

  return next as T;
}
