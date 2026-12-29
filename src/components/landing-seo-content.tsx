import { localizedPath, type Locale } from "@/lib/locale";
import { FAQ_ITEMS } from "@/lib/homepage-content";
import { translate } from "@/lib/i18n";
import styles from "./landing-seo-content.module.css";

export default function LandingSeoContent({ locale }: { locale: Locale }) {
  const t = (source: string) => translate(locale, source);

  return (
    <div className={styles.content}>
      <section aria-labelledby="landing-title">
        <h1 id="landing-title">
          {t("وَنَس | دردشة عشوائية آمنة")}
          <br />
          {t("بدون تسجيل")}
        </h1>
        <p>
          {t(
            "مساحة هادئة تجمعك بشخص جديد. ابدأ بكلمة، واكتشف حكاية لم تكن تعرف أنك تحتاجها.",
          )}
        </p>
        <a className={styles.startLink} href={localizedPath(locale, "/?start=1")}>
          {t("ابدأ وَنَس")}
        </a>
      </section>

      <section aria-labelledby="landing-how-title">
        <h2 id="landing-how-title">{t("كيف تعمل الخدمة؟")}</h2>
        <p>
          {t(
            "اختر اللغة، وحدد البلد إن رغبت، ودع وَنَس يبحث عن شخص يناسب تفضيلاتك.",
          )}
        </p>
        <ol>
          <li>{t("اختر ما يريحك، واترك التعارف للبداية.")}</li>
          <li>{t("ابدأ بتحية أو سؤال")}</li>
          <li>{t("غادر متى شئت")}</li>
        </ol>
      </section>

      <section aria-labelledby="landing-safety-title">
        <h2 id="landing-safety-title">{t("راحتك وحدودك أولًا")}</h2>
        <p>
          {t(
            "لا ترسل اسمك الكامل أو رقم هاتفك أو عنوانك أو بياناتك المالية. ادخل كضيف، وتذكّر أن بإمكانك إنهاء المحادثة أو استخدام «إبلاغ وحظر» في أي وقت.",
          )}
        </p>
        <p>
          {t(
            "تُحذف المحادثات ورسائلها تلقائيًا خلال 24 ساعة حفاظًا على خصوصيتك.",
          )}
        </p>
      </section>

      <section aria-labelledby="landing-faq-title">
        <h2 id="landing-faq-title">{t("الأسئلة الشائعة")}</h2>
        <div className={styles.faqList}>
          {FAQ_ITEMS.map((item) => (
            <article key={item.question}>
              <h3>{t(item.question)}</h3>
              <p>{t(item.answer)}</p>
            </article>
          ))}
        </div>
      </section>
    </div>
  );
}
