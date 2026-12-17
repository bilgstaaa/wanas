"use client";

import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import {
  ArrowLeft,
  ArrowRight,
  Check,
  Eye,
  EyeOff,
  LockKeyhole,
  ShieldCheck,
  Sparkles,
  UserRound,
} from "lucide-react";
import Link from "next/link";
import { useLocale } from "@/components/locale-provider";
import {
  ONBOARDING_AGE_RANGES,
  ONBOARDING_USERNAME_PATTERN,
  type OnboardingProfile,
} from "@/lib/onboarding";
import ThemeToggle from "./theme-toggle";
import styles from "./onboarding.module.css";

type OnboardingProps = {
  onComplete: (profile: OnboardingProfile) => void;
};

export default function Onboarding({ onComplete }: OnboardingProps) {
  const { locale, path, t } = useLocale();
  const [step, setStep] = useState(0);
  const [gender, setGender] = useState<OnboardingProfile["gender"] | null>(
    null,
  );
  const [age, setAge] = useState<OnboardingProfile["age"] | null>(null);
  const [showName, setShowName] = useState<boolean | null>(null);
  const [nameDetails, setNameDetails] = useState(false);
  const [displayName, setDisplayName] = useState("");
  const [username, setUsername] = useState("");
  const [termsAccepted, setTermsAccepted] = useState(false);
  const [validationMessage, setValidationMessage] = useState("");
  const [cinematicIndex, setCinematicIndex] = useState(0);
  const [isTransitioning, setIsTransitioning] = useState(false);
  const headingRef = useRef<HTMLHeadingElement | null>(null);
  const cinematicRef = useRef<HTMLDivElement | null>(null);
  const displayNameRef = useRef<HTMLInputElement | null>(null);
  const transitionTimer = useRef<number | null>(null);
  const transitionInProgress = useRef(false);

  const normalizedUsername = username.trim().replace(/^@+/, "");
  const numberFormatter = new Intl.NumberFormat(locale);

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

  const complete = useCallback(() => {
    if (!gender || age === null || showName === null || !termsAccepted) {
      return;
    }

    onComplete({
      version: 1,
      completed: true,
      gender,
      age,
      showName,
      displayName: showName ? displayName.trim() : null,
      username: showName ? normalizedUsername : null,
      termsAcceptedAt: new Date().toISOString(),
      completedAt: new Date().toISOString(),
    });
  }, [
    age,
    displayName,
    gender,
    normalizedUsername,
    onComplete,
    showName,
    termsAccepted,
  ]);

  useEffect(
    () => () => {
      if (transitionTimer.current !== null) {
        window.clearTimeout(transitionTimer.current);
      }
    },
    [],
  );

  useEffect(() => {
    if (step === 4) {
      cinematicRef.current?.focus();
    } else {
      headingRef.current?.focus();
    }
  }, [step]);

  useEffect(() => {
    if (step === 2 && showName && nameDetails) {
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
    const finishSequence = window.setTimeout(complete, 5200);

    return () => {
      window.clearTimeout(firstMessage);
      window.clearTimeout(finalMessage);
      window.clearTimeout(finishSequence);
    };
  }, [complete, step]);

  const continueStep = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setValidationMessage("");

    if (step === 2) {
      if (showName === null) {
        setValidationMessage(t("اختر نعم أو متابعة كضيف."));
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

    if (step === 3 && !termsAccepted) {
      setValidationMessage(t("وافق على الشروط والخصوصية للمتابعة."));
      return;
    }

    if (step === 3) {
      setCinematicIndex(0);
    }
    transitionTo(step + 1);
  };

  const goBack = () => {
    if (transitionInProgress.current) return;
    setValidationMessage("");
    if (step === 2 && nameDetails) {
      transitionPanel(() => {
        setNameDetails(false);
        setShowName(null);
      });
      return;
    }
    setStep((current) => Math.max(0, current - 1));
  };

  const currentStepTitle = nameDetails && step === 2
    ? "أدخل الاسم الذي تريد مشاركته"
    : [
    "كيف نبدأ تعارفنا؟",
    "ما الفئة العمرية الأقرب إليك؟",
    "هل تريد إظهار اسمك؟",
    "شروط الاستخدام والخصوصية",
    "أهلًا بك في وَنَس",
  ][step];

  return (
    <main
      className={styles.screen}
      dir={locale === "ar" ? "rtl" : "ltr"}
      lang={locale}
      aria-label={t("الشاشة الافتتاحية")}
    >
      <div className={styles.ambientGlow} aria-hidden="true" />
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
          <ThemeToggle />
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
                  step === 0 ? styles.genderStep : ""
                } ${isTransitioning ? styles.stepPanelExiting : ""}`}
                key={`${step}-${nameDetails ? "name" : "choice"}`}
              >
                <span className={styles.stepIcon} aria-hidden="true">
                  {step === 0 ? (
                    <UserRound size={23} />
                  ) : step === 1 ? (
                    <Sparkles size={23} />
                  ) : step === 2 ? (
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
                      "اختياراتك تساعدنا على تقديم بداية مريحة، ولا نرسل النوع أو العمر للطرف الآخر.",
                      "اختر الشريحة الأقرب لعمرك. تُحفظ ضمن ملفك ولا تُشارك مع الطرف الآخر.",
                      nameDetails
                        ? "أدخل الاسم الظاهر واليوزر اللذين ترغب بمشاركتهما."
                        : "يمكنك اختيار اسم عرض، أو الدخول كضيف. الاسم واليوزر اختياريان.",
                      "راجع الشروط وسياسة الخصوصية، ثم وافق صراحةً للمتابعة.",
                    ][step],
                  )}
                </p>

                {step === 0 && (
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
                            transitionTo(1);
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

                {step === 1 && (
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
                            transitionTo(2);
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

                {step === 2 && !nameDetails && (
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
                            transitionTo(3);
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

                {step === 2 && nameDetails && (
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
                          type="text"
                          minLength={3}
                          maxLength={24}
                          pattern={ONBOARDING_USERNAME_PATTERN.source}
                          value={username}
                          onChange={(event) =>
                            setUsername(
                              event.target.value.replace(/^@+/, ""),
                            )
                          }
                          aria-describedby="username-note"
                          required
                        />
                      </span>
                      <span className={styles.fieldHint} id="username-note">
                        {t("3 إلى 24 حرفًا إنجليزيًا أو رقمًا أو شرطة سفلية.")}
                      </span>
                    </label>
                    <p className={styles.privacyNote}>
                      <LockKeyhole size={15} aria-hidden="true" />
                      {t("لا نرسل الاسم واليوزر إلا عبر قناة الغرفة الخاصة.")}
                    </p>
                  </div>
                )}

                {step === 3 && (
                  <div className={styles.termsBlock}>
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
                    disabled={isTransitioning}
                  >
                    {locale === "ar" ? (
                      <ArrowRight size={17} aria-hidden="true" />
                    ) : (
                      <ArrowLeft size={17} aria-hidden="true" />
                    )}
                    {t("السابق")}
                  </button>
                )}
                {(step === 3 || (step === 2 && nameDetails)) && (
                  <button
                    className={styles.primaryButton}
                    type="submit"
                    disabled={isTransitioning}
                  >
                    {t(step === 3 ? "موافق، متابعة" : "متابعة")}
                    {locale === "ar" ? (
                      <ArrowLeft size={17} aria-hidden="true" />
                    ) : (
                      <ArrowRight size={17} aria-hidden="true" />
                    )}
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
              {cinematicIndex === 2 && (
                <button
                  className={styles.primaryButton}
                  type="button"
                  onClick={complete}
                >
                  {t("ابدأ الآن")}
                  {locale === "ar" ? (
                    <ArrowLeft size={17} aria-hidden="true" />
                  ) : (
                    <ArrowRight size={17} aria-hidden="true" />
                  )}
                </button>
              )}
            </div>
          )}
        </section>

        <p className={styles.footerNote}>
          <ShieldCheck size={15} aria-hidden="true" />
          {t("مساحة آمنة تبدأ بحدود واضحة.")}
        </p>
      </div>
    </main>
  );
}
