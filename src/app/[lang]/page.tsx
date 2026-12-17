import type { Metadata } from "next";
import WanasApp from "@/components/wanas-app";
import { isLocale } from "@/lib/i18n";
import { seoAlternates, OG_LOCALE, OG_ALTERNATE_LOCALES } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: string }>;
}): Promise<Metadata> {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : "ar";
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
      images: ["/images/articles/wanas-app-or-website-cover.png"],
    },
    twitter: {
      card: "summary_large_image",
      title: titles[locale],
      description: descriptions[locale],
      images: ["/images/articles/wanas-app-or-website-cover.png"],
    },
  };
}

export default function HomePage() {
  return <WanasApp />;
}
