import "server-only";

import { getDirection, isLocale, type Locale } from "@/lib/locale";

type OtpEmailVariant = "request" | "resend";

type OtpEmailCopy = {
  subject: string;
  heading: string;
  intro: string;
  textPrefix: string;
};

const EMAIL_COPY: Record<Locale, Record<OtpEmailVariant, OtpEmailCopy>> = {
  ar: {
    request: {
      subject: "رمز التحقق من تسجيل دخول لوحة إدارة WANAS",
      heading: "رمز التحقق للدخول إلى لوحة الإدارة",
      intro: "استخدم رمز التحقق التالي لإكمال تسجيل دخول المشرف.",
      textPrefix: "رمز التحقق الخاص بك هو ",
    },
    resend: {
      subject: "رمز تحقق جديد للدخول إلى لوحة إدارة WANAS",
      heading: "رمز تحقق جديد للدخول إلى لوحة الإدارة",
      intro: "تم إنشاء رمز تحقق جديد لحساب المشرف.",
      textPrefix: "رمز التحقق الجديد هو ",
    },
  },
  en: {
    request: {
      subject: "WANAS admin dashboard sign-in verification code",
      heading: "Admin dashboard verification code",
      intro: "Use the following code to complete your administrator sign-in.",
      textPrefix: "Your verification code is ",
    },
    resend: {
      subject: "New WANAS admin dashboard verification code",
      heading: "New admin dashboard verification code",
      intro: "A new verification code was created for your administrator account.",
      textPrefix: "Your new verification code is ",
    },
  },
  fr: {
    request: {
      subject: "Code de vérification pour le tableau de bord WANAS",
      heading: "Code de vérification du tableau de bord",
      intro: "Utilisez le code suivant pour terminer votre connexion administrateur.",
      textPrefix: "Votre code de vérification est ",
    },
    resend: {
      subject: "Nouveau code de vérification du tableau de bord WANAS",
      heading: "Nouveau code de vérification du tableau de bord",
      intro: "Un nouveau code de vérification a été créé pour votre compte administrateur.",
      textPrefix: "Votre nouveau code de vérification est ",
    },
  },
};

export function resolveOtpLocale(value: unknown): Locale {
  return isLocale(value) ? value : "ar";
}

export function getOtpEmailContent(
  otp: string,
  locale: Locale,
  variant: OtpEmailVariant,
) {
  const copy = EMAIL_COPY[locale][variant];
  const expiryNotice =
    locale === "ar"
      ? "صالح لمدة 5 دقائق ولا تشاركه مع أحد."
      : locale === "fr"
        ? "Valide pendant 5 minutes. Ne le partagez avec personne."
        : "Valid for 5 minutes. Do not share it with anyone.";

  return {
    subject: copy.subject,
    text: `${copy.textPrefix}${otp}. ${expiryNotice}`,
    html: `
      <div lang="${locale}" dir="${getDirection(locale)}" style="margin:0;padding:32px 16px;background:#eef3f0;font-family:Tahoma,Arial,sans-serif">
        <div style="max-width:520px;margin:auto;border-radius:20px;overflow:hidden;background:#fff;border:1px solid #dde7e1">
          <div style="padding:26px 28px;background:#173d35;color:#f5f0e6">
            <div style="color:#e2c58d;font-size:13px;font-weight:700">وَنَس | WANAS</div>
            <h1 style="margin:10px 0 0;font-size:22px">${copy.heading}</h1>
          </div>
          <div style="padding:28px;text-align:center">
            <p style="margin:0 0 18px;color:#59665e;font-size:15px;line-height:1.8">${copy.intro}</p>
            <div style="direction:ltr;letter-spacing:10px;font-size:32px;font-weight:700;color:#173d35;background:#f5f0e6;border:1px solid #e2c58d;border-radius:14px;padding:18px 10px">${otp}</div>
            <p style="margin:18px 0 0;color:#748078;font-size:13px">${expiryNotice}</p>
          </div>
        </div>
      </div>
    `,
  };
}
