import type { Metadata } from "next";
import { notFound } from "next/navigation";
import ArticlePage from "@/components/article-page";
import {
  getArticleCoverImage,
  mobileChatArticle,
} from "@/lib/article-content";
import { isLocale } from "@/lib/locale";
import {
  getSiteUrl,
  localizedUrl,
  OG_ALTERNATE_LOCALES,
  OG_LOCALE,
  seoAlternates,
} from "@/lib/seo";

export const instant = false;

type ArticleRouteProps = {
  params: Promise<{ lang: string }>;
  searchParams: Promise<{ [key: string]: string | string[] | undefined }>;
};

export async function generateMetadata({
  params,
}: ArticleRouteProps): Promise<Metadata> {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : "ar";
  const article = mobileChatArticle[locale];
  const coverImage = getArticleCoverImage(locale);

  return {
    title: `${article.title} | وَنَس`,
    description: article.summary,
    alternates: seoAlternates(locale, "/articles/mobile-chat-without-app"),
    openGraph: {
      type: "article",
      locale: OG_LOCALE[locale],
      alternateLocale: OG_ALTERNATE_LOCALES[locale],
      url: localizedUrl(locale, "/articles/mobile-chat-without-app"),
      title: article.title,
      description: article.summary,
      publishedTime: "2026-12-17T00:00:00.000Z",
      images: [
        {
          url: coverImage,
          width: 1344,
          height: 756,
          alt: article.imageAlt,
        },
      ],
    },
    twitter: {
      card: "summary_large_image",
      title: article.title,
      description: article.summary,
      images: [coverImage],
    },
  };
}

export default async function MobileChatArticleRoute({
  params,
  searchParams,
}: ArticleRouteProps) {
  const [{ lang }, query] = await Promise.all([params, searchParams]);
  if (!isLocale(lang)) notFound();

  const article = mobileChatArticle[lang];
  const coverImage = getArticleCoverImage(lang);
  const articleUrl = localizedUrl(lang, "/articles/mobile-chat-without-app");
  const preferredLanguage =
    typeof query.language === "string" ? query.language : undefined;
  const preferredCountry =
    typeof query.country === "string" ? query.country : undefined;
  const inLanguage = lang === "ar" ? "ar" : lang === "fr" ? "fr" : "en";
  const articleStructuredData = {
    "@context": "https://schema.org",
    "@type": "Article",
    headline: article.title,
    description: article.summary,
    inLanguage,
    datePublished: "2026-12-17",
    dateModified: "2026-12-17",
    author: {
      "@type": "Organization",
      name: "وَنَس | WANAS",
      url: getSiteUrl(),
    },
    publisher: {
      "@type": "Organization",
      name: "وَنَس | WANAS",
      url: getSiteUrl(),
    },
    mainEntityOfPage: articleUrl,
    image: [
      `${getSiteUrl()}${coverImage}`,
      `${getSiteUrl()}/images/articles/wanas-mobile-steps.png`,
      `${getSiteUrl()}/images/articles/wanas-key-features.png`,
    ],
  };

  return (
    <>
      <script
        type="application/ld+json"
        dangerouslySetInnerHTML={{
          __html: JSON.stringify(articleStructuredData),
        }}
      />
      <ArticlePage
        locale={lang}
        preferredLanguage={preferredLanguage}
        preferredCountry={preferredCountry}
      />
    </>
  );
}
