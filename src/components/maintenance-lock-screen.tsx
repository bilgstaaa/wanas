"use client";

import { useEffect, useRef, useState } from "react";
import BrandMark from "@/components/brand-mark";
import type { Locale } from "@/lib/locale";
import styles from "./maintenance-lock-screen.module.css";

type ScreenLocale = "ar" | "en" | "fr";
type AnimationPhase = "enter" | "exit";

type MaintenanceLockScreenProps = {
  locale: Locale;
  maintenanceMessageAr: string;
  maintenanceMessageEn: string;
  maintenanceMessageFr: string;
  maintenanceEndsAt: string | null;
  checking?: boolean;
};

const SCREEN_LOCALES: ScreenLocale[] = ["ar", "en", "fr"];

const COPY: Record<
  ScreenLocale,
  {
    title: string;
    description: string;
    reason: string;
    countdown: string;
    days: string;
    hours: string;
    minutes: string;
    seconds: string;
    noDate: string;
    calculating: string;
    timePassed: string;
    checkingLabel: string;
    checkingTitle: string;
    checkingDescription: string;
  }
> = {
  ar: {
    title: "نعود إليك قريبًا",
    description: "نُجري بعض التحسينات لنمنحك تجربة وَنَس أفضل.",
    reason: "إشعار الصيانة",
    countdown: "الوقت المتوقع لعودة الخدمة",
    days: "يوم",
    hours: "ساعة",
    minutes: "دقيقة",
    seconds: "ثانية",
    noDate: "نعمل على تحسين الخدمة. سنعود إليك في أقرب وقت.",
    calculating: "جارٍ احتساب الوقت المتبقي…",
    timePassed: "انتهى الوقت المتوقع؛ الصيانة مستمرة.",
    checkingLabel: "لحظة من فضلك",
    checkingTitle: "نتحقق من حالة الخدمة",
    checkingDescription: "نؤكد أن وَنَس متاحة قبل المتابعة.",
  },
  en: {
    title: "We’ll be back soon",
    description: "We’re making a few improvements for a better WANAS experience.",
    reason: "Maintenance update",
    countdown: "Estimated time until we’re back",
    days: "days",
    hours: "hours",
    minutes: "minutes",
    seconds: "seconds",
    noDate: "We’re improving the service and will be back as soon as we can.",
    calculating: "Calculating the remaining time…",
    timePassed: "Estimate passed; maintenance continues.",
    checkingLabel: "One moment",
    checkingTitle: "Checking service status",
    checkingDescription: "We’re confirming WANAS is available before continuing.",
  },
  fr: {
    title: "Nous revenons bientôt",
    description: "Nous apportons quelques améliorations pour une meilleure expérience WANAS.",
    reason: "Information sur la maintenance",
    countdown: "Temps estimé avant notre retour",
    days: "jours",
    hours: "heures",
    minutes: "minutes",
    seconds: "secondes",
    noDate: "Nous améliorons le service et serons de retour dès que possible.",
    calculating: "Calcul du temps restant…",
    timePassed: "Délai dépassé ; maintenance en cours.",
    checkingLabel: "Un instant",
    checkingTitle: "Vérification du service",
    checkingDescription: "Nous vérifions que WANAS est disponible avant de continuer.",
  },
};

function getInitialLanguageIndex(locale: Locale) {
  const index = SCREEN_LOCALES.indexOf(locale);
  return index < 0 ? 0 : index;
}

function formatNumber(value: number, locale: ScreenLocale, pad = false) {
  return new Intl.NumberFormat(locale, {
    minimumIntegerDigits: pad ? 2 : 1,
    useGrouping: false,
  }).format(value);
}

