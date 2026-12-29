import type { Metadata } from "next";
import type { Locale } from "@/lib/locale";
import { SUPPORTED_LOCALES } from "@/lib/locale";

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
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  if (configured) return configured.replace(/\/+$/, "");

  const productionDomain = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (productionDomain) {
    return `https://${productionDomain.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  }

  const vercelDomain = process.env.VERCEL_URL?.trim();
  if (vercelDomain) {
    return `https://${vercelDomain.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`;
  }

  return "http://localhost:3000";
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
