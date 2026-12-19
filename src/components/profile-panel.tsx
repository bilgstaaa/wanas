"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
  type MouseEvent,
} from "react";
import {
  BadgeCheck,
  Link2,
  LoaderCircle,
  LockKeyhole,
  Save,
  ShieldCheck,
  UserRound,
  X,
} from "lucide-react";
import { useLocale } from "@/components/locale-provider";
import {
  ONBOARDING_USERNAME_PATTERN,
  type OnboardingProfile,
} from "@/lib/onboarding";
import styles from "./profile-panel.module.css";

type ProfilePanelProps = {
  open: boolean;
  profile: OnboardingProfile | null;
  onClose: () => void;
  onSave: (profile: OnboardingProfile) => boolean;
  onRestartOnboarding: () => void;
};

function formatTermsDate(value: string, locale: string, fallback: string) {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return fallback;

  const dateLocale =
    locale === "ar" ? "ar-EG" : locale === "fr" ? "fr-FR" : "en-US";
  return date.toLocaleDateString(dateLocale, {
    day: "numeric",
    month: "long",
    year: "numeric",
  });
}

export default function ProfilePanel({
  open,
  profile,
  onClose,
  onSave,
  onRestartOnboarding,
}: ProfilePanelProps) {
  const { locale, t } = useLocale();
  const [displayName, setDisplayName] = useState(profile?.displayName ?? "");
  const [username, setUsername] = useState(profile?.username ?? "");
  const [showName, setShowName] = useState(profile?.showName ?? false);
  const [saving, setSaving] = useState(false);
  const [feedback, setFeedback] = useState<{
    message: string;
    kind: "error" | "success" | "warning";
  } | null>(null);
  const dialogRef = useRef<HTMLElement | null>(null);
  const closeButtonRef = useRef<HTMLButtonElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    closeButtonRef.current?.focus();

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        onClose();
        return;
      }

      if (event.key !== "Tab") return;
      const focusable = Array.from(
        dialogRef.current?.querySelectorAll<HTMLElement>(
          'button:not(:disabled), input:not(:disabled), [href], [tabindex]:not([tabindex="-1"])',
        ) ?? [],
      ).filter((element) => !element.closest("[hidden]"));
      if (!focusable.length) return;

      const first = focusable[0];
      const last = focusable[focusable.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }

    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.body.style.overflow = previousOverflow;
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [open, onClose]);

  const closeFromBackdrop = (event: MouseEvent<HTMLDivElement>) => {
    if (event.target === event.currentTarget) onClose();
  };

  const submitProfile = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      setFeedback(null);

      const normalizedName = displayName.trim();
      const normalizedUsername = username
        .trim()
        .replace(/^@+/, "")
        .toLowerCase();
      if (
        normalizedName.length < 2 ||
        normalizedName.length > 40 ||
        !ONBOARDING_USERNAME_PATTERN.test(normalizedUsername)
      ) {
        setFeedback({
          message: t("أدخل اسم عرض من حرفين إلى 40 حرفًا ويوزرًا صالحًا."),
          kind: "error",
        });
        return;
      }
      if (!profile) {
        setFeedback({
          message: t("لا توجد بيانات ملف محلية. أعد إكمال شاشة البداية أولًا."),
          kind: "error",
        });
        return;
      }
      if (!profile.visitorId) {
        setFeedback({
          message: t("تعذّر العثور على معرّف ملف الزائر. أعد إكمال شاشة البداية."),
          kind: "error",
        });
        return;
      }

      const updatedProfile: OnboardingProfile = {
        ...profile,
        displayName: normalizedName,
        username: normalizedUsername,
        showName,
      };
      setSaving(true);
      try {
        const response = await fetch("/api/onboarding", {
          method: "PATCH",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            visitorId: profile.visitorId,
            displayName: normalizedName,
            username: normalizedUsername,
            showName,
          }),
        });
        if (response.status === 409) {
          setFeedback({
            message: t("اسم المستخدم مستخدم بالفعل. اختر يوزرًا آخر."),
            kind: "error",
          });
          return;
        }
        if (!response.ok) {
          throw new Error("Profile update request failed.");
        }

        const localSaved = onSave(updatedProfile);
        setFeedback({
          message: localSaved
            ? t("تم حفظ تعديلات البروفايل.")
            : t("حُفظت التعديلات على الخادم، لكن تعذّر حفظها على هذا الجهاز."),
          kind: localSaved ? "success" : "warning",
        });
      } catch {
        const localSaved = onSave(updatedProfile);
        setFeedback(
          localSaved
            ? {
                message: t(
                  "حُفظت التعديلات محليًا، لكن تعذّرت مزامنتها. حاول مجددًا.",
                ),
                kind: "warning",
              }
            : {
                message: t("تعذّر حفظ التعديلات على الخادم أو هذا الجهاز."),
                kind: "error",
              },
        );
      } finally {
        setSaving(false);
      }
    },
    [displayName, onSave, profile, showName, t, username],
  );

  if (!open) return null;

  const genderLabel = profile
    ? t(profile.gender === "boy" ? "ولد" : "بنت")
    : t("غير متاح");
  const ageRangeLabel =
    profile && typeof profile.age === "string"
      ? profile.age.replace("-", "–")
      : t("غير متاح");

  return (
    <div
      className={styles.backdrop}
      onMouseDown={closeFromBackdrop}
      dir={locale === "ar" ? "rtl" : "ltr"}
    >
      <section
        ref={dialogRef}
        className={styles.panel}
        role="dialog"
        aria-modal="true"
        aria-labelledby="profile-panel-title"
        aria-describedby="profile-panel-description"
      >
        <header className={styles.header}>
          <div className={styles.headerIdentity}>
            <span className={styles.avatar}>
              <UserRound size={23} aria-hidden="true" />
            </span>
            <div className={styles.headerCopy}>
              <span className={styles.eyebrow}>{t("مساحتك في وَنَس")}</span>
              <h2 id="profile-panel-title">{t("بروفايل وَنَس")}</h2>
              <p id="profile-panel-description">
                {t("عدّل الاسم الظاهر وتحكم بما تشاركه في المحادثة.")}
              </p>
            </div>
          </div>
          <button
            ref={closeButtonRef}
            className={styles.closeButton}
            type="button"
            onClick={onClose}
            aria-label={t("إغلاق البروفايل")}
          >
            <X size={19} aria-hidden="true" />
          </button>
        </header>

        <div className={styles.content}>
          {!profile ? (
            <div className={styles.emptyState}>
              <UserRound size={25} aria-hidden="true" />
              <strong>{t("لم يكتمل ملف الزائر على هذا الجهاز.")}</strong>
              <p>{t("أكمل شاشة البداية لإنشاء ملفك وإضافة يوزر.")}</p>
              <button type="button" onClick={onRestartOnboarding}>
                {t("إكمال شاشة البداية")}
              </button>
            </div>
          ) : (
            <>
              <section className={styles.identityCard} aria-label={t("ملخص البروفايل")}>
                <div className={styles.identityTop}>
                  <span className={styles.identityAvatar}>
                    <UserRound size={21} aria-hidden="true" />
                  </span>
                  <div className={styles.identityCopy}>
                    <strong>{displayName.trim() || t("اسمك الظاهر")}</strong>
                    <span dir="ltr">
                      @{username.trim().replace(/^@+/, "") || t("أضف يوزر")}
                    </span>
                  </div>
                  {profile.username && (
                    <BadgeCheck
                      className={styles.verifiedIcon}
                      size={19}
                      aria-label={t("لديك يوزر مسجل")}
                    />
                  )}
                </div>
                <dl className={styles.profileFacts}>
                  <div>
                    <dt>{t("النوع")}</dt>
                    <dd>{genderLabel}</dd>
                  </div>
                  <div>
                    <dt>{t("الفئة العمرية")}</dt>
                    <dd dir="ltr">{ageRangeLabel}</dd>
                  </div>
                  <div>
                    <dt>{t("حالة إظهار الاسم")}</dt>
                    <dd>{profile.showName ? t("ظاهر للطرف الآخر") : t("مخفي")}</dd>
                  </div>
                  <div>
                    <dt>{t("الموافقة على الشروط")}</dt>
                    <dd>
                      {formatTermsDate(
                        profile.termsAcceptedAt,
                        locale,
                        t("تاريخ غير متاح"),
                      )}
                    </dd>
                  </div>
                </dl>
              </section>

              <form className={styles.form} onSubmit={submitProfile}>
                <div className={styles.sectionHeading}>
                  <span className={styles.sectionIcon}>
                    <LockKeyhole size={17} aria-hidden="true" />
                  </span>
                  <div>
                    <h3>{t("بيانات العرض")}</h3>
                    <p>{t("هذه البيانات لا تظهر للطرف الآخر إلا باختيارك.")}</p>
                  </div>
                </div>

                <label className={styles.field}>
                  <span>{t("الاسم الظاهر")}</span>
                  <input
                    autoComplete="nickname"
                    maxLength={40}
                    minLength={2}
                    value={displayName}
                    onChange={(event) => setDisplayName(event.target.value)}
                    required
                  />
                </label>

                <label className={styles.field}>
                  <span>{t("اسم المستخدم")}</span>
                  <span className={styles.usernameInput} dir="ltr">
                    <span aria-hidden="true">@</span>
                    <input
                      autoComplete="username"
                      autoCapitalize="none"
                      maxLength={24}
                      minLength={3}
                      pattern={ONBOARDING_USERNAME_PATTERN.source}
                      spellCheck={false}
                      value={username}
                      onChange={(event) =>
                        setUsername(
                          event.target.value.replace(/^@+/, "").toLowerCase(),
                        )
                      }
                      readOnly={Boolean(profile.username)}
                      required
                      aria-describedby="profile-username-help"
                    />
                  </span>
                  <small id="profile-username-help">
                    {profile.username
                      ? t("اسم المستخدم لا يمكن تغييره الآن.")
                      : t(
                          "3 إلى 24 حرفًا إنجليزيًا أو رقمًا أو شرطة سفلية فقط، من دون نقاط أو مسافات.",
                        )}
                  </small>
                </label>

                <label className={styles.visibilityToggle}>
                  <span className={styles.visibilityIcon}>
                    <ShieldCheck size={18} aria-hidden="true" />
                  </span>
                  <span className={styles.visibilityCopy}>
                    <strong>{t("إظهار الاسم واليوزر للطرف الآخر")}</strong>
                    <small>
                      {t("يظهر الاسم واليوزر في المحادثة الحالية فقط.")}
                    </small>
                  </span>
                  <input
                    type="checkbox"
                    checked={showName}
                    onChange={(event) => setShowName(event.target.checked)}
                    aria-label={t("إظهار الاسم واليوزر للطرف الآخر")}
                  />
                </label>

                {feedback && (
                  <p
                    className={`${styles.feedback} ${styles[feedback.kind]}`}
                    role={feedback.kind === "error" ? "alert" : "status"}
                  >
                    {feedback.message}
                  </p>
                )}

                <button
                  className={styles.saveButton}
                  type="submit"
                  disabled={saving}
                >
                  {saving ? (
                    <LoaderCircle
                      className={styles.spinner}
                      size={17}
                      aria-hidden="true"
                    />
                  ) : (
                    <Save size={17} aria-hidden="true" />
                  )}
                  {saving ? t("جارٍ الحفظ...") : t("حفظ التعديلات")}
                </button>
              </form>

              <section className={styles.linkedSection}>
                <div className={styles.sectionHeading}>
                  <span className={styles.sectionIcon}>
                    <Link2 size={17} aria-hidden="true" />
                  </span>
                  <div>
                    <h3>{t("الحسابات المرتبطة")}</h3>
                    <p>{t("خيارات تسجيل الدخول الاجتماعي قيد التجهيز.")}</p>
                  </div>
                </div>
                <div className={styles.providerList}>
                  <div className={styles.provider}>
                    <span className={styles.providerMark}>G</span>
                    <strong>Google</strong>
                    <span className={styles.comingSoon}>{t("قريبًا")}</span>
                  </div>
                  <div className={styles.provider}>
                    <span className={styles.providerMark}>f</span>
                    <strong>Facebook</strong>
                    <span className={styles.comingSoon}>{t("قريبًا")}</span>
                  </div>
                  <div className={styles.provider}>
                    <span className={styles.providerMark}>
                      GH
                    </span>
                    <strong>GitHub</strong>
                    <span className={styles.comingSoon}>{t("قريبًا")}</span>
                  </div>
                </div>
                <p className={styles.linkedNote}>
                  <ShieldCheck size={15} aria-hidden="true" />
                  {t("لم يتم تفعيل ربط الحسابات أو تسجيل الدخول بعد.")}
                </p>
              </section>
            </>
          )}
        </div>
      </section>
    </div>
  );
}
