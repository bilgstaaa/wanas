"use client";

import Link from "next/link";
import {
  ArrowRight,
  CircleHelp,
  Globe,
  Heart,
  LifeBuoy,
  Mail,
  Megaphone,
  MessagesSquare,
  ShieldCheck,
  Sparkles,
} from "lucide-react";
import BrandMark from "@/components/brand-mark";
import LocaleSwitcher from "@/components/locale-switcher";
import { useLocale } from "@/components/locale-provider";
import AdUnit from "@/components/ad-unit";
import infoStyles from "./info-page.module.css";
import styles from "./support-page.module.css";

const contactChannels = [
  {
    email: "support@wanas.2bd.net",
    icon: LifeBuoy,
    title: "الدعم الفني والبلاغات",
    description:
      "للمشاكل التقنية، ومشاكل الحسابات، والبلاغات التي تحتاج إلى متابعة.",
  },
  {
    email: "contact@wanas.2bd.net",
    icon: MessagesSquare,
    title: "التواصل والاستفسارات العامة",
    description: "للمقترحات والملاحظات والأسئلة والتواصل العام مع فريق وَنَس.",
  },
  {
    email: "media@wanas.2bd.net",
    icon: Megaphone,
    title: "الإعلانات والميديا",
    description:
      "للإعلانات والرعايات والشراكات والتغطية الإعلامية.",
  },
] as const;

const quickQuestions = [
  {
    question: "أي بريد أختار؟",
    answer:
      "للمشكلة التقنية أو الحساب أو البلاغ، راسل الدعم الفني. للمقترحات والاستفسارات العامة، استخدم بريد التواصل.",
  },
  {
    question: "كيف أرسل بلاغًا عن إساءة؟",
    answer:
      "استخدم خيار الإبلاغ داخل المحادثة لإرفاق البلاغ بسياقه. إذا واجهتك مشكلة تقنية تمنع ذلك، راسل الدعم الفني.",
  },
] as const;

export default function SupportPage() {
  const { t, path } = useLocale();

  return (
    <div className={infoStyles.shell}>
      <header className={infoStyles.header}>
        <div className={infoStyles.headerInner}>
          <Link
            className={infoStyles.brand}
            href={path("/")}
            aria-label={t("العودة إلى وَنَس")}
          >
            <span className={infoStyles.brandMark}>
              <BrandMark size={20} />
            </span>
            <span className={infoStyles.brandName}>
              <strong>وَنَس</strong>
              <small>WANAS</small>
            </span>
          </Link>
          <Link className={infoStyles.backLink} href={path("/")}>
            <ArrowRight size={16} aria-hidden="true" />
            {t("العودة إلى الرئيسية")}
          </Link>
        </div>
      </header>

      <main className={infoStyles.main}>
        <section
          className={styles.contactBanner}
          aria-labelledby="support-title"
        >
          <div className={styles.bannerContent}>
            <div className={styles.bannerBrand}>
              <span className={styles.bannerBrandMark}>
                <BrandMark size={30} />
              </span>
              <span className={styles.bannerBrandName}>
                <strong>وَنَس</strong>
                <small>WANAS</small>
              </span>
            </div>
            <div className={styles.bannerText}>
              <span className={styles.contactBadge}>
                <Sparkles size={13} aria-hidden="true" />
                {t("مركز التواصل")}
              </span>
              <h1 id="support-title">{t("تواصل مع فريق وَنَس")}</h1>
              <p>
                {t(
                  "اختر البريد المناسب وسنساعدك في توجيه رسالتك إلى الفريق المعني.",
                )}
              </p>
            </div>
          </div>
        </section>

        <div className={infoStyles.layout}>
          <div className={styles.contentColumn}>
            <section aria-labelledby="contact-channels-title">
              <div className={styles.sectionHeading}>
                <span className={styles.sectionIcon}>
                  <Mail size={17} aria-hidden="true" />
                </span>
                <h2 id="contact-channels-title">{t("قنوات التواصل")}</h2>
              </div>
              <div className={styles.contactGrid}>
                {contactChannels.map(
                  ({ email, icon: Icon, title, description }) => (
                    <article className={styles.contactCard} key={email}>
                      <span className={styles.contactIcon}>
                        <Icon size={20} aria-hidden="true" />
                      </span>
                      <h3>{t(title)}</h3>
                      <p>{t(description)}</p>
                      <a className={styles.emailLink} href={`mailto:${email}`}>
                        <Mail size={15} aria-hidden="true" />
                        <bdi dir="ltr">{email}</bdi>
                      </a>
                      <div className={styles.contactActions}>
                        <a
                          className={styles.emailButton}
                          href={`mailto:${email}`}
                          aria-label={`${t("إرسال بريد")}: ${email}`}
                        >
                          <Mail size={15} aria-hidden="true" />
                          {t("إرسال بريد")}
                        </a>
                      </div>
                    </article>
                  ),
                )}
              </div>
            </section>

            <section
              className={styles.questions}
              aria-labelledby="quick-questions-title"
            >
              <div className={styles.sectionHeading}>
                <span className={styles.sectionIcon}>
                  <CircleHelp size={17} aria-hidden="true" />
                </span>
                <h2 id="quick-questions-title">{t("أسئلة سريعة")}</h2>
              </div>
              <div className={styles.questionList}>
                {quickQuestions.map(({ question, answer }) => (
                  <article className={styles.questionCard} key={question}>
                    <h3>{t(question)}</h3>
                    <p>{t(answer)}</p>
                  </article>
                ))}
              </div>
            </section>
          </div>

          <aside className={infoStyles.assurance}>
            <span className={infoStyles.assuranceIcon}>
              <ShieldCheck size={19} aria-hidden="true" />
            </span>
            <strong>{t("إرشاد سريع")}</strong>
            <p>
              {t(
                "إذا كان البلاغ متعلقًا بمحادثة جارية، استخدم أداة الإبلاغ داخلها أولًا حتى يصل السياق مع البلاغ.",
              )}
            </p>
            <span className={infoStyles.assuranceMotto}>
              <Heart size={13} aria-hidden="true" />
              {t("كل غريب ممكن يبقى صاحب.")}
            </span>
          </aside>
        </div>

        <nav className={styles.quickLinks} aria-label={t("روابط مفيدة")}>
          <Link href={path("/")}>
            <Globe size={15} aria-hidden="true" />
            {t("العودة إلى الرئيسية")}
          </Link>
          <Link href={path("/privacy")}>{t("سياسة الخصوصية")}</Link>
          <Link href={path("/safety")}>{t("دليل الأمان")}</Link>
        </nav>
        <AdUnit placement="footerBanner" />
      </main>

      <footer className={infoStyles.footer}>
        <div className={infoStyles.footerInner}>
          <div className={infoStyles.footerBrandColumn}>
            <Link className={infoStyles.footerBrand} href={path("/")}>
              <Globe size={16} aria-hidden="true" />
              وَنَس | WANAS
            </Link>
            <LocaleSwitcher />
          </div>
          <nav aria-label={t("صفحات وَنَس")}>
            <Link href={path("/privacy")}>{t("الخصوصية")}</Link>
            <Link href={path("/terms")}>{t("الشروط")}</Link>
            <Link href={path("/community-guidelines")}>{t("المجتمع")}</Link>
            <Link href={path("/safety")}>{t("الأمان")}</Link>
            <Link href={path("/about")}>{t("من نحن")}</Link>
            <Link href={path("/support")} aria-current="page">
              {t("مركز التواصل")}
            </Link>
          </nav>
        </div>
      </footer>
    </div>
  );
}
