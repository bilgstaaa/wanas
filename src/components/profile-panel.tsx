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
import type {
  AuthUser,
  Provider,
  UserIdentity,
} from "@supabase/supabase-js";
import { useLocale } from "@/components/locale-provider";
import { getSupabaseClient } from "@/lib/supabase";
import type { Locale } from "@/lib/locale";
import {
  getOnboardingUsernameError,
  ONBOARDING_USERNAME_PATTERN,
  type OnboardingProfile,
} from "@/lib/onboarding";
import styles from "./profile-panel.module.css";

const oauthProviders = [
  { provider: "google", label: "Google" },
  { provider: "github", label: "GitHub" },
] as const satisfies readonly { provider: Provider; label: string }[];

type OAuthProvider = (typeof oauthProviders)[number]["provider"];

type ProfilePanelProps = {
  open: boolean;
  profile: OnboardingProfile | null;
  usernameRequired: boolean;
  onClose: () => void;
  onSave: (profile: OnboardingProfile) => boolean;
  onUsernameRestored: () => void;
  onRestartOnboarding: () => void;
};

function ProviderLogo({ provider }: { provider: OAuthProvider }) {
  if (provider === "google") {
    return (
      <svg
        className={styles.googleLogo}
        viewBox="0 0 24 24"
        aria-hidden="true"
        focusable="false"
      >
        <path
          fill="currentColor"
          d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.09-1.93 3.28-4.77 3.28-8.09z"
        />
        <path
          fill="currentColor"
          d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
        />
        <path
          fill="currentColor"
          d="M5.84 14.1c-.22-.66-.35-1.36-.35-2.1s.13-1.44.35-2.1V7.06H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.94l3.66-2.84z"
        />
        <path
          fill="currentColor"
          d="M12 5.27c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 1.99 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.06l3.66 2.84c.87-2.6 3.3-4.63 6.16-4.63z"
        />
      </svg>
    );
  }

  return (
    <svg
      className={styles.githubLogo}
      viewBox="0 0 24 24"
      aria-hidden="true"
      focusable="false"
    >
      <path
        fill="currentColor"
        d="M12 .7a11.3 11.3 0 0 0-3.6 22c.6.1.8-.3.8-.6v-2.2c-3.3.7-4-1.4-4-1.4-.5-1.3-1.3-1.6-1.3-1.6-1.1-.8.1-.8.1-.8 1.2.1 1.8 1.2 1.8 1.2 1 .1.7 2.4 3.4 1.7.1-.8.4-1.3.7-1.6-2.6-.3-5.4-1.3-5.4-5.8 0-1.3.5-2.3 1.2-3.1-.1-.3-.5-1.5.1-3.1 0 0 1-.3 3.1 1.2a10.7 10.7 0 0 1 5.7 0c2.1-1.4 3.1-1.2 3.1-1.2.6 1.6.2 2.8.1 3.1.8.8 1.2 1.8 1.2 3.1 0 4.5-2.7 5.5-5.4 5.8.4.3.8 1 .8 2v3c0 .4.2.7.8.6A11.3 11.3 0 0 0 12 .7z"
      />
    </svg>
  );
}

function getOAuthErrorMessage(
  error: unknown,
  operation: "link" | "signIn" | "unlink",
  t: (source: string) => string,
) {
  const message =
    error instanceof Error ? error.message.toLowerCase() : "";
  const code =
    typeof error === "object" &&
    error !== null &&
    "code" in error &&
    typeof error.code === "string"
      ? error.code.toLowerCase()
      : "";

  if (
    operation === "link" &&
    (code === "manual_linking_disabled" ||
      message.includes("manual linking") ||
      message.includes("identity linking is disabled"))
  ) {
    return t(
      "ربط الحسابات غير مفعّل في إعدادات المنصة بعد. يُرجى تفعيل الربط اليدوي ثم المحاولة مجددًا.",
    );
  }

  if (
    code === "provider_disabled" ||
    message.includes("unsupported provider") ||
    message.includes("provider is not enabled") ||
    message.includes("provider disabled")
  ) {
    return t(
      "تسجيل الدخول بهذه الخدمة غير مفعّل أو غير مُعدّ بعد. جرّب لاحقًا أو اختر وسيلة أخرى.",
    );
  }

  if (
    operation === "unlink" &&
    (code === "single_identity_not_deletable" ||
      message.includes("last identity") ||
      message.includes("last sign-in method"))
  ) {
    return t("لا يمكن فك ربط وسيلة الدخول الوحيدة لحسابك.");
  }

  if (operation === "unlink") {
    return t("تعذّر فك ربط الحساب. تحقّق من الاتصال ثم أعد المحاولة.");
  }

  return t("تعذّر بدء تسجيل الدخول. تحقّق من الاتصال ثم أعد المحاولة.");
}

