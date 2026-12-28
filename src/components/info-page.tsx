"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  ArrowRight,
  Globe,
  Heart,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import styles from "./info-page.module.css";
import BrandMark from "@/components/brand-mark";
import { useLocale } from "@/components/locale-provider";
import LocaleSwitcher from "@/components/locale-switcher";
import AdUnit from "@/components/ad-unit";

export type InfoSection = {
  title: string;
  paragraphs: string[];
};

type InfoPageProps = {
  eyebrow: string;
  title: string;
  description: string;
  sections: InfoSection[];
};

export default function InfoPage({
  eyebrow,
  title,
  description,
  sections,
}: InfoPageProps) {
  const { t, path } = useLocale();
  const pathname = usePathname();

  return (
    <div className={styles.shell}>
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <Link className={styles.brand} href={path("/")} aria-label={t("العودة إلى وَنَس")}>
            <span className={styles.brandMark}>
              <BrandMark size={20} />
            </span>
            <span className={styles.brandName}>
              <strong>وَنَس</strong>
              <small>WANAS</small>
            </span>
          </Link>
          <Link className={styles.backLink} href={path("/")}>
            <ArrowRight size={16} />
            {t("العودة إلى الرئيسية")}
          </Link>
        </div>
      </header>

      <main className={styles.main}>
        <section className={styles.hero} aria-labelledby="info-page-title">
          <span className={styles.eyebrow}>
            <Sparkles size={14} />
            {t(eyebrow)}
          </span>
          <h1 id="info-page-title">{t(title)}</h1>
          <p>{t(description)}</p>
        </section>

        <div className={styles.layout}>
          <article className={styles.article}>
            {sections.map((section, index) => (
              <section className={styles.articleSection} key={section.title}>
                <span className={styles.sectionNumber}>
                  {String(index + 1).padStart(2, "0")}
                </span>
                <div>
                  <h2>{t(section.title)}</h2>
                  {section.paragraphs.map((paragraph) => (
                    <p key={paragraph}>{t(paragraph)}</p>
                  ))}
                </div>
              </section>
            ))}
          </article>

          <aside className={styles.assurance}>
            <span className={styles.assuranceIcon}>
              <ShieldCheck size={19} />
            </span>
            <strong>{t("الوضوح أولًا")}</strong>
            <p>
              {t("نستخدم لغة مباشرة حتى تعرف ما الذي يحدث، وما الذي يُحفظ، وما الذي يبقى على جهازك فقط.")}
            </p>
            <span className={styles.assuranceMotto}>
              <Heart size={13} />
              {t("كل غريب ممكن يبقى صاحب.")}
            </span>
          </aside>
        </div>
        <AdUnit placement="footerBanner" />
      </main>

      <footer className={styles.footer}>
        <div className={styles.footerInner}>
          <div className={styles.footerBrandColumn}>
            <Link className={styles.footerBrand} href={path("/")}>
              <Globe size={16} />
              وَنَس | WANAS
            </Link>
            <LocaleSwitcher />
          </div>
          <nav aria-label={t("صفحات وَنَس")}>
            <Link
              href={path("/privacy")}
              aria-current={pathname === path("/privacy") ? "page" : undefined}
            >
              {t("الخصوصية")}
            </Link>
            <Link
              href={path("/terms")}
              aria-current={pathname === path("/terms") ? "page" : undefined}
            >
              {t("الشروط")}
            </Link>
            <Link
              href={path("/community-guidelines")}
              aria-current={
                pathname === path("/community-guidelines") ? "page" : undefined
              }
            >
              {t("المجتمع")}
            </Link>
            <Link
              href={path("/safety")}
              aria-current={pathname === path("/safety") ? "page" : undefined}
            >
              {t("الأمان")}
            </Link>
            <Link
              href={path("/about")}
              aria-current={pathname === path("/about") ? "page" : undefined}
            >
              {t("من نحن")}
            </Link>
            <Link
              href={path("/support")}
              aria-current={pathname === path("/support") ? "page" : undefined}
            >
              {t("مركز التواصل")}
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
