import type { Metadata } from "next";
import SupportPage from "@/components/support-page";
import { isLocale, translate } from "@/lib/i18n";
import { OG_ALTERNATE_LOCALES, OG_LOCALE, seoAlternates } from "@/lib/seo";

const pageTitle = "الدعم والتواصل | وَنَس";
const pageDescription =
  "قنوات التواصل مع فريق وَنَس للدعم الفني والاستفسارات والإعلانات.";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: string }>;
}): Promise<Metadata> {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : "ar";
  const title = translate(locale, pageTitle);
  const description = translate(locale, pageDescription);

  return {
    title,
    description,
    alternates: seoAlternates(locale, "/support"),
    openGraph: {
      type: "website",
      locale: OG_LOCALE[locale],
      alternateLocale: OG_ALTERNATE_LOCALES[locale],
      title,
      description,
    },
    twitter: {
      card: "summary",
      title,
      description,
    },
  };
}

export default function SupportContactPage() {
  return <SupportPage />;
}