function LinkedAccounts({
  locale,
  t,
}: {
  locale: Locale;
  t: (source: string) => string;
}) {
  const [accountUser, setAccountUser] = useState<AuthUser | null>(null);
  const [accountStatus, setAccountStatus] = useState<
    "loading" | "ready" | "error"
  >("loading");
  const [providerBusy, setProviderBusy] = useState<OAuthProvider | null>(null);
  const [accountMessage, setAccountMessage] = useState<{
    message: string;
    kind: "error" | "success";
  } | null>(null);

  useEffect(() => {
    let active = true;
    let unsubscribe = () => {};

    void Promise.resolve()
      .then(() => {
        if (!active) return null;

        const client = getSupabaseClient();
        const {
          data: { subscription },
        } = client.auth.onAuthStateChange((_event, session) => {
          if (!active) return;
          setAccountUser(session?.user ?? null);
          setAccountStatus("ready");
        });
        unsubscribe = () => subscription.unsubscribe();
        return client.auth.getUser();
      })
      .then((result) => {
        if (!active || !result) return;
        if (result.error) throw result.error;
        setAccountUser(result.data.user);
        setAccountStatus("ready");
      })
      .catch(() => {
        if (!active) return;
        setAccountUser(null);
        setAccountStatus("error");
        setAccountMessage({
          message:
            "تعذّر تحميل حالة الحساب. أغلق النافذة وأعد فتحها للمحاولة مجددًا.",
          kind: "error",
        });
      });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  const startOAuth = async (provider: OAuthProvider) => {
    if (accountStatus !== "ready") return;

    const isSignIn = !accountUser || accountUser.is_anonymous === true;
    const redirectUrl = new URL(
      `/${locale}/auth/callback`,
      window.location.origin,
    );
    redirectUrl.searchParams.set(
      "next",
      `${window.location.pathname}${window.location.search}`,
    );
    setProviderBusy(provider);
    setAccountMessage(null);

    try {
      const client = getSupabaseClient();
      const response = isSignIn
        ? await client.auth.signInWithOAuth({
            provider,
            options: { redirectTo: redirectUrl.toString() },
          })
        : await client.auth.linkIdentity({
            provider,
            options: { redirectTo: redirectUrl.toString() },
          });
      if (response.error) throw response.error;
      if (!response.data.url) {
        throw new Error("Authentication redirect was not returned.");
      }
    } catch (error) {
      setAccountMessage({
        message: getOAuthErrorMessage(error, isSignIn ? "signIn" : "link", t),
        kind: "error",
      });
      setProviderBusy(null);
    }
  };

  const unlinkProvider = async (
    provider: OAuthProvider,
    identity: UserIdentity,
  ) => {
    setProviderBusy(provider);
    setAccountMessage(null);

    try {
      const { error } = await getSupabaseClient().auth.unlinkIdentity(identity);
      if (error) throw error;

      setAccountUser((currentUser) =>
        currentUser
          ? {
              ...currentUser,
              identities: currentUser.identities?.filter(
                (currentIdentity) =>
                  currentIdentity.identity_id !== identity.identity_id,
              ),
            }
          : currentUser,
      );
      setAccountMessage({
        message: "تم فك ربط الحساب بنجاح.",
        kind: "success",
      });
    } catch (error) {
      setAccountMessage({
        message: getOAuthErrorMessage(error, "unlink", t),
        kind: "error",
      });
    } finally {
      setProviderBusy(null);
    }
  };

  return (
    <section className={styles.linkedSection}>
      <div className={styles.sectionHeading}>
        <span className={styles.sectionIcon}>
          <Link2 size={17} aria-hidden="true" />
        </span>
        <div>
          <h3>{t("الحسابات المرتبطة")}</h3>
          <p>{t("اختر وسيلة لتسجيل الدخول أو ربطها بحسابك.")}</p>
        </div>
      </div>
      <div className={styles.providerList}>
        {oauthProviders.map(({ provider, label }) => {
          const identity = accountUser?.identities?.find(
            (item) => item.provider === provider,
          );
          const canUnlink =
            Boolean(identity) && (accountUser?.identities?.length ?? 0) > 1;

          return (
            <div className={styles.provider} key={provider}>
              <ProviderLogo provider={provider} />
              <strong>{label}</strong>
              {identity ? (
                <div className={styles.providerControls}>
                  <span className={styles.linkedBadge}>
                    <BadgeCheck size={14} aria-hidden="true" />
                    {t("مرتبط")}
                  </span>
                  {canUnlink && (
                    <button
                      className={`${styles.providerAction} ${styles.unlinkAction}`}
                      type="button"
                      disabled={providerBusy !== null}
                      onClick={() => void unlinkProvider(provider, identity)}
                    >
                      {providerBusy === provider ? (
                        <LoaderCircle
                          className={styles.spinner}
                          size={14}
                          aria-hidden="true"
                        />
                      ) : null}
                      {t("فك الربط")}
                    </button>
                  )}
                </div>
              ) : accountStatus === "loading" ? (
                <LoaderCircle
                  className={styles.spinner}
                  size={17}
                  aria-label={t("جارٍ تحميل حالة الحساب...")}
                />
              ) : (
                <button
                  className={styles.providerAction}
                  type="button"
                  disabled={accountStatus !== "ready" || providerBusy !== null}
                  onClick={() => void startOAuth(provider)}
                >
                  {providerBusy === provider ? (
                    <LoaderCircle
                      className={styles.spinner}
                      size={14}
                      aria-hidden="true"
                    />
                  ) : null}
                  {!accountUser || accountUser.is_anonymous === true
                    ? t("تسجيل الدخول")
                    : t("ربط الحساب")}
                </button>
              )}
            </div>
          );
        })}
      </div>
      {accountMessage && (
        <p
          className={`${styles.accountMessage} ${styles[accountMessage.kind]}`}
          role={accountMessage.kind === "error" ? "alert" : "status"}
        >
          {t(accountMessage.message)}
        </p>
      )}
      <p className={styles.linkedNote}>
        <ShieldCheck size={15} aria-hidden="true" />
        {t("تم تفعيل ربط الحسابات وتسجيل الدخول الاجتماعي بأمان.")}
      </p>
    </section>
  );
}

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
  usernameRequired,
  onClose,
  onSave,
  onUsernameRestored,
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
  const usernameInputRef = useRef<HTMLInputElement | null>(null);

  useEffect(() => {
    if (!open) return;
    const previousOverflow = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    if (usernameRequired) {
      usernameInputRef.current?.focus();
    } else {
      closeButtonRef.current?.focus();
    }

    function handleKeyDown(event: KeyboardEvent) {
      if (event.key === "Escape") {
        if (!usernameRequired) onClose();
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
  }, [open, onClose, usernameRequired]);

  const closeFromBackdrop = (event: MouseEvent<HTMLDivElement>) => {
    if (!usernameRequired && event.target === event.currentTarget) onClose();
  };

  const submitProfile = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      setFeedback(null);

      const normalizedName = displayName.trim();
      const normalizedUsername = username.toLowerCase();
      const usernameError = getOnboardingUsernameError(normalizedUsername);
      if (
        normalizedName.length < 2 ||
        normalizedName.length > 40 ||
        usernameError
      ) {
        setFeedback({
          message: usernameError
            ? t(usernameError)
            : t("أدخل اسم عرض من حرفين إلى 40 حرفًا ويوزرًا صالحًا."),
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
        usernameCleared: false,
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
        if (usernameRequired) onUsernameRestored();
      } catch {
        if (usernameRequired) {
          setFeedback({
            message: t(
              "تعذّر حفظ اسم المستخدم الجديد على الخادم. حاول مجددًا.",
            ),
            kind: "error",
          });
        } else {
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
        }
      } finally {
        setSaving(false);
      }
    },
    [
      displayName,
      onSave,
      onUsernameRestored,
      profile,
      showName,
      t,
      username,
      usernameRequired,
    ],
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
        aria-describedby={
          usernameRequired
            ? "profile-panel-description username-reset-notice"
            : "profile-panel-description"
        }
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
                {usernameRequired
                  ? t("يجب تعيين يوزر جديد لمتابعة استخدام وَنَس.")
                  : t("عدّل الاسم الظاهر وتحكم بما تشاركه في المحادثة.")}
              </p>
            </div>
          </div>
          {!usernameRequired && (
            <button
              ref={closeButtonRef}
              className={styles.closeButton}
              type="button"
              onClick={onClose}
              aria-label={t("إغلاق البروفايل")}
            >
              <X size={19} aria-hidden="true" />
            </button>
          )}
        </header>

        <div className={styles.content}>
          {usernameRequired && (
            <p
              id="username-reset-notice"
              className={`${styles.feedback} ${styles.warning}`}
              role="alert"
            >
              {t(
                "مسح مشرف وَنَس اسم المستخدم الخاص بك. أصبح اسمك السابق متاحًا للآخرين؛ عيّن يوزرًا جديدًا للمتابعة.",
              )}
            </p>
          )}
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
                      maxLength={20}
                      minLength={3}
                      pattern={ONBOARDING_USERNAME_PATTERN.source}
                      ref={usernameInputRef}
                      spellCheck={false}
                      value={username}
                      onChange={(event) =>
                        setUsername(event.target.value.toLowerCase())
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
                          "3 إلى 20 حرفًا: حروف إنجليزية صغيرة وأرقام وشرطة سفلية واحدة أو اثنتان بين الحروف، مع حرف إنجليزي واحد على الأقل.",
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

              <LinkedAccounts locale={locale} t={t} />
            </>
          )}
        </div>
      </section>
    </div>
  );
}
