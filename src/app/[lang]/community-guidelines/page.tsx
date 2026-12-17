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
    title: translate(locale, "إرشادات المجتمع | وَنَس"),
    description: translate(locale, "الإرشادات التي تجعل تعارف وَنَس لطيفًا وآمنًا ومحترمًا."),
    alternates: seoAlternates(locale, "/community-guidelines"),
    openGraph: {
      type: "website",
      locale: OG_LOCALE[locale],
      alternateLocale: OG_ALTERNATE_LOCALES[locale],
      title: translate(locale, "إرشادات المجتمع | وَنَس"),
      description: translate(locale, "الإرشادات التي تجعل تعارف وَنَس لطيفًا وآمنًا ومحترمًا."),
    },
    twitter: {
      card: "summary",
      title: translate(locale, "إرشادات المجتمع | وَنَس"),
      description: translate(locale, "الإرشادات التي تجعل تعارف وَنَس لطيفًا وآمنًا ومحترمًا."),
    },
  };
}

export default function CommunityGuidelinesPage() {
  return (
    <InfoPage
      eyebrow="هوية المجتمع"
      title="إرشادات المجتمع"
      description="نريد أن تكون المحادثة مساحة آمنة للفضول اللطيف، لا مساحة ضغط أو أحكام أو كشف غير مرغوب للخصوصية."
      sections={[
        {
          title: "ابدأ بإنسانية",
          paragraphs: [
            "تحية بسيطة أو سؤال مفتوح تكفي غالبًا لبدء حديث جيد. انتظر الرد، واستمع للطرف الآخر بدل إرسال سلسلة رسائل متتالية.",
            "تجنب التعليقات المرتكزة على الشكل أو الأصل أو الدين أو أي جزء من هوية لا يختار الشخص الحديث عنه.",
          ],
        },
        {
          title: "احترام «لا» والحدود",
          paragraphs: [
            "إذا أغلق الطرف الآخر موضوعًا أو طلب التوقف، تقبّل ذلك. راحة الطرف الآخر تعني أكثر من استمرار الفضول.",
            "لا تطلب صورًا خاصة أو حسابات خارجية أو لقاءات بشكل متكرر. مشاركة مثل هذه المعلومات اختيارية ولا تُستخدم لإجبار أحد.",
          ],
        },
        {
          title: "ما الذي لا يُسمح به؟",
          paragraphs: [
            "التهديد والتحرش والتوبيخ المتكرر والمحتوى الإباحي أو غير اللائق والمعلومات الشخصية المسروقة والاحتيال والتنمر.",
            "يُحظر استهداف القاصرين أو محاولة استدراجهم أو طلب معلومات خاصة منهم. في هذه الحالات استخدم الإبلاغ فورًا.",
          ],
        },
        {
          title: "عندما تشعر بعدم الارتياح",
          paragraphs: [
            "لا تنتظر حتى تزداد الإشكالية. أرسل البلاغ واذكر أقرب سبب، ثم تابع زر الإبلاغ والحظر لإنهاء الجلسة.",
            "عدم موافقة الطرف الآخر أو اختلاف رأيه وحده لا يعني دائمًا الإبلاغ، لكن التهديد والإحراج المتكرر والسلوك الجنسي غير المرغوب تستحق التصعيد.",
          ],
        },
      ]}
    />
  );
}
