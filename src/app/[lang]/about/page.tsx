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
    title: translate(locale, "عن وَنَس | WANAS"),
    description: translate(locale, "تعرف على فكرة وَنَس وتجربتها العربية للتعارف العشوائي الهادئ."),
    alternates: seoAlternates(locale, "/about"),
    openGraph: {
      type: "website",
      locale: OG_LOCALE[locale],
      alternateLocale: OG_ALTERNATE_LOCALES[locale],
      title: translate(locale, "عن وَنَس | WANAS"),
      description: translate(locale, "تعرف على فكرة وَنَس وتجربتها العربية للتعارف العشوائي الهادئ."),
      images: ["/images/articles/wanas-app-or-website-cover.png"],
    },
    twitter: {
      card: "summary_large_image",
      title: translate(locale, "عن وَنَس | WANAS"),
      description: translate(locale, "تعرف على فكرة وَنَس وتجربتها العربية للتعارف العشوائي الهادئ."),
      images: ["/images/articles/wanas-app-or-website-cover.png"],
    },
  };
}

export default function AboutPage() {
  return (
    <InfoPage
      eyebrow="منصة للقاءات عفوية"
      title="عن وَنَس"
      description="وَنَس تجربة عربية لتقريب الغرباء بلطف، من دون حساب شخصي أو ضجيج اجتماعي."
      sections={[
        {
          title: "الفكرة",
          paragraphs: [
            "كل غريب يستطيع أن يحمل قصة تشبه يومك أو فكرة لم تفكر بها، وهدف وَنَس هو جعل بداية هذا الحديث سهلة وآمنة.",
            "نستخدم البحث بالمطابقة لاختيار شخص متاح، مع مراعاة اللغة والتفضيل الاختياري للدولة بقدر ما تتيح المنصة.",
          ],
        },
        {
          title: "ما الذي تقدمه وَنَس؟",
          paragraphs: [
            "تقدم المحادثات اللحظية، مؤشر الكتابة، اختيارات للغة والدولة، بدايات حديث مقترحة، جوازًا محليًا للإنجازات، وخيارات واضحة للإبلاغ والحظر.",
            "لا نعرض هوية الطرف الآخر ولا نحذف الرسائل فور الانتقال إلى جلسة جديدة؛ تبقى الغرفة ورسائلها متاحة في الداشبورد لمدة 24 ساعة من إنشاء الغرفة، ثم تُحذف تلقائيًا. تعرض واجهة المحادثة الجلسة الحالية فقط.",
          ],
        },
        {
          title: "ما الذي لا تعد به؟",
          paragraphs: [
            "لا تخمن وَنَس موقع الطرف الآخر ولا تحوّل تفضيل البلد إلى حقيقة جغرافية. لا نعلن عددًا حقيقيًا للمستخدمين ما لم يكن مصدره متاحًا وموثقًا.",
            "لا نعد بمطابقة مثالية، ولا نعرض بيانات بروفايل أو أمكنة غير متأكد منها. التجربة مبنية على حضور لحظي ووضوح الحدود.",
          ],
        },
        {
          title: "رؤيتنا",
          paragraphs: [
            "نؤمن بأن التواصل الجيد يحتاج مساحة هادئة، لغة عربية مألوفة، وحقوق واضحة للمستخدم لحماية نفسه ومغادرة أي موقف يزعجه.",
            "المنصة تتطور ببطء وبنية بسيطة، مع الحفاظ على الهوية الخضراء والذهبية والعاجية والفحمية التي تشبه دفء اللقاء.",
          ],
        },
      ]}
    />
  );
}
