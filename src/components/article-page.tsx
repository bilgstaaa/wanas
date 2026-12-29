"use client";

import Image from "next/image";
import Link from "next/link";
import { Fragment } from "react";
import {
  ArrowRight,
  BookOpen,
  CalendarDays,
  Clock3,
  Globe,
  MessageCircle,
} from "lucide-react";
import BrandMark from "@/components/brand-mark";
import AdUnit from "@/components/ad-unit";
import LocaleSwitcher from "@/components/locale-switcher";
import {
  fallbackArticleCoverImage,
  getArticleCoverImage,
  mobileChatArticle,
  type MobileChatArticleContent,
} from "@/lib/article-content";
import { translate } from "@/lib/i18n";
import { localizedPath, type Locale } from "@/lib/locale";
import styles from "./article-page.module.css";

type ArticlePageProps = {
  locale: Locale;
  preferredLanguage?: string;
  preferredCountry?: string;
};

export default function ArticlePage({
  locale,
  preferredLanguage,
  preferredCountry,
}: ArticlePageProps) {
  const content = mobileChatArticle[locale];
  const startSearchParams = new URLSearchParams({
    start: "1",
    language: preferredLanguage ?? locale,
  });
  if (preferredCountry) startSearchParams.set("country", preferredCountry);
  const startChatHref = localizedPath(
    locale,
    `/?${startSearchParams.toString()}`,
  );
  const renderSection = (
    section: MobileChatArticleContent["sections"][number],
    index: number,
    headingLevel: "h2" | "h3" = "h3",
  ) => {
    const SectionHeading = headingLevel;

    return (
      <section className={styles.section} key={section.title}>
        <span className={styles.sectionNumber}>
          {String(index + 1).padStart(2, "0")}
        </span>
        <div className={styles.sectionContent}>
          <SectionHeading>{section.title}</SectionHeading>
          {section.paragraphs.map((paragraph, paragraphIndex) => (
            <Fragment key={paragraph}>
              <p>{paragraph}</p>
              {index === 0 && paragraphIndex === 0 && (
                <AdUnit placement="inArticle" />
              )}
            </Fragment>
          ))}
        </div>
      </section>
    );
  };

  return (
    <div className={styles.shell} dir={locale === "ar" ? "rtl" : "ltr"}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link className={styles.brand} href={localizedPath(locale, "/")}>
            <span className={styles.brandIcon}>
              <BrandMark size={19} />
            </span>
            <span className={styles.brandName}>
              <strong>وَنَس</strong>
              <small>WANAS</small>
            </span>
          </Link>
          <Link className={styles.backLink} href={localizedPath(locale, "/")}>
            <ArrowRight size={15} aria-hidden="true" />
            {content.backHome}
          </Link>
        </div>
      </header>

      <main className={styles.main}>
        <article>
          <header className={styles.articleHeader}>
            <span className={styles.articleLabel}>
              <BookOpen size={15} aria-hidden="true" />
              {content.label}
            </span>
            <h1>{content.title}</h1>
            <p className={styles.summary}>{content.summary}</p>
            <div className={styles.metadata}>
              <span>
                <CalendarDays size={14} aria-hidden="true" />
                <time dateTime="2026-12-17">{content.publishedDate}</time>
              </span>
              <span>
                <Clock3 size={14} aria-hidden="true" />
                {content.readingTime}
              </span>
            </div>
          </header>

          <figure className={styles.cover}>
            <Image
              src={getArticleCoverImage(locale)}
              alt={content.imageAlt}
              width={1344}
              height={756}
              loading="eager"
              fetchPriority="high"
              sizes="(max-width: 760px) calc(100vw - 32px), 1120px"
              onError={(event) =>
                fallbackArticleCoverImage(event.currentTarget, locale)
              }
            />
            <figcaption className={styles.coverCaption}>
              {content.coverCaption}
            </figcaption>
          </figure>

          <p className={styles.lead}>{content.lead}</p>

          <section className={styles.stepsGuide} aria-labelledby="mobile-steps-heading">
            <h2 className={styles.stepsHeading} id="mobile-steps-heading">
              {content.stepsHeading}
            </h2>
            <div className={styles.sections}>
              {content.sections
                .slice(0, 3)
                .map((section, index) => renderSection(section, index))}
            </div>
            <figure className={styles.stepsFigure}>
              <Image
                src="/images/articles/wanas-mobile-steps.png"
                alt={content.stepsImageAlt}
                width={1344}
                height={756}
                sizes="(max-width: 760px) calc(100vw - 30px), 820px"
              />
              <figcaption>{content.stepsImageCaption}</figcaption>
            </figure>
          </section>

          <div className={styles.sections}>
            {content.sections.slice(3).map((section, index) =>
              renderSection(section, index + 3, "h2"),
            )}
          </div>

          <section
            className={styles.features}
            aria-labelledby="article-features-heading"
          >
            <h2 className={styles.featureHeading} id="article-features-heading">
              {content.featuresHeading}
            </h2>
            <figure className={styles.featuresFigure}>
              <Image
                src="/images/articles/wanas-key-features.png"
                alt={content.featuresImageAlt}
                width={1344}
                height={756}
                sizes="(max-width: 760px) calc(100vw - 30px), 820px"
              />
              <figcaption>{content.featuresImageCaption}</figcaption>
            </figure>
          </section>

          <AdUnit placement="inArticle" />

          <div className={styles.actions}>
            <Link
              className={styles.startLink}
              href={startChatHref}
            >
              <MessageCircle size={17} aria-hidden="true" />
              {content.startChat}
            </Link>
            <Link
              className={styles.homeLink}
              href={localizedPath(locale, "/")}
            >
              <ArrowRight size={15} aria-hidden="true" />
              {content.backHome}
            </Link>
          </div>
        </article>
      </main>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <div className={styles.footerIdentity}>
            <Link
              className={styles.footerBrand}
              href={localizedPath(locale, "/")}
            >
              <Globe size={16} aria-hidden="true" />
              وَنَس | WANAS
            </Link>
            <LocaleSwitcher />
          </div>
          <nav aria-label={translate(locale, "صفحات وَنَس")}>
            <Link
              href={localizedPath(
                locale,
                "/articles/mobile-chat-without-app",
              )}
              aria-current="page"
            >
              {content.title}
            </Link>
            <Link href={localizedPath(locale, "/privacy")}>
              {translate(locale, "الخصوصية")}
            </Link>
            <Link href={localizedPath(locale, "/terms")}>
              {translate(locale, "الشروط")}
            </Link>
            <Link href={localizedPath(locale, "/community-guidelines")}>
              {translate(locale, "المجتمع")}
            </Link>
            <Link href={localizedPath(locale, "/safety")}>
              {translate(locale, "الأمان")}
            </Link>
            <Link href={localizedPath(locale, "/about")}>
              {translate(locale, "من نحن")}
            </Link>
            <Link href={localizedPath(locale, "/contact")}>
              {translate(locale, "مركز التواصل")}
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
