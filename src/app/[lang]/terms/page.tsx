import type { Metadata } from "next";
import InfoPage from "@/components/info-page";
import { isLocale, translate } from "@/lib/i18n";
import { OG_ALTERNATE_LOCALES, OG_LOCALE, seoAlternates } from "@/lib/seo";

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: string }>;
}): Promise<Metadata> {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : "ar";
  return {
    title: translate(locale, "شروط الاستخدام | وَنَس"),
    description: translate(locale, "الشروط الأساسية للاستخدام الآمن والمنصف لمنصة وَنَس."),
    alternates: seoAlternates(locale, "/terms"),
    openGraph: {
      type: "website",
      locale: OG_LOCALE[locale],
      alternateLocale: OG_ALTERNATE_LOCALES[locale],
      title: translate(locale, "شروط الاستخدام | وَنَس"),
      description: translate(locale, "الشروط الأساسية للاستخدام الآمن والمنصف لمنصة وَنَس."),
    },
    twitter: {
      card: "summary",
      title: translate(locale, "شروط الاستخدام | وَنَس"),
      description: translate(locale, "الشروط الأساسية للاستخدام الآمن والمنصف لمنصة وَنَس."),
    },
  };
}

export default function TermsPage() {
  return (
    <InfoPage
      eyebrow="قواعد الاستخدام"
      title="شروط الاستخدام"
      description="باستخدام وَنَس، أنت توافق على تجربة حوار راقية تحترم الناس وتبقي الحدود واضحة."
      sections={[
        {
          title: "نطاق الخدمة",
          paragraphs: [
            "وَنَس منصة للتعارف النصي العشوائي عبر جلسات ضيفة وربط أشخاص متاحين للدردشة. لا يضمن التطبيق العثور على شريك فورًا، وقد تستغرق المطابقة وقتًا حسب عدد المستخدمين.",
            "يقتصر استخدام وَنَس على من بلغوا 16 عامًا على الأقل، ويقر المستخدم بصحة عمره عند استكمال شاشة التهيئة.",
            "قد تتغير المزايا أو تتوقف مؤقتًا للصيانة أو لأسباب تقنية، ولا يعد ذلك وعدًا ببقاء خدمة عامة مفعلّة طوال الوقت.",
          ],
        },
        {
          title: "السلوك المقبول",
          paragraphs: [
            "يجب أن تكون المحادثة هادئة ومحترمة، وأن لا تتضمن تهديدًا أو تحرشًا أو تنمرًا أو احتيالًا أو محتوى جنسيًا غير مرغوب أو استهدافًا لقاصرين.",
            "يحظر انتحال الهوية، محاولة جمع بيانات شخصية، إرسال رسائل مزعجة متكررة، أو إساءة استخدام الإبلاغ والحظر لإضرار أشخاص غير مخطئين.",
          ],
        },
        {
          title: "المحتوى والمسؤولية",
          paragraphs: [
            "أنت مسؤول عن النصوص التي ترسلها وعن المعلومات التي تختار مشاركتها. لا ينبغي مشاركة كلمات المرور أو بيانات الدفع أو وثائق الهوية أو بيانات الاتصال الحساسة.",
            "لا تضمن وَنَس صحة ادعاءات المستخدمين أو هوية كل شخص أو سلامة أي لقاء خارج المنصة. احتفظ بالحدود المشتركة وتحقق من التعليقات الإضافية بأمان.",
          ],
        },
        {
          title: "إيقاف الاستخدام والحظر",
          paragraphs: [
            "نستطيع إنهاء جلسة أو حظر حساب ضيف عند مخالفة إرشادات المجتمع أو الإبلاغ المتكرر المؤسس عليه أو السلوك الذي يعرض الآخرين للخطر.",
            "يسمح لك في أي وقت بإنهاء الغرفة والبحث عن شخص آخر، أو الإبلاغ والحظر وذكر سبب مناسب.",
          ],
        },
      ]}
    />
  );
}
