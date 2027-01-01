"use client";

import { AlertCircle, RefreshCw, Video } from "lucide-react";
import { useCallback, useEffect, useState } from "react";
import ThemeToggle from "@/components/theme-toggle";
import VideoRoom from "@/components/video-room";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import type { Locale } from "@/lib/locale";
import styles from "./video-maintenance.module.css";

type VideoAvailability = {
  maintenance_enabled: boolean;
  maintenance_message: string;
  maintenance_eta: string | null;
};

const COPY = {
  ar: {
    title: "ونَس فيديو تحت الصيانة",
    description: "نعمل على تحسين تجربة اللقاءات. ستعود خدمة الفيديو قريبًا.",
    eta: "العودة المتوقعة",
    unknownEta: "سنعود إليكم في أقرب وقت.",
    retry: "إعادة المحاولة",
    checking: "جارٍ التحقق من حالة ونَس فيديو…",
    error: "تعذر التحقق من حالة الخدمة. أعد المحاولة قبل استخدام الفيديو.",
  },
  en: {
    title: "WANAS Video is under maintenance",
    description: "We’re improving your video experience. WANAS Video will be back soon.",
    eta: "Estimated return",
    unknownEta: "We’ll be back as soon as possible.",
    retry: "Try again",
    checking: "Checking WANAS Video availability…",
    error: "We couldn’t verify service status. Try again before using video.",
  },
  fr: {
    title: "WANAS Vidéo est en maintenance",
    description: "Nous améliorons votre expérience vidéo. WANAS Vidéo sera bientôt de retour.",
    eta: "Retour estimé",
    unknownEta: "Nous serons de retour dès que possible.",
    retry: "Réessayer",
    checking: "Vérification de la disponibilité de WANAS Vidéo…",
    error: "Impossible de vérifier l’état du service. Réessayez avant d’utiliser la vidéo.",
  },
} satisfies Record<Locale, Record<string, string>>;

export default function VideoPageClient({ locale }: { locale: Locale }) {
  const [availability, setAvailability] = useState<VideoAvailability | null>(
    null,
  );
  const [error, setError] = useState(false);
  const copy = COPY[locale];

  const refresh = useCallback(async () => {
    if (!isSupabaseConfigured()) {
      setError(true);
      return;
    }

    try {
      const { data, error: statusError } = await getSupabaseClient().rpc(
        "get_public_video_maintenance",
      );
      if (statusError) throw statusError;
      const status = data[0];
      if (!status) throw new Error("Video maintenance status returned no rows.");
      setAvailability(status);
      setError(false);
    } catch (statusError) {
      console.error("Could not verify WANAS Video availability", statusError);
      setError(true);
    }
  }, []);

  useEffect(() => {
    const initialLoad = window.setTimeout(() => void refresh(), 0);
    const timer = window.setInterval(() => void refresh(), 15_000);
    return () => {
      window.clearTimeout(initialLoad);
      window.clearInterval(timer);
    };
  }, [refresh]);

  if (availability && !availability.maintenance_enabled && !error) {
    return <VideoRoom locale={locale} />;
  }

  const eta = availability?.maintenance_eta
    ? new Date(availability.maintenance_eta)
    : null;
  const validEta = eta && Number.isFinite(eta.getTime()) ? eta : null;

  return (
    <main
      className={styles.page}
      dir={locale === "ar" ? "rtl" : "ltr"}
      lang={locale}
    >
      <section className={styles.card} aria-labelledby="video-maintenance-title">
        <div className={styles.top}>
          <div className={styles.brand} dir="ltr">
            <span className={styles.logo}>
              <Video aria-hidden="true" size={21} />
            </span>
            <strong>WANAS VIDEO</strong>
          </div>
          <ThemeToggle />
        </div>

        {!availability && !error ? (
          <div className={styles.message} role="status" aria-live="polite">
            <span className={styles.spinner} aria-hidden="true" />
            <p>{copy.checking}</p>
          </div>
        ) : error ? (
          <div className={styles.message} role="alert">
            <AlertCircle aria-hidden="true" size={32} />
            <h1 id="video-maintenance-title">{copy.error}</h1>
            <button type="button" className={styles.retry} onClick={() => void refresh()}>
              <RefreshCw aria-hidden="true" size={16} />
              {copy.retry}
            </button>
          </div>
        ) : (
          <div className={styles.message}>
            <span className={styles.statusIcon} aria-hidden="true">
              <Video size={28} />
            </span>
            <p className={styles.eyebrow}>WANAS VIDEO</p>
            <h1 id="video-maintenance-title">{copy.title}</h1>
            <p className={styles.description}>{copy.description}</p>
            {availability?.maintenance_message.trim() && (
              <p className={styles.notice} dir="auto">
                {availability?.maintenance_message}
              </p>
            )}
            <div className={styles.eta}>
              <strong>{copy.eta}</strong>
              <span>
                {validEta
                  ? new Intl.DateTimeFormat(locale, {
                      dateStyle: "medium",
                      timeStyle: "short",
                    }).format(validEta)
                  : copy.unknownEta}
              </span>
            </div>
          </div>
        )}
      </section>
    </main>
  );
}
