import { appMessages } from "@/lib/i18n/app-messages";
import { dashboardMessages } from "@/lib/i18n/dashboard-messages";
import { infoMessages } from "@/lib/i18n/info-messages";
import { passportMessages } from "@/lib/i18n/passport-messages";
import type { Locale } from "@/lib/locale";
export {
  DEFAULT_LOCALE,
  getDirection,
  isLocale,
  LOCALE_COOKIE,
  LOCALE_STORAGE_KEY,
  localeFromAcceptLanguage,
  localizedPath,
  SUPPORTED_LOCALES,
} from "@/lib/locale";
export type { Locale } from "@/lib/locale";

export function translate(locale: Locale, source: string): string {
  if (locale === "ar") return source;

  const translated =
    localeMessages[locale][source] ??
    appMessages[locale][source] ??
    dashboardMessages[locale][source] ??
    infoMessages[locale][source] ??
    passportMessages[locale][source];
  return translated ?? source;
}

const localeMessages: Record<Exclude<Locale, "ar">, Record<string, string>> = {
  en: {
    "تجريبي": "BETA",
    "وَنَس | WANAS": "WANAS | Meet a new friend",
    "كل غريب ممكن يبقى صاحب": "Every stranger can become a friend",
    "Arabic": "Arabic",
    "English": "English",
    "French": "French",
    "اختر اللغة": "Choose language",
    "لغة الواجهة": "Interface language",
    "لغة الموقع": "Site language",
    "الخصوصية": "Privacy",
    "الشروط": "Terms",
    "المجتمع": "Community",
    "الأمان": "Safety",
    "من نحن": "About",
    "الصفحة غير موجودة": "Page not found",
    "يبدو أن الرابط غير صحيح أو أن الصفحة لم تعد متاحة.": "This link may be incorrect or the page may no longer be available.",
    "العودة إلى وَنَس": "Back to WANAS",
    "حدث خطأ غير متوقع": "Something went wrong",
    "لم نتمكن من إكمال طلبك الآن. يمكنك إعادة المحاولة أو العودة إلى الصفحة الرئيسية.": "We couldn't complete your request. Please try again or return to the home page.",
    "إعادة المحاولة": "Try again",
    "العودة للرئيسية": "Back to home",
    "التبديل إلى الوضع الليلي": "Switch to dark mode",
    "التبديل إلى الوضع النهاري": "Switch to light mode",
    "نهاري": "Light",
    "ليلي": "Dark",
  },
  fr: {
    "تجريبي": "BÊTA",
    "وَنَس | WANAS": "WANAS | Faites une nouvelle rencontre",
    "كل غريب ممكن يبقى صاحب": "Chaque inconnu peut devenir un ami",
    "Arabic": "Arabe",
    "English": "Anglais",
    "French": "Français",
    "اختر اللغة": "Choisir la langue",
    "لغة الواجهة": "Langue de l’interface",
    "لغة الموقع": "Langue du site",
    "الخصوصية": "Confidentialité",
    "الشروط": "Conditions",
    "المجتمع": "Communauté",
    "الأمان": "Sécurité",
    "من نحن": "À propos",
    "الصفحة غير موجودة": "Page introuvable",
    "يبدو أن الرابط غير صحيح أو أن الصفحة لم تعد متاحة.": "Ce lien est peut-être incorrect ou la page n'est plus disponible.",
    "العودة إلى وَنَس": "Retour à WANAS",
    "حدث خطأ غير متوقع": "Une erreur inattendue s'est produite",
    "لم نتمكن من إكمال طلبك الآن. يمكنك إعادة المحاولة أو العودة إلى الصفحة الرئيسية.": "Nous n'avons pas pu traiter votre demande. Réessayez ou revenez à la page d'accueil.",
    "إعادة المحاولة": "Réessayer",
    "العودة للرئيسية": "Retour à l'accueil",
    "التبديل إلى الوضع الليلي": "Passer en mode sombre",
    "التبديل إلى الوضع النهاري": "Passer en mode clair",
    "نهاري": "Clair",
    "ليلي": "Sombre",
  },
};
