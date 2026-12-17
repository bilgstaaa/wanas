"use client";

import {
  useEffect,
  useId,
  useLayoutEffect,
  useRef,
  useState,
  type CSSProperties,
  type FocusEvent,
  type KeyboardEvent,
} from "react";
import { Check, ChevronDown, Languages } from "lucide-react";
import { createPortal } from "react-dom";
import { useLocale } from "@/components/locale-provider";
import {
  getDirection,
  SUPPORTED_LOCALES,
  type Locale,
} from "@/lib/i18n";
import styles from "./locale-switcher.module.css";

const LANGUAGE_NAMES: Record<Locale, string> = {
  ar: "العربية",
  en: "English",
  fr: "Français",
};

const LANGUAGE_CODES: Record<Locale, string> = {
  ar: "AR",
  en: "EN",
  fr: "FR",
};

type LocaleSwitcherProps = {
  compact?: boolean;
};

function LanguageFlag({ locale }: { locale: Locale }) {
  if (locale === "ar") {
    return (
      <svg className={styles.flag} viewBox="0 0 36 24" aria-hidden="true">
        <rect width="36" height="24" rx="3" fill="#006c35" />
        <text
          x="18"
          y="9"
          fill="#fff"
          fontSize="3.4"
          fontWeight="700"
          textAnchor="middle"
          direction="rtl"
        >
          لا إله إلا الله
        </text>
        <text
          x="18"
          y="13"
          fill="#fff"
          fontSize="3.1"
          fontWeight="700"
          textAnchor="middle"
          direction="rtl"
        >
          محمد رسول الله
        </text>
        <path
          d="M7 17.2h21m-2.2 0 2-1.5m-2 1.5 2 1.5M9 16v2.4"
          fill="none"
          stroke="#fff"
          strokeLinecap="round"
          strokeLinejoin="round"
          strokeWidth="1.1"
        />
      </svg>
    );
  }

  if (locale === "en") {
    return (
      <svg className={styles.flag} viewBox="0 0 36 24" aria-hidden="true">
        <rect width="36" height="24" fill="#012169" />
        <path
          d="M0 0 36 24M36 0 0 24"
          stroke="#fff"
          strokeWidth="5"
        />
        <path
          d="M0 0 36 24M36 0 0 24"
          stroke="#c8102e"
          strokeWidth="2"
        />
        <path d="M18 0v24M0 12h36" stroke="#fff" strokeWidth="8" />
        <path d="M18 0v24M0 12h36" stroke="#c8102e" strokeWidth="4" />
      </svg>
    );
  }

  return (
    <svg className={styles.flag} viewBox="0 0 36 24" aria-hidden="true">
      <rect width="12" height="24" fill="#002395" />
      <rect x="12" width="12" height="24" fill="#fff" />
      <rect x="24" width="12" height="24" fill="#ed2939" />
    </svg>
  );
}

