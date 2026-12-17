"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  type PropsWithChildren,
} from "react";
import { usePathname, useRouter } from "next/navigation";
import {
  getDirection,
  LOCALE_COOKIE,
  LOCALE_STORAGE_KEY,
  localizedPath,
  type Locale,
} from "@/lib/locale";
import { translate } from "@/lib/i18n";

type LocaleContextValue = {
  locale: Locale;
  t: (source: string) => string;
  changeLocale: (locale: Locale) => void;
  path: (pathname: string) => string;
};

const LocaleContext = createContext<LocaleContextValue | null>(null);

function persistLocale(locale: Locale) {
  try {
    window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
  } catch (error) {
    console.error("Could not save the language preference", error);
  }

  const secure = window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${LOCALE_COOKIE}=${locale}; Path=/; Max-Age=31536000; SameSite=Lax${secure}`;
}

export function LocaleProvider({
  locale,
  children,
}: PropsWithChildren<{ locale: Locale }>) {
  const pathname = usePathname();
  const router = useRouter();

  useEffect(() => {
    document.documentElement.lang = locale;
    document.documentElement.dir = getDirection(locale);
    persistLocale(locale);
  }, [locale]);

  const changeLocale = useCallback(
    (nextLocale: Locale) => {
      persistLocale(nextLocale);
      document.documentElement.lang = nextLocale;
      document.documentElement.dir = getDirection(nextLocale);
      router.push(localizedPath(nextLocale, pathname));
    },
    [pathname, router],
  );
  const t = useCallback((source: string) => translate(locale, source), [locale]);
  const path = useCallback(
    (pathname: string) => localizedPath(locale, pathname),
    [locale],
  );

  const value = useMemo<LocaleContextValue>(
    () => ({
      locale,
      t,
      changeLocale,
      path,
    }),
    [changeLocale, locale, path, t],
  );

  return (
    <LocaleContext.Provider value={value}>{children}</LocaleContext.Provider>
  );
}

export function useLocale() {
  const context = useContext(LocaleContext);
  if (!context) {
    throw new Error("useLocale must be used within a LocaleProvider.");
  }
  return context;
}