export default function MaintenanceLockScreen({
  locale,
  maintenanceMessageAr,
  maintenanceMessageEn,
  maintenanceMessageFr,
  maintenanceEndsAt,
  checking = false,
}: MaintenanceLockScreenProps) {
  const [languageIndex, setLanguageIndex] = useState(() =>
    getInitialLanguageIndex(locale),
  );
  const [phase, setPhase] = useState<AnimationPhase>("enter");
  const [now, setNow] = useState<number | null>(null);
  const transitionTimeout = useRef<number | null>(null);
  const currentLocale = SCREEN_LOCALES[languageIndex] ?? "ar";
  const copy = COPY[currentLocale];
  const endsAt = maintenanceEndsAt ? Date.parse(maintenanceEndsAt) : NaN;
  const hasValidEndDate = Number.isFinite(endsAt);
  const remainingSeconds =
    now === null || !hasValidEndDate
      ? null
      : Math.max(0, Math.floor((endsAt - now) / 1000));
  const days =
    remainingSeconds === null ? 0 : Math.floor(remainingSeconds / 86_400);
  const hours =
    remainingSeconds === null ? 0 : Math.floor((remainingSeconds % 86_400) / 3_600);
  const minutes =
    remainingSeconds === null ? 0 : Math.floor((remainingSeconds % 3_600) / 60);
  const seconds = remainingSeconds === null ? 0 : remainingSeconds % 60;

  useEffect(() => {
    const countdownTimer = window.setInterval(() => setNow(Date.now()), 1_000);

    const rotateLanguage = () => {
      setPhase("exit");
      transitionTimeout.current = window.setTimeout(() => {
        setLanguageIndex((current) => (current + 1) % SCREEN_LOCALES.length);
        setPhase("enter");
      }, 280);
    };
    const languageTimer = window.setInterval(rotateLanguage, 5_000);

    return () => {
      window.clearInterval(countdownTimer);
      window.clearInterval(languageTimer);
      if (transitionTimeout.current !== null) {
        window.clearTimeout(transitionTimeout.current);
      }
    };
  }, []);

  const arabicMessage = maintenanceMessageAr.trim();
  const englishMessage = maintenanceMessageEn.trim();
  const frenchMessage = maintenanceMessageFr.trim();
  const customMessage =
    currentLocale === "ar"
      ? arabicMessage || englishMessage || frenchMessage
      : currentLocale === "fr"
        ? frenchMessage
        : englishMessage || frenchMessage || arabicMessage;
  const customMessageIsArabic =
    Boolean(arabicMessage) && customMessage === arabicMessage;
  const customMessageIsFrench =
    Boolean(frenchMessage) && customMessage === frenchMessage;

  useEffect(() => {
    const lockClass = "wanas-maintenance-screen-active";
    const root = document.documentElement;
    const body = document.body;
    const rootAlreadyLocked = root.classList.contains(lockClass);
    const bodyAlreadyLocked = body.classList.contains(lockClass);

    root.classList.add(lockClass);
    body.classList.add(lockClass);

    return () => {
      if (!rootAlreadyLocked) root.classList.remove(lockClass);
      if (!bodyAlreadyLocked) body.classList.remove(lockClass);
    };
  }, []);

  return (
    <main className={styles.screen}>
      <div className={styles.ambientGlow} aria-hidden="true" />
      <section className={styles.card} aria-labelledby="maintenance-title">
        <div className={styles.brand} dir="ltr">
          <span className={styles.brandMark}>
            <BrandMark size={31} />
          </span>
          <span className={styles.brandName}>وَنَس</span>
          <span className={styles.brandLatin}>WANAS</span>
        </div>

        <div
          className={styles.messageStage}
          lang={currentLocale}
          dir={currentLocale === "ar" ? "rtl" : "ltr"}
        >
          <div
            key={currentLocale}
            className={`${styles.message} ${phase === "exit" ? styles.messageExit : styles.messageEnter}`}
          >
            <p className={styles.eyebrow}>
              {checking ? copy.checkingLabel : copy.reason}
            </p>
            <h1 id="maintenance-title">
              {checking ? copy.checkingTitle : copy.title}
            </h1>
            <p className={styles.description}>
              {checking ? copy.checkingDescription : copy.description}
            </p>
          </div>
        </div>

        {!checking && customMessage && (
          <p
            className={styles.customMessage}
            lang={
              customMessageIsArabic
                ? "ar"
                : customMessageIsFrench
                  ? "fr"
                  : "en"
            }
            dir={customMessageIsArabic ? "rtl" : "ltr"}
          >
            {customMessage}
          </p>
        )}

        <div className={styles.countdownSection}>
          {checking ? (
            <span className={styles.checkingIndicator} aria-hidden="true" />
          ) : (
            <>
              <p
                className={styles.countdownLabel}
                lang={currentLocale}
                dir={currentLocale === "ar" ? "rtl" : "ltr"}
              >
                {copy.countdown}
              </p>
              {!hasValidEndDate ? (
                <p className={styles.fallback}>{copy.noDate}</p>
              ) : now === null ? (
                <p className={styles.fallback}>{copy.calculating}</p>
              ) : remainingSeconds === 0 ? (
                <p className={`${styles.fallback} ${styles.timePassed}`}>
                  {copy.timePassed}
                </p>
              ) : (
                <div className={styles.countdown} aria-live="off">
                  {[
                    [days, copy.days, false],
                    [hours, copy.hours, true],
                    [minutes, copy.minutes, true],
                    [seconds, copy.seconds, true],
                  ].map(([value, label, pad]) => (
                    <div className={styles.timeUnit} key={String(label)}>
                      <span className={styles.timeValue}>
                        {formatNumber(
                          Number(value),
                          currentLocale,
                          Boolean(pad),
                        )}
                      </span>
                      <span
                        className={styles.timeLabel}
                        lang={currentLocale}
                        dir={currentLocale === "ar" ? "rtl" : "ltr"}
                      >
                        {label}
                      </span>
                    </div>
                  ))}
                </div>
              )}
            </>
          )}
        </div>
        <p className={styles.footer}>وَنَس · WANAS</p>
      </section>
    </main>
  );
}