export default function LocaleSwitcher({ compact = false }: LocaleSwitcherProps) {
  const { locale, t, changeLocale } = useLocale();
  const [isOpen, setIsOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(
    SUPPORTED_LOCALES.indexOf(locale),
  );
  const [menuPosition, setMenuPosition] = useState<CSSProperties | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const triggerRef = useRef<HTMLButtonElement>(null);
  const menuRef = useRef<HTMLDivElement>(null);
  const optionRefs = useRef<Array<HTMLButtonElement | null>>([]);
  const labelId = useId();
  const listboxId = useId();
  const currentIndex = SUPPORTED_LOCALES.indexOf(locale);

  useEffect(() => {
    if (isOpen) optionRefs.current[activeIndex]?.focus();
  }, [activeIndex, isOpen]);

  useEffect(() => {
    if (!isOpen) return;

    const handlePointerDown = (event: globalThis.PointerEvent) => {
      if (!(event.target instanceof Node)) return;
      if (
        !rootRef.current?.contains(event.target) &&
        !menuRef.current?.contains(event.target)
      ) {
        setIsOpen(false);
        setMenuPosition(null);
      }
    };

    const handleKeyDown = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        setIsOpen(false);
        setMenuPosition(null);
        triggerRef.current?.focus();
      }
    };

    document.addEventListener("pointerdown", handlePointerDown);
    document.addEventListener("keydown", handleKeyDown);
    return () => {
      document.removeEventListener("pointerdown", handlePointerDown);
      document.removeEventListener("keydown", handleKeyDown);
    };
  }, [isOpen]);

  useLayoutEffect(() => {
    if (!isOpen) return;

    const positionMenu = () => {
      const trigger = triggerRef.current;
      const menu = menuRef.current;
      if (!trigger || !menu) return;

      const triggerRect = trigger.getBoundingClientRect();
      const margin = 12;
      const gap = 8;
      const maxHeight = Math.max(80, window.innerHeight - margin * 2);
      const menuHeight = Math.min(menu.getBoundingClientRect().height, maxHeight);
      const availableAbove = triggerRect.top - margin;
      const availableBelow = window.innerHeight - triggerRect.bottom - margin;
      const opensAbove =
        availableBelow < menuHeight + gap && availableAbove > availableBelow;
      const rawTop = opensAbove
        ? triggerRect.top - menuHeight - gap
        : triggerRect.bottom + gap;
      const top = Math.max(
        margin,
        Math.min(rawTop, window.innerHeight - menuHeight - margin),
      );
      const width = Math.min(
        triggerRect.width,
        window.innerWidth - margin * 2,
      );
      const rawLeft =
        getDirection(locale) === "rtl"
          ? triggerRect.right - width
          : triggerRect.left;
      const left = Math.max(
        margin,
        Math.min(rawLeft, window.innerWidth - width - margin),
      );

      setMenuPosition({ top, left, width, maxHeight });
    };

    positionMenu();
    window.addEventListener("resize", positionMenu);
    window.addEventListener("scroll", positionMenu, true);
    return () => {
      window.removeEventListener("resize", positionMenu);
      window.removeEventListener("scroll", positionMenu, true);
    };
  }, [isOpen, locale]);

  function focusOption(index: number) {
    setActiveIndex(index);
    setIsOpen(true);
  }

  function handleKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    if (event.key === "ArrowDown" || event.key === "ArrowUp") {
      event.preventDefault();
      const baseIndex = isOpen ? activeIndex : currentIndex;
      const offset = event.key === "ArrowDown" ? 1 : -1;
      focusOption(
        (baseIndex + offset + SUPPORTED_LOCALES.length) %
          SUPPORTED_LOCALES.length,
      );
    } else if (event.key === "Home") {
      event.preventDefault();
      focusOption(0);
    } else if (event.key === "End") {
      event.preventDefault();
      focusOption(SUPPORTED_LOCALES.length - 1);
    }
  }

  function handleBlur(event: FocusEvent<HTMLDivElement>) {
    if (
      !(event.relatedTarget instanceof Node) ||
      (!event.currentTarget.contains(event.relatedTarget) &&
        !menuRef.current?.contains(event.relatedTarget))
    ) {
      setIsOpen(false);
      setMenuPosition(null);
    }
  }

  const menu = isOpen && (
    <div
      ref={menuRef}
      className={styles.menu}
      id={listboxId}
      role="listbox"
      aria-labelledby={labelId}
      dir="ltr"
      style={menuPosition ?? { visibility: "hidden" }}
    >
      {SUPPORTED_LOCALES.map((option, index) => (
        <button
          key={option}
          ref={(element) => {
            optionRefs.current[index] = element;
          }}
          type="button"
          className={styles.option}
          role="option"
          aria-selected={locale === option}
          lang={option}
          dir="ltr"
          onClick={() => {
            setIsOpen(false);
            setMenuPosition(null);
            changeLocale(option);
          }}
        >
          <LanguageFlag locale={option} />
          <span className={styles.languageCode}>{LANGUAGE_CODES[option]}</span>
          <span
            className={styles.optionName}
            dir={getDirection(option)}
          >
            {LANGUAGE_NAMES[option]}
          </span>
          {locale === option && (
            <Check className={styles.check} size={16} aria-hidden="true" />
          )}
        </button>
      ))}
    </div>
  );

  return (
    <div
      ref={rootRef}
      className={`${styles.switcher} ${compact ? styles.compact : ""}`}
      dir={getDirection(locale)}
      onKeyDown={handleKeyDown}
      onBlur={handleBlur}
    >
      <span className={styles.label} id={labelId}>
        <Languages size={13} aria-hidden="true" />
        {t("لغة الواجهة")}
      </span>
      <button
        ref={triggerRef}
        type="button"
        className={styles.trigger}
        aria-label={`${t("اختر اللغة")}: ${LANGUAGE_NAMES[locale]}`}
        aria-haspopup="listbox"
        aria-expanded={isOpen}
        aria-controls={isOpen ? listboxId : undefined}
        dir="ltr"
        onClick={() => {
          if (isOpen) {
            setIsOpen(false);
            setMenuPosition(null);
          } else {
            setActiveIndex(currentIndex);
            setIsOpen(true);
          }
        }}
      >
        <span className={styles.currentLanguage}>
          <LanguageFlag locale={locale} />
          <span className={styles.languageCode}>{LANGUAGE_CODES[locale]}</span>
          <span className={styles.languageName} lang={locale} dir={getDirection(locale)}>
            {LANGUAGE_NAMES[locale]}
          </span>
        </span>
        <ChevronDown
          className={styles.chevron}
          size={15}
          aria-hidden="true"
        />
      </button>
      {typeof document !== "undefined" && menu
        ? createPortal(menu, document.body)
        : null}
    </div>
  );
}
