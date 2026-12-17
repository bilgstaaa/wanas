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
    title: translate(locale, "دليل الأمان | وَنَس"),
    description: translate(locale, "إرشادات عملية لحماية حسابك وخصوصيتك أثناء المحادثات العشوائية."),
    alternates: seoAlternates(locale, "/safety"),
    openGraph: {
      type: "website",
      locale: OG_LOCALE[locale],
      alternateLocale: OG_ALTERNATE_LOCALES[locale],
      title: translate(locale, "دليل الأمان | وَنَس"),
      description: translate(locale, "إرشادات عملية لحماية حسابك وخصوصيتك أثناء المحادثات العشوائية."),
    },
    twitter: {
      card: "summary",
      title: translate(locale, "دليل الأمان | وَنَس"),
      description: translate(locale, "إرشادات عملية لحماية حسابك وخصوصيتك أثناء المحادثات العشوائية."),
    },
  };
}

export default function SafetyPage() {
  return (
    <InfoPage
      eyebrow="دليل الاستخدام الآمن"
      title="الأمان يبدأ بخطوة بسيطة"
      description="لا تحتاج أن تكون حذرًا من كل شخص، لكن مشاركة أقل يعني حماية أكبر."
      sections={[
        {
          title: "لا تشارك بيانات حساسة",
          paragraphs: [
            "لا ترسل في الدردشة كلمات المرور، رموز التحقق، بيانات بطاقتك، عنوان منزلك الكامل، رقم هاتفك الشخصي، وثائقك، أو معلومات تتبع موقعك.",
            "لا تضغط روابط مجهولة، ولا تنزّل ملفات يرسلها شخص لا تعرفه. إذا بدا العرض وكأنه مدفوع مقابل معلومات، توقف وأنهِ المحادثة.",
          ],
        },
        {
          title: "تحكم في ما تُظهره",
          paragraphs: [
            "لا يظهر اسم حساب الضيف للطرف الآخر، لكن بيانات المكان أو الدراسة أو العمل والجدول اليومي يمكن أن تكشف هويتك عند جمعها معًا.",
            "خذ وقتك قبل مشاركة تفاصيل يمكن استخدامها لتحديدك، وفضّل الحديث العام والمتنوع في اللقاءات الأولى.",
          ],
        },
        {
          title: "اترك المحادثة متى شئت",
          paragraphs: [
            "زر «التالي» يساعدك على إنهاء اللقاء والانتقال لبحث جديد. زر الإلغاء متاح أيضًا عند البحث قبل دخول الغرفة.",
            "زر «إبلاغ وحظر» يسجل سببًا مختارًا ويمنع استمرار اللقاء مع الحساب نفسه وفق سياسة التطبيق.",
          ],
        },
        {
          title: "في حالة الخطر الحقيقي",
          paragraphs: [
            "إن تعرضت لتهديد مباشر أو ابتزاز أو خطر على سلامتك، فكّر في التوقف عن الرد والحفاظ على الأدلة المتاحة عبر وسائل مشروعة والتواصل مع جهة الطوارئ المحلية أو جهة موثوقة.",
            "وَنَس لا يستطيع حل أزمة خارج المنصة، لذا لا يعدل أي تصرّف الأمان بالذات أو بأي بيانات حساسة.",
          ],
        },
      ]}
    />
  );
}
