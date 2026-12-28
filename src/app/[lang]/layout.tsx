import type { Metadata } from "next";
import { cookies, headers } from "next/headers";
import { notFound } from "next/navigation";
import type { ReactNode } from "react";
import { LocaleProvider } from "@/components/locale-provider";
import MaintenanceGate from "@/components/maintenance-gate";
import { ThemeProvider } from "@/components/theme-provider";
import {
  getDirection,
  isLocale,
  SUPPORTED_LOCALES,
} from "@/lib/i18n";
import { isTheme, THEME_COOKIE_NAME } from "@/lib/theme";
import { IBM_Plex_Sans_Arabic } from "next/font/google";
import "../globals.css";
import {
  getSiteUrl,
  localizedUrl,
  OG_ALTERNATE_LOCALES,
  OG_LOCALE,
  seoAlternates,
} from "@/lib/seo";
import { getArticleCoverImage } from "@/lib/article-content";
import { getMaintenanceStatus } from "@/lib/maintenance-status";
import Script from "next/script";
import { adsConfig } from "@/config/adsConfig";

// The server reads the theme cookie before rendering the root HTML.
export const instant = false;

const arabicFont = IBM_Plex_Sans_Arabic({
  variable: "--font-arabic",
  subsets: ["arabic", "latin"],
  weight: ["400", "500", "600", "700"],
  display: "swap",
});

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
    metadataBase: new URL(getSiteUrl()),
    title: {
      default: titles[locale],
      template: locale === "ar" ? "%s | وَنَس" : "%s | WANAS",
    },
    description: descriptions[locale],
    alternates: seoAlternates(locale, "/"),
    openGraph: {
      type: "website",
      locale: OG_LOCALE[locale],
      alternateLocale: OG_ALTERNATE_LOCALES[locale],
      url: localizedUrl(locale, "/"),
      siteName: "وَنَس | WANAS",
      title: titles[locale],
      description: descriptions[locale],
      images: [
        {
          url: coverImage,
          width: 1344,
          height: 756,
          alt: descriptions[locale],
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: titles[locale],
      description: descriptions[locale],
      images: [coverImage],
    },
    robots: {
      index: true,
      follow: true,
      googleBot: {
        index: true,
        follow: true,
        "max-image-preview": "large",
        "max-snippet": -1,
        "max-video-preview": -1,
      },
    },
    verification: {
      google: "QlHlU66mp1F914ixO80OwV7m8nvu2iosbl6mQWdoTrk",
    },
  };
}

export function generateStaticParams() {
  return SUPPORTED_LOCALES.map((lang) => ({ lang }));
}

export default async function LocaleRootLayout({
  children,
  params,
}: {
  children: ReactNode;
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  if (!isLocale(lang)) notFound();

  const [cookieStore, requestHeaders] = await Promise.all([
    cookies(),
    headers(),
  ]);
  const themeCookie = cookieStore.get(THEME_COOKIE_NAME)?.value;
  const initialTheme = isTheme(themeCookie) ? themeCookie : null;
  const dashboardBypass =
    requestHeaders.get("x-wanas-dashboard") === "1";
  const maintenanceStatus = dashboardBypass
    ? null
    : await getMaintenanceStatus();
  const maintenanceActive = maintenanceStatus?.maintenance_mode === true;
  const serverHasContent = dashboardBypass || !maintenanceActive;
  const siteUrl = getSiteUrl();
  const localizedHomeUrl = localizedUrl(lang, "/");
  const inLanguage = lang === "ar" ? "ar" : lang === "fr" ? "fr" : "en";
  const structuredData = {
    "@context": "https://schema.org",
    "@graph": [
      {
        "@type": "Organization",
        "@id": `${siteUrl}/#organization`,
        name: "وَنَس | WANAS",
        url: siteUrl,
        logo: {
          "@type": "ImageObject",
          url: `${siteUrl}/icon.svg`,
        },
      },
      {
        "@type": "WebSite",
        "@id": `${siteUrl}/#website`,
        url: siteUrl,
        name: "وَنَس | WANAS",
        inLanguage: [inLanguage],
        publisher: { "@id": `${siteUrl}/#organization` },
      },
      {
        "@type": "WebApplication",
        "@id": `${localizedHomeUrl}#application`,
        name: "وَنَس | WANAS",
        url: localizedHomeUrl,
        applicationCategory: "CommunicationApplication",
        operatingSystem: "Web",
        inLanguage,
        publisher: { "@id": `${siteUrl}/#organization` },
      },
    ],
  };

  return (
    <html
      lang={lang}
      dir={getDirection(lang)}
      data-theme={initialTheme ?? undefined}
      suppressHydrationWarning
      className={`${arabicFont.variable} h-full antialiased`}
    >
      <body className="min-h-full flex flex-col">
        {adsConfig.adsEnabled && (
          <Script
            id="google-adsense"
            src="https://pagead2.googlesyndication.com/pagead/js/adsbygoogle.js?client=ca-pub-2292927724011854"
            strategy="beforeInteractive"
            async
            crossOrigin="anonymous"
          />
        )}
        {!maintenanceActive && (
          <script
            type="application/ld+json"
            dangerouslySetInnerHTML={{ __html: JSON.stringify(structuredData) }}
          />
        )}
        <ThemeProvider initialTheme={initialTheme}>
          <LocaleProvider locale={lang}>
            <MaintenanceGate
              key={serverHasContent ? "content" : "maintenance"}
              initialDashboardBypass={dashboardBypass}
              initialStatus={maintenanceStatus}
              locale={lang}
              serverHasContent={serverHasContent}
            >
              {serverHasContent ? children : null}
            </MaintenanceGate>
          </LocaleProvider>
        </ThemeProvider>
      </body>
    </html>
  );
}
