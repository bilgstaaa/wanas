import type { Metadata } from "next";
import type { Locale } from "@/lib/locale";
import { SUPPORTED_LOCALES } from "@/lib/locale";

const SITE_URL = "https://wanas-sand.vercel.app";

export const SEO_PATHS = [
  "/",
  "/about",
  "/articles/mobile-chat-without-app",
  "/privacy",
  "/terms",
  "/contact",
  "/community-guidelines",
  "/safety",
] as const;

export function getSiteUrl(): string {
  return SITE_URL;
}

export function localizedUrl(locale: Locale, pathname = ""): string {
  const normalized =
    pathname === "/" || pathname === ""
      ? `/${locale}`
      : `/${locale}${pathname.startsWith("/") ? pathname : `/${pathname}`}`;
  return `${getSiteUrl()}${normalized}`;
}

export function seoAlternates(locale: Locale, pathname = ""): Metadata["alternates"] {
  const languages = Object.fromEntries(
    SUPPORTED_LOCALES.map((item) => [item, localizedUrl(item, pathname)]),
  );

  return {
    canonical: localizedUrl(locale, pathname),
    languages: {
      ...languages,
      "x-default": localizedUrl("ar", pathname),
    },
  };
}

export const OG_LOCALE: Record<Locale, string> = {
  ar: "ar_AR",
  en: "en_US",
  fr: "fr_FR",
};

export const OG_ALTERNATE_LOCALES: Record<Locale, string[]> = {
  ar: ["en_US", "fr_FR"],
  en: ["ar_AR", "fr_FR"],
  fr: ["ar_AR", "en_US"],
};
