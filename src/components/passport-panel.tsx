"use client";

import {
  useCallback,
  memo,
  useEffect,
  useMemo,
  useRef,
  useState,
  type KeyboardEvent as ReactKeyboardEvent,
  type MouseEvent,
} from "react";
import {
  BookMarked,
  Check,
  Globe,
  MapPin,
  MessageCircle,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  X,
} from "lucide-react";
import {
  getCurrentActivityStreak,
  type PassportData,
} from "@/lib/passport";
import { useLocale } from "@/components/locale-provider";
import type { Locale } from "@/lib/locale";
import styles from "./passport-panel.module.css";

type PassportTab = "stamps" | "achievements" | "account";

type PassportPanelProps = {
  open: boolean;
  data: PassportData;
  loaded: boolean;
  storageError: string | null;
  onClose: () => void;
  onReset: () => void;
};

function formatStampDate(
  value: string,
  locale: Locale,
  t: (source: string) => string,
): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return t("تاريخ غير متاح");

  const dateLocale =
    locale === "ar" ? "ar-EG" : locale === "fr" ? "fr-FR" : "en-US";
  return date.toLocaleDateString(dateLocale, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

function PassportPanel({
  open,
  data,
  loaded,
  storageError,
  onClose,
  onReset,
}: PassportPanelProps) {
  const { locale, t } = useLocale();
  const [activeTab, setActiveTab] = useState<PassportTab>("stamps");
  const [confirmReset, setConfirmReset] = useState(false);
  const [closing, setClosing] = useState(false);
  const closingRef = useRef(false);
  const dialogRef = useRef<HTMLElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);
  const closeTimeoutRef = useRef<number | null>(null);

  const requestClose = useCallback(() => {
    if (closingRef.current) return;

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (reducedMotion) {
      onClose();
      return;
    }

    closingRef.current = true;
    setClosing(true);
    closeTimeoutRef.current = window.setTimeout(() => {
      closeTimeoutRef.current = null;
      closingRef.current = false;
      setClosing(false);
      onClose();
    }, 180);
  }, [onClose]);

  useEffect(
    () => () => {
      if (closeTimeoutRef.current !== null) {
        window.clearTimeout(closeTimeoutRef.current);
      }
    },
    [],
  );

  useEffect(() => {
    if (!open) return;

    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        requestClose();
        return;
      }

      if (event.key !== "Tab") return;
      const focusableElements = Array.from(
        dialogRef.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled):not([tabindex="-1"]), [href], [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      ).filter((element) => !element.closest("[hidden]"));
      if (!focusableElements.length) return;

      const firstElement = focusableElements[0];
      const lastElement = focusableElements[focusableElements.length - 1];
      if (event.shiftKey && document.activeElement === firstElement) {
        event.preventDefault();
        lastElement.focus();
      } else if (!event.shiftKey && document.activeElement === lastElement) {
        event.preventDefault();
        firstElement.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, requestClose]);

  const conversationCount = data.conversations.length;
  const currentStreak = useMemo(
    () => (open ? getCurrentActivityStreak(data.activityDays) : 0),
    [data.activityDays, open],
  );
  const stamps = useMemo(
    () =>
      [...data.conversations].sort((first, second) =>
        second.firstMessageAt.localeCompare(first.firstMessageAt),
      ),
    [data.conversations],
  );
  const achievements = useMemo(
    () => [
      {
        title: "الختم الأول",
        description: "أرسل أو استقبل رسالة فعلية في محادثة.",
        progress: Math.min(conversationCount, 1),
        target: 1,
        unit: "محادثة",
        unavailable: false,
      },
      {
        title: "رفيق متمرس",
        description: "شارك في خمس محادثات حقيقية.",
        progress: Math.min(conversationCount, 5),
        target: 5,
        unit: "محادثات",
        unavailable: false,
      },
      {
        title: "أيام وَنَس",
        description: "حافظ على نشاط حقيقي لثلاثة أيام متتالية.",
        progress: Math.min(currentStreak, 3),
        target: 3,
        unit: "أيام",
        unavailable: false,
      },
      {
        title: "مسافر متمرس",
        description: "يتطلب أختام أماكن مؤكدة غير متوفرة حاليًا.",
        progress: 0,
        target: 5,
        unit: "أماكن",
        unavailable: true,
      },
      {
        title: "عابر الحدود",
        description: "يتطلب بلدًا مؤكدًا للطرف الآخر؛ لا نخمن الموقع.",
        progress: 0,
        target: 2,
        unit: "بلدان",
        unavailable: true,
      },
    ],
    [conversationCount, currentStreak],
  );

  if (!open) return null;

  const selectTab = (tab: PassportTab) => {
    setActiveTab(tab);
    setConfirmReset(false);
  };

  const closeFromBackdrop = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) requestClose();
  };

  const handleTabKeyDown = (
    event: ReactKeyboardEvent<HTMLButtonElement>,
    currentTab: PassportTab,
  ) => {
    if (
      event.key !== "ArrowLeft" &&
      event.key !== "ArrowRight" &&
      event.key !== "Home" &&
      event.key !== "End"
    ) {
      return;
    }

    event.preventDefault();
    const tabs: PassportTab[] = ["stamps", "achievements", "account"];
    const currentIndex = tabs.indexOf(currentTab);
    const forwardKey = locale === "ar" ? "ArrowLeft" : "ArrowRight";
    const nextIndex =
      event.key === "Home"
        ? 0
        : event.key === "End"
          ? tabs.length - 1
          : (currentIndex +
              (event.key === forwardKey ? 1 : tabs.length - 1)) %
            tabs.length;
    const nextTab = tabs[nextIndex];
    setActiveTab(nextTab);
    document.getElementById(`passport-tab-${nextTab}`)?.focus();
  };

  return (
    <div
      className={`${styles.backdrop} ${closing ? styles.backdropClosing : ""}`}
      onMouseDown={closeFromBackdrop}
      role="presentation"
    >
      <section
        ref={dialogRef}
        className={`${styles.dialog} ${closing ? styles.dialogClosing : ""}`}
        role="dialog"
        aria-modal="true"
        aria-labelledby="passport-title"
      >
        <header className={styles.header}>
          <div className={styles.headerCopy}>
            <span className={styles.passportEmblem}>
              <BookMarked size={21} />
            </span>
            <div>
              <span className={styles.eyebrow}>{t("مساحتك، على جهازك")}</span>
              <h2 id="passport-title">{t("جواز سفر وَنَس")}</h2>
              <p>{t("ذكريات لقاءات حقيقية، بلا حساب إضافي.")}</p>
            </div>
          </div>
          <button
            ref={closeButtonRef}
            className={styles.closeButton}
            type="button"
            onClick={requestClose}
            aria-label={t("إغلاق جواز سفر وَنَس")}
          >
            <X size={19} />
          </button>
        </header>

        <div className={styles.dialogContent}>
          <section className={styles.summary} aria-label={t("ملخص الجواز")}>
            <div className={styles.summaryHeading}>
              <Sparkles size={16} />
              <h3>{t("ملخص رحلتك")}</h3>
            </div>
            <div className={styles.metrics}>
              <article className={styles.metric}>
                <MapPin size={16} />
                <span>{t("الأماكن المختومة")}</span>
                <strong>—</strong>
                <small>{t("غير متاحة دون بلد مؤكد")}</small>
              </article>
              <article className={styles.metric}>
                <Globe size={16} />
                <span>{t("القارات")}</span>
                <strong>—</strong>
                <small>{t("لا نسجل موقع الطرف الآخر")}</small>
              </article>
              <article className={styles.metric}>
                <MessageCircle size={16} />
                <span>{t("المحادثات الحقيقية")}</span>
                <strong>{loaded ? conversationCount : "—"}</strong>
                <small>{t("بعد أول رسالة فعلية")}</small>
              </article>
              <article className={styles.metric}>
                <Sparkles size={16} />
                <span>{t("أيام متتالية")}</span>
                <strong>{loaded ? currentStreak : "—"}</strong>
                <small>{t("أيام فيها نشاط محادثة حقيقي")}</small>
              </article>
            </div>
          </section>

          <div className={styles.tabList} role="tablist" aria-label={t("أقسام الجواز")}>
            <button
              id="passport-tab-stamps"
              type="button"
              role="tab"
              aria-selected={activeTab === "stamps"}
              aria-controls="passport-panel-stamps"
              tabIndex={activeTab === "stamps" ? 0 : -1}
              className={activeTab === "stamps" ? styles.activeTab : ""}
              onKeyDown={(event) => handleTabKeyDown(event, "stamps")}
              onClick={() => selectTab("stamps")}
            >
              <MapPin size={15} />
              {t("الأختام")}
            </button>
            <button
              id="passport-tab-achievements"
              type="button"
              role="tab"
              aria-selected={activeTab === "achievements"}
              aria-controls="passport-panel-achievements"
              tabIndex={activeTab === "achievements" ? 0 : -1}
              className={activeTab === "achievements" ? styles.activeTab : ""}
              onKeyDown={(event) => handleTabKeyDown(event, "achievements")}
              onClick={() => selectTab("achievements")}
            >
              <Sparkles size={15} />
              {t("الإنجازات")}
            </button>
            <button
              id="passport-tab-account"
              type="button"
              role="tab"
              aria-selected={activeTab === "account"}
              aria-controls="passport-panel-account"
              tabIndex={activeTab === "account" ? 0 : -1}
              className={activeTab === "account" ? styles.activeTab : ""}
              onKeyDown={(event) => handleTabKeyDown(event, "account")}
              onClick={() => selectTab("account")}
            >
              <ShieldCheck size={15} />
              {t("الحساب")}
            </button>
          </div>

          {storageError && (
            <p className={styles.storageError} role="alert">
              <ShieldAlert size={16} />
              <span>{t(storageError)}</span>
            </p>
          )}

          <section
            id="passport-panel-stamps"
            className={styles.tabPanel}
            role="tabpanel"
            aria-labelledby="passport-tab-stamps"
            hidden={activeTab !== "stamps"}
          >
              <div className={styles.geographyNotice}>
                <Globe size={19} />
                <div>
                  <strong>{t("الأماكن والقارات غير متاحة")}</strong>
                  <p>{t("لا يحفظ وَنَس موقعك أو بلد الطرف الآخر. تفضيل البلد للمطابقة ليس موقعًا مؤكدًا، لذلك لا نضيف أختامًا جغرافية بالتخمين.")}</p>
                </div>
              </div>
              <h3 className={styles.subheading}>{t("أختام اللقاءات")}</h3>
              {!loaded ? (
                <p className={styles.emptyState}>{t("جارٍ تحميل بيانات الجواز...")}</p>
              ) : stamps.length === 0 ? (
                <div className={styles.emptyState}>
                  <MessageCircle size={22} />
                  <strong>{t("لا توجد أختام لقاءات بعد")}</strong>
                  <p>{t("سيظهر ختم بتاريخ اللقاء بعد تبادل أول رسالة فعلية.")}</p>
                </div>
              ) : (
                <ol className={styles.stampList}>
                  {stamps.map((stamp, index) => (
                    <li className={styles.stamp} key={stamp.roomId}>
                      <span className={styles.stampIcon}>
                        <Globe size={18} />
                      </span>
                      <div className={styles.stampDetails}>
                        <strong>
                          {t("ختم لقاء")} {String(stamps.length - index).padStart(2, "0")}
                        </strong>
                        <time dateTime={stamp.firstMessageAt}>
                          {formatStampDate(stamp.firstMessageAt, locale, t)}
                        </time>
                      </div>
                      <span className={styles.unknownPlace}>{t("المكان غير متاح")}</span>
                    </li>
                  ))}
                </ol>
              )}
          </section>

          <section
            id="passport-panel-achievements"
            className={styles.tabPanel}
            role="tabpanel"
            aria-labelledby="passport-tab-achievements"
            hidden={activeTab !== "achievements"}
          >
              <p className={styles.panelIntro}>
                {t("تُحتسب الإنجازات من محادثات ورسائل حقيقية فقط.")}
              </p>
              <div className={styles.achievementList}>
                {achievements.map((achievement) => {
                  const achieved =
                    !achievement.unavailable &&
                    achievement.progress >= achievement.target;
                  const progressPercent = achievement.unavailable
                    ? 0
                    : Math.round(
                        (achievement.progress / achievement.target) * 100,
                      );

                  return (
                    <article
                      className={styles.achievement}
                      key={achievement.title}
                    >
                      <div className={styles.achievementHeading}>
                        <span className={styles.achievementIcon}>
                          {achieved ? (
                            <Check size={16} />
                          ) : (
                            <Sparkles size={16} />
                          )}
                        </span>
                        <div>
                          <h3>{t(achievement.title)}</h3>
                          <p>{t(achievement.description)}</p>
                        </div>
                        <strong className={styles.achievementProgress}>
                          {achievement.unavailable
                            ? t("غير متاح")
                            : `${achievement.progress} / ${achievement.target}`}
                        </strong>
                      </div>
                      <div
                        className={`${styles.progressTrack} ${
                          achievement.unavailable ? styles.progressUnavailable : ""
                        }`}
                        role={achievement.unavailable ? undefined : "progressbar"}
                        aria-label={
                          achievement.unavailable
                            ? undefined
                            : `${t("تقدم")} ${t(achievement.title)}`
                        }
                        aria-valuemin={achievement.unavailable ? undefined : 0}
                        aria-valuemax={
                          achievement.unavailable
                            ? undefined
                            : achievement.target
                        }
                        aria-valuenow={
                          achievement.unavailable
                            ? undefined
                            : achievement.progress
                        }
                      >
                        {!achievement.unavailable && (
                          <span
                            style={{
                              transform: `scaleX(${progressPercent / 100})`,
                            }}
                          />
                        )}
                      </div>
                      <small className={styles.achievementUnit}>
                        {achievement.unavailable
                          ? t("بانتظار بيانات جغرافية مؤكدة")
                          : achieved
                            ? t("تم الإنجاز")
                            : t(achievement.unit)}
                      </small>
                    </article>
                  );
                })}
              </div>
          </section>

          <section
            id="passport-panel-account"
            className={styles.tabPanel}
            role="tabpanel"
            aria-labelledby="passport-tab-account"
            hidden={activeTab !== "account"}
          >
              <div className={styles.accountNotice}>
                <ShieldCheck size={20} />
                <div>
                  <h3>{t("محفوظ على هذا الجهاز فقط")}</h3>
                  <p>{t("لا تحتاج إلى إنشاء حساب. نخزن محليًا معرّف الغرفة التقني وتاريخ أول رسالة وأيام النشاط لمنع تكرار الأختام. لا نخزن نص الرسائل أو بيانات الطرف الآخر أو الموقع.")}</p>
                </div>
              </div>
              <div className={styles.accountNotice}>
                <MapPin size={19} />
                <div>
                  <h3>{t("لا نتتبع موقعك")}</h3>
                  <p>{t("لا نستخدم GPS أو خدمة تحديد مواقع. لذلك تبقى الأختام الجغرافية والقارات غير متاحة.")}</p>
                </div>
              </div>
              <div className={styles.resetArea}>
                <h3>{t("إعادة ضبط بيانات الجواز")}</h3>
                <p>{t("يحذف هذا الإجراء تقدم الجواز المخزن على هذا المتصفح فقط، ولا يمس جلسة الضيف أو بيانات حسابك السحابية.")}</p>
                {!confirmReset ? (
                  <button
                    type="button"
                    className={styles.resetButton}
                    onClick={() => setConfirmReset(true)}
                  >
                    <X size={15} />
                    {t("إعادة ضبط بياناتي المحلية")}
                  </button>
                ) : (
                  <div className={styles.resetConfirmation} role="alert">
                    <strong>{t("هل تريد حذف كل أختام الجواز وتقدم الإنجازات؟")}</strong>
                    <p>{t("لا يمكن التراجع عن هذا الإجراء.")}</p>
                    <div>
                      <button
                        type="button"
                        className={styles.keepButton}
                        onClick={() => setConfirmReset(false)}
                      >
                        {t("احتفظ بها")}
                      </button>
                      <button
                        type="button"
                        className={styles.confirmResetButton}
                        onClick={() => {
                          onReset();
                          setConfirmReset(false);
                        }}
                      >
                        {t("نعم، أعد الضبط")}
                      </button>
                    </div>
                  </div>
                )}
              </div>
          </section>
        </div>
      </section>
    </div>
  );
}

export default memo(PassportPanel);
