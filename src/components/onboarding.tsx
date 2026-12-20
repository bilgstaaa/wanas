"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type FormEvent,
} from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  LockKeyhole,
  Languages,
  Moon,
  ShieldCheck,
  Sparkles,
  Sun,
  UserRound,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useLocale } from "@/components/locale-provider";
import {
  ONBOARDING_AGE_RANGES,
  ONBOARDING_USERNAME_PATTERN,
  readOnboardingDraft,
  saveOnboardingDraft,
  type OnboardingDraft,
  type OnboardingProfile,
} from "@/lib/onboarding";
import {
  getBrowserMatchCountry,
  isMatchCountry,
  readMatchCountry,
  saveMatchCountry,
  type MatchCountry,
} from "@/lib/match-preferences";
import { useTheme } from "./theme-provider";
import CountryPicker from "./country-picker";
import LocaleSwitcher from "./locale-switcher";
import styles from "./onboarding.module.css";

type OnboardingProps = {
  onComplete: (profile: OnboardingProfile, profileSaved: boolean) => void;
  onRegisterProfile: (
    profile: OnboardingProfile,
  ) => Promise<"saved" | "username-taken" | "failed">;
  initialCountry: MatchCountry | null;
};

const subscribeToHydration = () => () => {};
const getClientSnapshot = () => true;
const getServerSnapshot = () => false;

export default function Onboarding({
  onComplete,
  onRegisterProfile,
  initialCountry,
}: OnboardingProps) {
  const isHydrated = useSyncExternalStore(
    subscribeToHydration,
    getClientSnapshot,
    getServerSnapshot,
  );
  const draft = isHydrated ? readOnboardingDraft() : null;
  const country = isHydrated
    ? readMatchCountry() ?? getBrowserMatchCountry() ?? initialCountry ?? ""
    : initialCountry ?? "";

  return (
    <OnboardingFlow
      key={isHydrated ? "hydrated" : "server"}
      onComplete={onComplete}
      onRegisterProfile={onRegisterProfile}
      draft={draft}
      initialCountry={country}
      persistDraft={isHydrated}
    />
  );
}

