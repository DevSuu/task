"use client";

import React, { createContext, useCallback, useContext, useState, useEffect } from "react";
import { en, Dictionary } from "./dictionaries/en";
import { vi } from "./dictionaries/vi";
import { mergeFlatOverrides } from "./textKeys";

type Language = "en" | "vi";

interface LanguageContextType {
  language: Language;
  setLanguage: (lang: Language) => void;
  t: Dictionary;
  refreshTexts: () => Promise<void>;
  editModeEnabled: boolean;
  setEditModeEnabled: (enabled: boolean) => void;
  impersonatedRole: string | null;
  setImpersonatedRole: (role: string | null) => void;
}

const LanguageContext = createContext<LanguageContextType | undefined>(undefined);

function injectI18nPrefixes(obj: any, path: string = ""): any {
  if (typeof obj === "string") {
    return `__i18n__[${path}]__${obj}`;
  }
  if (typeof obj === "object" && obj !== null) {
    const result: any = {};
    for (const [key, value] of Object.entries(obj)) {
      result[key] = injectI18nPrefixes(value, path ? `${path}.${key}` : key);
    }
    return result;
  }
  return obj;
}

export function LanguageProvider({ children }: { children: React.ReactNode }) {
  const [language, setLanguageState] = useState<Language>("vi");
  const [mounted, setMounted] = useState(false);
  const [overrides, setOverrides] = useState<{ en?: Record<string, string>; vi?: Record<string, string> }>({});
  const [editModeEnabled, setEditModeEnabledState] = useState(false);
  const [impersonatedRole, setImpersonatedRoleState] = useState<string | null>(null);

  const refreshTexts = useCallback(async () => {
    const res = await fetch(`/api/i18n/overrides?t=${Date.now()}`, { cache: "no-store" });
    if (res.ok) setOverrides(await res.json());
  }, []);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      setMounted(true);
      const savedLang = localStorage.getItem("app_language") as Language;
      if (savedLang === "en" || savedLang === "vi") {
        setLanguageState(savedLang);
      } else {
        setLanguageState("vi");
      }
      const savedEditMode = localStorage.getItem("utt_smart_i18n_edit_mode");
      if (savedEditMode === "true") {
        setEditModeEnabledState(true);
      }
      const savedImpersonated = localStorage.getItem("utt_smart_impersonated_role");
      if (savedImpersonated) {
        setImpersonatedRoleState(savedImpersonated === "null" ? null : savedImpersonated);
      }
      refreshTexts().catch(() => {});
    }, 0);
    return () => window.clearTimeout(timer);
  }, [refreshTexts]);

  const setLanguage = (lang: Language) => {
    setLanguageState(lang);
    localStorage.setItem("app_language", lang);
  };

  const setEditModeEnabled = (enabled: boolean) => {
    setEditModeEnabledState(enabled);
    localStorage.setItem("utt_smart_i18n_edit_mode", enabled ? "true" : "false");
    if (typeof window !== "undefined") {
      window.location.reload();
    }
  };

  const setImpersonatedRole = (role: string | null) => {
    setImpersonatedRoleState(role);
    localStorage.setItem("utt_smart_impersonated_role", role || "null");
    if (typeof window !== "undefined") {
      window.location.reload();
    }
  };

  // Prevent hydration mismatch by using Vietnamese default initially
  const baseDictionary = mounted && language === "en" ? en : vi;
  const activeLanguage = mounted ? language : "vi";
  const dictionary = mergeFlatOverrides(baseDictionary, overrides[activeLanguage]);
  const finalDictionary = mounted && editModeEnabled ? injectI18nPrefixes(dictionary) : dictionary;

  return (
    <LanguageContext.Provider 
      value={{ 
        language, 
        setLanguage, 
        t: finalDictionary, 
        refreshTexts, 
        editModeEnabled, 
        setEditModeEnabled,
        impersonatedRole,
        setImpersonatedRole
      }}
    >
      {children}
    </LanguageContext.Provider>
  );
}

export function useLanguage() {
  const context = useContext(LanguageContext);
  if (context === undefined) {
    throw new Error("useLanguage must be used within a LanguageProvider");
  }
  return context;
}
