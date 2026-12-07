// Shared UI language state (FR-LANG-01/02). Used by every screen, including the AR screen.
import { getLocales } from "expo-localization";
import { createContext, useContext, useMemo, useState, type ReactNode } from "react";
import { detectLang, type UiLang } from "../core/i18n/index.ts";

type LangState = { lang: UiLang; setLang: (lang: UiLang) => void };

const LangContext = createContext<LangState | null>(null);

export function LangProvider({ children }: { children: ReactNode }) {
  const [lang, setLang] = useState<UiLang>(() => detectLang(getLocales().map((l) => l.languageTag)));
  const value = useMemo(() => ({ lang, setLang }), [lang]);
  return <LangContext.Provider value={value}>{children}</LangContext.Provider>;
}

export function useLang(): LangState {
  const ctx = useContext(LangContext);
  if (!ctx) throw new Error("useLang must be used inside <LangProvider> (src/app/_layout.tsx)");
  return ctx;
}