function OnboardingFlow({
  onComplete,
  onRegisterProfile,
  draft,
  initialCountry,
  persistDraft,
}: OnboardingProps & {
  draft: OnboardingDraft | null;
  initialCountry: MatchCountry;
  persistDraft: boolean;
}) {
  const { locale, path, t } = useLocale();
  const { theme, setTheme } = useTheme();
  const [step, setStep] = useState(draft?.step ?? 0);
  const [gender, setGender] = useState<OnboardingProfile["gender"] | null>(
    draft?.gender ?? null,
  );
  const [age, setAge] = useState<OnboardingProfile["age"] | null>(
    draft?.age ?? null,
  );
  const [showName, setShowName] = useState<boolean | null>(
    draft?.showName ?? null,
  );
  const [nameDetails, setNameDetails] = useState(draft?.nameDetails ?? false);
  const [displayName, setDisplayName] = useState(draft?.displayName ?? "");
  const [username, setUsername] = useState(draft?.username ?? "");
  const [termsAccepted, setTermsAccepted] = useState(
    draft?.termsAccepted ?? false,
  );
  const [country, setCountry] = useState<MatchCountry>(initialCountry);
  const [validationMessage, setValidationMessage] = useState("");
  const [cinematicIndex, setCinematicIndex] = useState(0);
  const [showWelcome, setShowWelcome] = useState(!draft);
  const [isWelcomeLeaving, setIsWelcomeLeaving] = useState(false);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const [isEntering, setIsEntering] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const cinematicRef = useRef<HTMLDivElement | null>(null);
  const displayNameRef = useRef<HTMLInputElement | null>(null);
  const usernameRef = useRef<HTMLInputElement | null>(null);
  const transitionTimer = useRef<number | null>(null);
  const entryTimer = useRef<number | null>(null);
  const welcomeTimer = useRef<number | null>(null);
  const transitionInProgress = useRef(false);
  const enteringRef = useRef(false);

  const normalizedUsername = username.trim().replace(/^@+/, "").toLowerCase();
  const numberFormatter = new Intl.NumberFormat(locale);

  useEffect(
    () => () => {
      if (transitionTimer.current !== null) {
        window.clearTimeout(transitionTimer.current);
      }
      if (entryTimer.current !== null) {
        window.clearTimeout(entryTimer.current);
      }
      if (welcomeTimer.current !== null) {
        window.clearTimeout(welcomeTimer.current);
      }
    },
    [],
  );

  const transitionPanel = useCallback((afterTransition: () => void) => {
    if (transitionInProgress.current) return;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      afterTransition();
      return;
    }

    transitionInProgress.current = true;
    setIsTransitioning(true);
    transitionTimer.current = window.setTimeout(() => {
      afterTransition();
      setIsTransitioning(false);
      transitionInProgress.current = false;
      transitionTimer.current = null;
    }, 320);
  }, []);
  const transitionTo = useCallback(
    (nextStep: number) => transitionPanel(() => setStep(nextStep)),
    [transitionPanel],
  );

  const complete = useCallback(async () => {
    if (enteringRef.current) return;

    if (!gender || age === null || showName === null || !termsAccepted) {
      if (!termsAccepted) {
        setValidationMessage(t("وافق على الشروط والخصوصية للمتابعة."));
      }
      return;
    }

    if (
      showName &&
      (displayName.trim().length < 2 ||
        displayName.trim().length > 40 ||
        !ONBOARDING_USERNAME_PATTERN.test(normalizedUsername))
    ) {
      setValidationMessage(t("أكمل الاسم الظاهر واليوزر بصيغة صحيحة."));
      return;
    }

    const profile: OnboardingProfile = {
      version: 1,
      completed: true,
      gender,
      age,
      showName,
      displayName: showName ? displayName.trim() : null,
      username: showName ? normalizedUsername : null,
      termsAcceptedAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
    };

    enteringRef.current = true;
    setIsSubmitting(true);
    const registrationResult = await onRegisterProfile(profile);
    if (registrationResult === "username-taken") {
      enteringRef.current = false;
      setIsSubmitting(false);
      setValidationMessage(
        t("اليوزر ده مستخدم بالفعل، جرّب اسمًا تانيًا."),
      );
      usernameRef.current?.focus();
      return;
    }
    if (showName && registrationResult !== "saved") {
      enteringRef.current = false;
      setIsSubmitting(false);
      setValidationMessage(
        t("تعذّر تسجيل اليوزر الآن. تحقق من اتصالك وحاول مجددًا."),
      );
      return;
    }

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      onComplete(profile, registrationResult === "saved");
      return;
    }

    setIsSubmitting(false);
    setIsEntering(true);
    entryTimer.current = window.setTimeout(() => {
      entryTimer.current = null;
      onComplete(profile, registrationResult === "saved");
    }, 1450);
  }, [
    age,
    displayName,
    gender,
    normalizedUsername,
    onComplete,
    onRegisterProfile,
    showName,
    t,
    termsAccepted,
  ]);

  useEffect(() => {
    if (!persistDraft) return;

    saveOnboardingDraft({
      version: 1,
      step,
      gender,
      age,
      showName,
      nameDetails,
      displayName,
      username,
      termsAccepted,
    });
  }, [
    age,
    displayName,
    gender,
    nameDetails,
    persistDraft,
    showName,
    step,
    termsAccepted,
    username,
  ]);

  useEffect(() => {
    if (step === 4) {
      cinematicRef.current?.focus();
    } else {
      headingRef.current?.focus();
    }
  }, [step]);

  useEffect(() => {
    if (!showWelcome) {
      headingRef.current?.focus();
    }
  }, [showWelcome]);

  useEffect(() => {
    if (step === 3 && showName && nameDetails) {
      displayNameRef.current?.focus();
    }
  }, [nameDetails, showName, step]);

  useEffect(() => {
    if (step !== 4) return;

    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      const revealFinalMessage = window.setTimeout(
        () => setCinematicIndex(2),
        0,
      );
      return () => window.clearTimeout(revealFinalMessage);
    }

    const firstMessage = window.setTimeout(
      () => setCinematicIndex(1),
      1500,
    );
    const finalMessage = window.setTimeout(
      () => setCinematicIndex(2),
      3000,
    );
    return () => {
      window.clearTimeout(firstMessage);
      window.clearTimeout(finalMessage);
    };
  }, [step]);

  const continueStep = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setValidationMessage("");

    if (step === 3) {
      if (showName === null) {
        setValidationMessage(t("اختر نعم أو متابعة كضيف."));
        return;
      }

      if (
        showName &&
        !nameDetails
      ) {
        transitionPanel(() => setNameDetails(true));
        return;
      }

      if (
        showName &&
        (displayName.trim().length < 2 ||
          displayName.trim().length > 40 ||
          !ONBOARDING_USERNAME_PATTERN.test(normalizedUsername))
      ) {
        setValidationMessage(t("أكمل الاسم الظاهر واليوزر بصيغة صحيحة."));
        return;
      }
    }

    if (step === 3) {
      setCinematicIndex(0);
      setValidationMessage("");
    }
    transitionTo(step + 1);
  };

  const goBack = () => {
    if (transitionInProgress.current || isSubmitting) return;
    setValidationMessage("");
    if (step === 4) {
      transitionTo(3);
      return;
    }
    if (step === 3 && nameDetails) {
      transitionPanel(() => {
        setNameDetails(false);
        setShowName(null);
      });
      return;
    }
    setStep((current) => Math.max(0, current - 1));
  };

  const currentStepTitle = nameDetails && step === 3
    ? "أدخل الاسم الذي تريد مشاركته"
    : [
    "اختيار اللغة والدولة",
    "كيف نبدأ تعارفنا؟",
    "ما الفئة العمرية الأقرب إليك؟",
    "هل تريد إظهار اسمك؟",
    "الخصوصية والحماية",
  ][step];

  const dismissWelcome = () => {
    if (isWelcomeLeaving) return;
    if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) {
      setShowWelcome(false);
      return;
    }

    setIsWelcomeLeaving(true);
    welcomeTimer.current = window.setTimeout(() => {
      setShowWelcome(false);
      welcomeTimer.current = null;
    }, 420);
  };

  return (
    <main
      className={`${styles.screen} ${
        showWelcome ? styles.welcomeScreen : ""
      } ${isEntering ? styles.screenEntering : ""}`}
      dir={locale === "ar" ? "rtl" : "ltr"}
      lang={locale}
      aria-label={t("الشاشة الافتتاحية")}
      aria-busy={isEntering || undefined}
    >
      <div className={styles.ambientGlow} aria-hidden="true" />
      {showWelcome ? (
        <section
          className={`${styles.welcomeStage} ${
            isWelcomeLeaving ? styles.welcomeLeaving : ""
          }`}
          aria-labelledby="welcome-title"
        >
          <div className={styles.welcomeOrbit} aria-hidden="true" />
          <button
            className={styles.welcomeSkip}
            type="button"
            onClick={dismissWelcome}
            disabled={isWelcomeLeaving}
          >
            {t("تخطي")}
          </button>
          <div className={styles.welcomeContent}>
            <div className={styles.welcomeBrand} aria-label="وَنَس WANAS">
              <span className={styles.welcomeWordmark}>
                <strong>وَنَس</strong>
                <span>WANAS</span>
              </span>
              <span className={styles.welcomeLogoMark}>
                <Sparkles size={25} aria-hidden="true" />
              </span>
            </div>
            <p className={styles.welcomeDescription}>
              {t(
                "مساحة هادئة تجمعك بأشخاص جدد.. بلا تعقيد، وبخصوصية كاملة",
              )}
            </p>
            <h1 className={styles.welcomeQuestion} id="welcome-title">
              {t("هل أنت جاهز للبدء؟")}
            </h1>
            <button
              className={`${styles.primaryButton} ${styles.welcomeStart}`}
              type="button"
              onClick={dismissWelcome}
              disabled={isWelcomeLeaving}
            >
              {t("نعم، لنبدأ")}
              <ArrowLeft
                size={17}
                className={styles.directionalArrow}
                aria-hidden="true"
              />
            </button>
          </div>
        </section>
      ) : (
      <>
      <div className={styles.shell}>
        <header className={styles.topBar}>
          <div className={styles.brand} aria-label="وَنَس WANAS">
            <span className={styles.brandMark}>
              <Sparkles size={18} aria-hidden="true" />
            </span>
            <span className={styles.brandText}>
              <strong>وَنَس</strong>
              <span>WANAS</span>
            </span>
          </div>
        </header>

        <section className={styles.card} aria-labelledby="onboarding-title">
          <div className={styles.progressHeader}>
            <span className={styles.progressLabel}>
              {t("الخطوة {current} من {total}")
                .replace("{current}", new Intl.NumberFormat(locale).format(step + 1))
                .replace("{total}", new Intl.NumberFormat(locale).format(5))}
            </span>
            <div
              className={styles.progressTrack}
              role="progressbar"
              aria-valuemin={1}
              aria-valuemax={5}
              aria-valuenow={step + 1}
              aria-label={t("تقدم الإعداد")}
            >
              <span
                className={styles.progressValue}
                style={{ width: `${((step + 1) / 5) * 100}%` }}
              />
            </div>
          </div>

          {step < 4 ? (
            <form noValidate onSubmit={continueStep}>
              <div
                className={`${styles.stepPanel} ${
                  step === 1 ? styles.genderStep : ""
                } ${isTransitioning ? styles.stepPanelExiting : ""}`}
                key={`${step}-${nameDetails ? "name" : "choice"}`}
              >
                <span className={styles.stepIcon} aria-hidden="true">
                  {step === 0 ? (
                    <Languages size={23} />
                  ) : step === 1 ? (
                    <UserRound size={23} />
                  ) : step === 2 ? (
                    <Sparkles size={23} />
                  ) : step === 3 ? (
                    showName ? (
                      <Eye size={23} />
                    ) : (
                      <EyeOff size={23} />
                    )
                  ) : (
                    <ShieldCheck size={23} />
                  )}
                </span>
                <h1
                  id="onboarding-title"
                  className={styles.title}
                  ref={headingRef}
                  tabIndex={-1}
                >
                  {t(currentStepTitle)}
                </h1>
                <p className={styles.description}>
                  {t(
                    [
                      "اختر لغة الواجهة والدولة التي تفضّلها للمحادثة.",
                      "اختياراتك تساعدنا على تقديم بداية مريحة، ولا نرسل النوع أو العمر للطرف الآخر.",
                      "اختر الشريحة الأقرب لعمرك. تُحفظ ضمن ملفك ولا تُشارك مع الطرف الآخر.",
                      nameDetails
                        ? "أدخل الاسم الظاهر واليوزر اللذين ترغب بمشاركتهما."
                        : "يمكنك اختيار اسم عرض، أو الدخول كضيف. الاسم واليوزر اختياريان.",
                    ][step],
                  )}
                </p>

                {step === 0 && (
                  <div className={styles.localeCountryFields}>
                    <LocaleSwitcher compact />
                    <div className={styles.field}>
                      <span
                        id="onboarding-country-label"
                        className={styles.fieldLabel}
                      >
                        {t("الدولة")}
                      </span>
                      <CountryPicker
                        id="onboarding-country"
                        labelledBy="onboarding-country-label"
                        value={country}
                        onChange={(nextCountry) => {
                          if (!isMatchCountry(nextCountry)) {
                            console.error(
                              "Could not save an unsupported country preference",
                            );
                            return;
                          }

                          setCountry(nextCountry);
                          saveMatchCountry(nextCountry);
                        }}
                      />
                    </div>
                  </div>
                )}

                {step === 1 && (
                  <fieldset
                    className={`${styles.choices} ${styles.genderChoices}`}
                  >
                    <legend className={styles.fieldLabel}>
                      {t("اختر النوع")}
                    </legend>
                    {(
                      [
                        ["boy", "ولد"],
                        ["girl", "بنت"],
                      ] as const
                    ).map(([value, label]) => (
                      <label
                        key={value}
                        className={`${styles.genderChoice} ${
                          gender === value ? styles.genderChoiceSelected : ""
                        }`}
                      >
                        <input
                          type="radio"
                          name="gender"
                          value={value}
                          checked={gender === value}
                          disabled={isTransitioning}
                          onChange={() => {
                            setGender(value);
                            setValidationMessage("");
                            transitionTo(2);
                          }}
                        />
                        {value === "boy" ? (
                          <svg
                            className={styles.avatarArt}
                            viewBox="0 0 96 112"
                            aria-hidden="true"
                          >
                            <circle
                              className={styles.avatarBackdrop}
                              cx="48"
                              cy="56"
                              r="43"
                            />
                            <path
                              className={styles.avatarGarment}
                              d="M25 98V86c0-15 10-25 23-25s23 10 23 25v12H25Z"
                            />
                            <path
                              className={styles.avatarTrim}
                              d="m42 64 6 9 6-9M48 74v24"
                            />
                            <path
                              className={styles.avatarSkin}
                              d="M34 38c0-14 6-22 14-22s14 8 14 22-6 23-14 23-14-9-14-23Z"
                            />
                            <path
                              className={styles.avatarHeadwear}
                              d="M29 36c1-17 9-27 19-27s18 10 19 27l-7-5-5 4-7-5-7 5-6-4-6 5Z"
                            />
                            <path
                              className={styles.avatarAgal}
                              d="M32 29c4-3 9-5 16-5s12 2 16 5"
                            />
                          </svg>
                        ) : (
                          <svg
                            className={styles.avatarArt}
                            viewBox="0 0 96 112"
                            aria-hidden="true"
                          >
                            <circle
                              className={styles.avatarBackdrop}
                              cx="48"
                              cy="56"
                              r="43"
                            />
                            <path
                              className={styles.avatarGarment}
                              d="M23 98V87c0-15 11-25 25-25s25 10 25 25v11H23Z"
                            />
                            <path
                              className={styles.avatarTrim}
                              d="m42 66 6 8 6-8"
                            />
                            <path
                              className={styles.avatarSkin}
                              d="M35 39c0-14 5-21 13-21s13 7 13 21-5 21-13 21-13-7-13-21Z"
                            />
                            <path
                              className={styles.avatarHeadwear}
                              d="M30 43c0-22 7-34 18-34s18 12 18 34l-7 12-3-15-8 5-8-5-3 15-7-12Z"
                            />
                            <path
                              className={styles.avatarAgal}
                              d="M31 43c5-5 10-7 17-7s12 2 17 7"
                            />
                          </svg>
                        )}
                        <span className={styles.genderChoiceLabel}>
                          {t(label)}
                        </span>
                        {gender === value && (
                          <Check
                            className={styles.genderChoiceCheck}
                            size={18}
                            aria-hidden="true"
                          />
                        )}
                      </label>
                    ))}
                  </fieldset>
                )}

                {step === 2 && (
                  <fieldset className={styles.ageFieldset}>
                    <legend className={styles.fieldLabel}>
                      {t("اختر الفئة العمرية")}
                    </legend>
                    <div className={styles.ageChoices}>
                      {ONBOARDING_AGE_RANGES.map((range) => (
                        <button
                          key={range.value}
                          className={`${styles.ageChoice} ${
                            age === range.value ? styles.ageChoiceSelected : ""
                          }`}
                          dir="ltr"
                          type="button"
                          aria-pressed={age === range.value}
                          disabled={isTransitioning}
                          onClick={() => {
                            setAge(range.value);
                            setValidationMessage("");
                            transitionTo(3);
                          }}
                        >
                          {numberFormatter.format(range.minimum)}
                          {"–"}
                          {numberFormatter.format(range.maximum)}
                        </button>
                      ))}
                    </div>
                    <span className={styles.fieldHint}>
                      {t("تُحفظ الفئة العمرية في ملفك ولا تُرسل للطرف الآخر.")}
                    </span>
                  </fieldset>
                )}

                {step === 3 && !nameDetails && (
                  <>
                    <fieldset className={styles.choices}>
                      <legend className={styles.fieldLabel}>
                        {t("اختيارك")}
                      </legend>
                      <label
                        className={`${styles.choice} ${
                          showName === true ? styles.choiceSelected : ""
                        }`}
                      >
                        <input
                          type="radio"
                          name="show-name"
                          checked={showName === true}
                          disabled={isTransitioning}
                          onChange={() => {
                            setShowName(true);
                            setValidationMessage("");
                            transitionPanel(() => setNameDetails(true));
                          }}
                        />
                        <span className={styles.choiceText}>
                          <strong>{t("نعم، أريد اسم عرض")}</strong>
                          <small>
                            {t("يظهر للطرف الآخر في المحادثة الحالية فقط.")}
                          </small>
                        </span>
                        {showName === true && (
                          <Check
                            className={styles.choiceCheck}
                            size={18}
                            aria-hidden="true"
                          />
                        )}
                      </label>
                      <label
                        className={`${styles.choice} ${
                          showName === false ? styles.choiceSelected : ""
                        }`}
                      >
                        <input
                          type="radio"
                          name="show-name"
                          checked={showName === false}
                          disabled={isTransitioning}
                          onChange={() => {
                            setShowName(false);
                            setValidationMessage("");
                            setCinematicIndex(0);
                            transitionTo(4);
                          }}
                        />
                        <span className={styles.choiceText}>
                          <strong>{t("لا، متابعة كضيف")}</strong>
                          <small>{t("لن نعرض اسمًا أو يوزر للطرف الآخر.")}</small>
                        </span>
                        {showName === false && (
                          <Check
                            className={styles.choiceCheck}
                            size={18}
                            aria-hidden="true"
                          />
                        )}
                      </label>
                    </fieldset>
                  </>
                )}

                {step === 3 && nameDetails && (
                  <div className={styles.nameFields}>
                    <label className={styles.field}>
                      <span className={styles.fieldLabel}>
                        {t("الاسم الظاهر")}
                      </span>
                      <input
                        autoComplete="nickname"
                        className={styles.textInput}
                        type="text"
                        minLength={2}
                        maxLength={40}
                        value={displayName}
                        ref={displayNameRef}
                        onChange={(event) =>
                          setDisplayName(event.target.value)
                        }
                        required
                      />
                    </label>
                    <label className={styles.field}>
                      <span className={styles.fieldLabel}>
                        {t("اسم المستخدم")}
                      </span>
                      <span className={styles.usernameField}>
                        <span aria-hidden="true">@</span>
                        <input
                          autoComplete="username"
                          autoCapitalize="none"
                          spellCheck={false}
                          dir="ltr"
                          type="text"
                          minLength={3}
                          maxLength={24}
                          pattern={ONBOARDING_USERNAME_PATTERN.source}
                          value={username}
                          ref={usernameRef}
                          onChange={(event) =>
                            setUsername(event.target.value.toLowerCase())
                          }
                          aria-describedby="username-note"
                          required
                        />
                      </span>
                      <span className={styles.fieldHint} id="username-note">
                        {t(
                          "3 إلى 24 حرفًا إنجليزيًا أو رقمًا أو شرطة سفلية فقط، من دون نقاط أو مسافات.",
                        )}
                      </span>
                    </label>
                    <p className={styles.privacyNote}>
                      <LockKeyhole size={15} aria-hidden="true" />
                      {t("لا نرسل الاسم واليوزر إلا عبر قناة الغرفة الخاصة.")}
                    </p>
                  </div>
                )}

              </div>

              {validationMessage && (
                <p className={styles.validationMessage} role="alert">
                  {validationMessage}
                </p>
              )}

              <div className={styles.actions}>
                {step > 0 && (
                  <button
                    className={styles.backButton}
                    type="button"
                    onClick={goBack}
                    disabled={isTransitioning || isEntering || isSubmitting}
                  >
                    <ArrowRight
                      size={17}
                      className={styles.directionalArrow}
                      aria-hidden="true"
                    />
                    {t("السابق")}
                  </button>
                )}
                {(step === 0 || (step === 3 && showName !== null)) && (
                  <button
                    className={styles.primaryButton}
                    type="submit"
                    disabled={isTransitioning || isSubmitting}
                  >
                    {t("متابعة")}
                    <ArrowLeft
                      size={17}
                      className={styles.directionalArrow}
                      aria-hidden="true"
                    />
                  </button>
                )}
              </div>
            </form>
          ) : (
            <div className={styles.cinematic} aria-live="polite">
              <span className={styles.finalIcon} aria-hidden="true">
                {cinematicIndex === 0 ? (
                  <Sparkles size={28} />
                ) : cinematicIndex === 1 ? (
                  <LockKeyhole size={28} />
                ) : (
                  <ShieldCheck size={28} />
                )}
              </span>
              <div
                className={styles.cinematicMessage}
                key={cinematicIndex}
                ref={cinematicRef}
                tabIndex={-1}
              >
                <h1 id="onboarding-title" className={styles.title}>
                  {t(
                    [
                      "أنت تختار ما تشاركه",
                      "اتصال آمن أثناء انتقال البيانات",
                      "الرسائل غير عامة",
                    ][cinematicIndex],
                  )}
                </h1>
                <p className={styles.description}>
                  {t(
                    [
                      "نحفظ النوع والفئة العمرية في ملف الزائر ولا نعرضهما للطرف الآخر. لا نعرض الاسم إلا إذا اخترت ذلك.",
                      "إذا اتصلت بالموقع عبر HTTPS، يُشفّر النقل؛ لا يدعم وَنَس حاليًا التشفير من طرف إلى طرف.",
                      "تُحفظ الرسائل على الخدمة وتخضع لضوابط الوصول وسياسة الخصوصية.",
                    ][cinematicIndex],
                  )}
                </p>
              </div>
              <div className={styles.cinematicDots} aria-hidden="true">
                {[0, 1, 2].map((index) => (
                  <span
                    key={index}
                    className={
                      index === cinematicIndex ? styles.cinematicDotActive : ""
                    }
                  />
                ))}
              </div>
              <div className={styles.finalOptions}>
                <h2 className={styles.finalOptionsTitle}>
                  {t("المظهر والخصوصية")}
                </h2>
                <p className={styles.finalOptionsDescription}>
                  {t("اختر الوضع الذي يناسبك، ثم راجع الخصوصية والحماية قبل الدخول.")}
                </p>
                <fieldset className={styles.themeChoices}>
                  <legend className={styles.fieldLabel}>
                    {t("اختر المظهر")}
                  </legend>
                  <div className={styles.themeChoiceList}>
                    <label
                      className={`${styles.themeChoice} ${
                        theme === "light" ? styles.themeChoiceSelected : ""
                      }`}
                    >
                      <input
                        type="radio"
                        name="onboarding-theme"
                        value="light"
                        checked={theme === "light"}
                        onChange={() => setTheme("light")}
                      />
                      <Sun size={19} aria-hidden="true" />
                      <span>{t("نهاري")}</span>
                    </label>
                    <label
                      className={`${styles.themeChoice} ${
                        theme === "dark" ? styles.themeChoiceSelected : ""
                      }`}
                    >
                      <input
                        type="radio"
                        name="onboarding-theme"
                        value="dark"
                        checked={theme === "dark"}
                        onChange={() => setTheme("dark")}
                      />
                      <Moon size={19} aria-hidden="true" />
                      <span>{t("ليلي")}</span>
                    </label>
                  </div>
                </fieldset>
                <div className={styles.termsBlock}>
                  <p className={styles.privacyNote}>
                    <LockKeyhole size={15} aria-hidden="true" />
                    {t("راجع الخصوصية والحماية، وتذكّر أنك تتحكم بما تشاركه.")}
                  </p>
                  <label className={styles.agreement}>
                    <input
                      type="checkbox"
                      checked={termsAccepted}
                      onChange={(event) =>
                        setTermsAccepted(event.target.checked)
                      }
                    />
                    <span>
                      {t("أوافق على شروط الاستخدام وسياسة الخصوصية.")}
                    </span>
                  </label>
                  <div className={styles.policyLinks}>
                    <Link href={path("/terms")} target="_blank">
                      {t("شروط الاستخدام")}
                    </Link>
                    <Link href={path("/privacy")} target="_blank">
                      {t("سياسة الخصوصية")}
                    </Link>
                  </div>
                </div>
              </div>
              {validationMessage && (
                <p className={styles.validationMessage} role="alert">
                  {validationMessage}
                </p>
              )}
              <div className={styles.finalActions}>
                <button
                  className={styles.backButton}
                  type="button"
                  onClick={goBack}
                  disabled={isTransitioning}
                >
                  <ArrowRight
                    size={17}
                    className={styles.directionalArrow}
                    aria-hidden="true"
                  />
                  {t("السابق")}
                </button>
                {cinematicIndex === 2 && (
                  <button
                    className={styles.primaryButton}
                    type="button"
                    onClick={complete}
                    disabled={isEntering || isSubmitting}
                  >
                    {isSubmitting
                      ? t("جارٍ التأكد من توفر اليوزر...")
                      : t("ابدأ الآن")}
                    <ArrowLeft
                      size={17}
                      className={styles.directionalArrow}
                      aria-hidden="true"
                    />
                  </button>
                )}
              </div>
            </div>
          )}
        </section>

        <p className={styles.footerNote}>
          <ShieldCheck size={15} aria-hidden="true" />
          {t("مساحة آمنة تبدأ بحدود واضحة.")}
        </p>
      </div>
      {isEntering && (
        <div className={styles.entryTransition} aria-hidden="true">
          <span className={styles.entryPortal} dir="rtl">
            <Image
              className={styles.entryLogoImage}
              src="/icon.svg"
              width={48}
              height={48}
              alt=""
            />
            <span className={styles.entryLogoText}>
              <strong>وَنَس</strong>
              <span>WANAS</span>
            </span>
          </span>
        </div>
      )}
      </>
      )}
    </main>
  );
}
