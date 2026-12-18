import type { Metadata } from "next";
import { headers } from "next/headers";
import WanasApp from "@/components/wanas-app";
import { getArticleCoverImage } from "@/lib/article-content";
import { isLocale } from "@/lib/i18n";
import {
  matchCountryFromAcceptLanguage,
  matchCountryFromCode,
} from "@/lib/match-preferences";
import { seoAlternates, OG_LOCALE, OG_ALTERNATE_LOCALES } from "@/lib/seo";

export const instant = false;

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: string }>;
}): Promise<Metadata> {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : "ar";
  const coverImage = getArticleCoverImage(locale);
  const titles: Record<typeof locale, string> = {
    ar: "وَنَس | دردشة عشوائية آمنة",
    en: "WANAS | Safe random conversations",
    fr: "WANAS | Conversations aléatoires en toute sécurité",
  };
  const descriptions: Record<typeof locale, string> = {
    ar: "ابدأ محادثة عفوية وآمنة من متصفحك، من دون حساب شخصي أو تنزيل تطبيق.",
    en: "Start a casual, safe text conversation from your browser, with no personal account or app download.",
    fr: "Commence une conversation spontanée et sûre depuis ton navigateur, sans compte personnel ni application.",
  };
  return {
    title: titles[locale],
    description: descriptions[locale],
    alternates: seoAlternates(locale, "/"),
    openGraph: {
      type: "website",
      locale: OG_LOCALE[locale],
      alternateLocale: OG_ALTERNATE_LOCALES[locale],
      title: titles[locale],
      description: descriptions[locale],
      images: [coverImage],
    },
    twitter: {
      card: "summary_large_image",
      title: titles[locale],
      description: descriptions[locale],
      images: [coverImage],
    },
  };
}

export default async function HomePage({
  searchParams,
}: {
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
}) {
  const [query, requestHeaders] = await Promise.all([
    searchParams,
    headers(),
  ]);
  const initialCountry =
    matchCountryFromCode(requestHeaders.get("x-wanas-country")) ??
    matchCountryFromAcceptLanguage(requestHeaders.get("accept-language"));
  const initialStart =
    query.start === "1"
      ? {
          language:
            typeof query.language === "string" ? query.language : undefined,
          country:
            typeof query.country === "string" ? query.country : undefined,
        }
      : null;

  return (
    <WanasApp
      initialStart={initialStart}
      initialCountry={initialCountry}
    />
  );
}
