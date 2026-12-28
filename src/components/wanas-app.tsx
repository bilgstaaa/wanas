"use client";

import {
  memo,
  useLayoutEffect,
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type FormEvent,
  type KeyboardEvent as ReactKeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import {
  ArrowLeft,
  BookMarked,
  BookOpen,
  Check,
  ChevronDown,
  Clock,
  Coffee,
  Copy,
  Download,
  Globe,
  Heart,
  Languages,
  LoaderCircle,
  LockKeyhole,
  MapPin,
  Megaphone,
  MessageCircle,
  MoreHorizontal,
  Send,
  Smile,
  ShieldAlert,
  ShieldCheck,
  Share2,
  Shuffle,
  Sparkles,
  Star,
  TriangleAlert,
  UsersRound,
  UserRound,
  X,
} from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import BrandMark from "@/components/brand-mark";
import AdUnit from "@/components/ad-unit";
import type { RealtimeChannel } from "@supabase/supabase-js";
import { useLocale } from "@/components/locale-provider";
import type { ChatMessage, ChatRoom, Database } from "@/lib/database.types";
import {
  fallbackArticleCoverImage,
  getArticleCoverImage,
} from "@/lib/article-content";
import {
  getOrCreateVisitorId,
  hasCompletedOnboarding,
  ONBOARDING_USERNAME_PATTERN,
  readOnboardingProfile,
  saveOnboardingProfile,
  clearOnboardingDraft,
  type OnboardingProfile,
} from "@/lib/onboarding";
import {
  COUNTRY_OPTIONS,
  LANGUAGES,
  getBrowserMatchCountry,
  getCountryByCode,
  getCountryLabel,
  isMatchCountry,
  readMatchCountry,
  saveMatchCountry,
  type MatchCountry,
} from "@/lib/match-preferences";
import { useLocalPassport } from "@/lib/use-local-passport";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import DotMatrixGlobe from "./dot-matrix-globe";
import CountryPicker from "./country-picker";
import LocaleSwitcher from "./locale-switcher";
import Onboarding from "./onboarding";
import PassportPanel from "./passport-panel";
import ProfilePanel from "./profile-panel";
import ThemeToggle from "./theme-toggle";
import onboardingStyles from "./onboarding.module.css";
import styles from "./wanas-app.module.css";

type UserWarning = Database["public"]["Tables"]["user_warnings"]["Row"];

async function checkIpBeforeMatch(
  accessToken: string,
  locale: "ar" | "en" | "fr",
  t: (source: string) => string,
) {
  const response = await fetch("/api/security/check-ip", {
    method: "POST",
    headers: { Authorization: `Bearer ${accessToken}` },
    cache: "no-store",
  });
  const result = (await response.json()) as {
    banned?: boolean;
    error?: string;
    reason?: string;
    expiresAt?: string | null;
  };

  if (response.status === 403 && result.banned) {
    const expiry = result.expiresAt
      ? ` ${t("وينتهي الحظر في {date}.").replace("{date}", new Intl.DateTimeFormat(localeTag(locale), {
          dateStyle: "medium",
          timeStyle: "short",
        }).format(new Date(result.expiresAt)))}`
      : ` ${t("هذا الحظر دائم.")}`;
    throw new Error(
      `${t("تعذّرت المطابقة بسبب حظر عنوان IP. السبب: {reason}.{expiry}")
        .replace("{reason}", t(result.reason || "غير محدد"))
        .replace("{expiry}", expiry)}`,
    );
  }

  if (!response.ok) {
    throw new Error(result.error ? t(result.error) : t("تعذّر التحقق من عنوان IP."));
  }
  if (result.banned !== false) {
    throw new Error(t("تعذّر التحقق من حالة عنوان IP."));
  }
}

function CountryFlag({
  code,
  decorative = false,
}: {
  code: string | null;
  decorative?: boolean;
}) {
  const { locale, t } = useLocale();
  if (!code) return null;
  const normalizedCode = code.toUpperCase();
  if (!/^[A-Z]{2}$/.test(normalizedCode)) return null;
  const country = getCountryByCode(code);
  const countryName = getCountryDisplayName(normalizedCode, locale, t);

  return (
    <span
      className={styles.countryFlag}
      role={decorative ? undefined : "img"}
      aria-label={
        decorative
          ? undefined
          : t("علم {country}").replace("{country}", countryName)
      }
      aria-hidden={decorative || undefined}
      title={decorative ? undefined : countryName}
      dir="ltr"
    >
      {country ? (
        <Image
          src={`/flags/${normalizedCode.toLowerCase()}.svg`}
          width={25}
          height={22}
          alt=""
          aria-hidden="true"
          unoptimized
        />
      ) : (
        <span aria-hidden="true">{getCountryFlagEmoji(normalizedCode)}</span>
      )}
    </span>
  );
}

function LanguageMark({ code }: { code: string }) {
  if (code === "ar") {
    return (
      <span
        className={`${styles.languageMark} ${styles.languageMarkArabic}`}
        aria-hidden="true"
      >
        ع
      </span>
    );
  }

  return (
    <span className={styles.languageMark} aria-hidden="true">
      {code === "en" && (
        <svg viewBox="0 0 30 20">
          <rect width="30" height="20" fill="#012169" />
          <path
            d="M0 0l30 20M30 0L0 20"
            stroke="#fff"
            strokeWidth="5"
          />
          <path
            d="M0 0l30 20M30 0L0 20"
            stroke="#c8102e"
            strokeWidth="2"
          />
          <path d="M15 0v20M0 10h30" stroke="#fff" strokeWidth="7" />
          <path d="M15 0v20M0 10h30" stroke="#c8102e" strokeWidth="3" />
        </svg>
      )}
      {code === "fr" && (
        <svg viewBox="0 0 30 20">
          <rect width="10" height="20" fill="#002395" />
          <rect x="10" width="10" height="20" fill="#fff" />
          <rect x="20" width="10" height="20" fill="#ed2939" />
        </svg>
      )}
      {code === "tr" && (
        <svg viewBox="0 0 30 20">
          <rect width="30" height="20" fill="#e30a17" />
          <circle cx="12" cy="10" r="6" fill="#fff" />
          <circle cx="14" cy="10" r="4.8" fill="#e30a17" />
          <path
            d="m20 6.4 1.05 2.45 2.65.2-2.02 1.72.64 2.58L20 11.95l-2.32 1.4.64-2.58-2.02-1.72 2.65-.2z"
            fill="#fff"
          />
        </svg>
      )}
    </span>
  );
}

function PreferenceMark({ value }: { value: string }) {
  return <LanguageMark code={value} />;
}

function PreferenceDropdown({
  id,
  labelledBy,
  items,
  value,
  onChange,
  disabled,
}: {
  id: string;
  labelledBy: string;
  items: readonly { value: string; label: string }[];
  value: string;
  onChange: (value: string) => void;
  disabled: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(() =>
    Math.max(0, items.findIndex((item) => item.value === value)),
  );
  const [position, setPosition] = useState<CSSProperties | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const listRef = useRef<HTMLUListElement | null>(null);
  const optionRefs = useRef<Array<HTMLLIElement | null>>([]);
  const selectedIndex = Math.max(
    0,
    items.findIndex((item) => item.value === value),
  );

  useLayoutEffect(() => {
    if (!open) return;

    const updatePosition = () => {
      const trigger = triggerRef.current;
      if (!trigger) return;

      const bounds = trigger.getBoundingClientRect();
      const margin = 12;
      const gap = 6;
      const width = Math.min(bounds.width, window.innerWidth - margin * 2);
      const left = Math.max(
        margin,
        Math.min(bounds.left, window.innerWidth - width - margin),
      );
      const spaceBelow = Math.max(
        0,
        window.innerHeight - bounds.bottom - gap - margin,
      );
      const spaceAbove = Math.max(0, bounds.top - gap - margin);
      const opensAbove = spaceBelow < Math.min(240, spaceAbove);
      const maxHeight = Math.min(320, opensAbove ? spaceAbove : spaceBelow);

      setPosition({
        position: "fixed",
        left,
        width,
        maxHeight,
        ...(opensAbove
          ? { bottom: window.innerHeight - bounds.top + gap }
          : { top: bounds.bottom + gap }),
      });
    };

    const closeOnOutsidePointer = (event: PointerEvent) => {
      const target = event.target;
      if (
        target instanceof Node &&
        !triggerRef.current?.contains(target) &&
        !listRef.current?.contains(target)
      ) {
        setOpen(false);
      }
    };
    const closeOnEscape = (event: globalThis.KeyboardEvent) => {
      if (event.key === "Escape") {
        setOpen(false);
        triggerRef.current?.focus();
      }
    };

    updatePosition();
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    document.addEventListener("keydown", closeOnEscape);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);

    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      document.removeEventListener("keydown", closeOnEscape);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [open]);

  useEffect(() => {
    if (open) optionRefs.current[activeIndex]?.scrollIntoView({ block: "nearest" });
  }, [activeIndex, open]);

  const openAt = (index: number) => {
    setActiveIndex(index);
    setOpen(true);
  };

  const selectItem = (index: number) => {
    const item = items[index];
    if (!item) return;
    onChange(item.value);
    setActiveIndex(index);
    setOpen(false);
  };

  const handleKeyDown = (event: ReactKeyboardEvent<HTMLButtonElement>) => {
    let nextIndex = activeIndex;

    switch (event.key) {
      case "ArrowDown":
        event.preventDefault();
        nextIndex = open ? (activeIndex + 1) % items.length : selectedIndex;
        openAt(nextIndex);
        break;
      case "ArrowUp":
        event.preventDefault();
        nextIndex = open
          ? (activeIndex - 1 + items.length) % items.length
          : selectedIndex;
        openAt(nextIndex);
        break;
      case "Home":
        event.preventDefault();
        openAt(0);
        break;
      case "End":
        event.preventDefault();
        openAt(items.length - 1);
        break;
      case "Enter":
      case " ":
        event.preventDefault();
        if (open) selectItem(activeIndex);
        else openAt(selectedIndex);
        break;
      case "Escape":
        if (open) {
          event.preventDefault();
          setOpen(false);
        }
        break;
      case "Tab":
        setOpen(false);
        break;
    }
  };

  const selectedItem = items[selectedIndex];

  return (
    <div className={styles.selectWrap}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        className={styles.selectTrigger}
        role="combobox"
        aria-labelledby={labelledBy}
        aria-haspopup="listbox"
        aria-expanded={open}
        aria-controls={open ? `${id}-listbox` : undefined}
        aria-activedescendant={
          open ? `${id}-option-${activeIndex}` : undefined
        }
        disabled={disabled}
        onClick={() => {
          if (open) setOpen(false);
          else openAt(selectedIndex);
        }}
        onKeyDown={handleKeyDown}
      >
        <span className={styles.selectValue}>
          <PreferenceMark value={selectedItem?.value ?? ""} />
          <span className={styles.selectItemLabel}>{selectedItem?.label}</span>
        </span>
      </button>
      <ChevronDown
        size={17}
        className={`${styles.selectChevron} ${open ? styles.selectChevronOpen : ""}`}
        aria-hidden="true"
      />
      {open &&
        position &&
        createPortal(
          <ul
            ref={listRef}
            id={`${id}-listbox`}
            role="listbox"
            aria-labelledby={labelledBy}
            className={styles.selectPopover}
            style={position}
          >
            {items.map((item, index) => (
              <li
                key={item.value || "all"}
                id={`${id}-option-${index}`}
                ref={(element) => {
                  optionRefs.current[index] = element;
                }}
                role="option"
                aria-selected={item.value === value}
                data-active={index === activeIndex}
                className={styles.selectOption}
                onMouseEnter={() => setActiveIndex(index)}
                onClick={() => selectItem(index)}
              >
                <span className={styles.selectItemContent}>
                <PreferenceMark value={item.value} />
                  <span className={styles.selectItemLabel}>{item.label}</span>
                </span>
                {item.value === value && (
                  <Check size={16} aria-hidden="true" />
                )}
              </li>
            ))}
          </ul>,
          document.body,
        )}
    </div>
  );
}

const REPORT_REASONS = [
  "رسائل مسيئة أو تنمّر",
  "محتوى غير لائق",
  "إزعاج أو رسائل متكررة",
  "انتحال أو سلوك مريب",
  "سبب آخر",
];

const QUICK_EMOJIS = ["😊", "🙂", "😂", "✨", "🤍", "👋"];
const NOTICE_DURATION_MS = 5000;
const QUICK_GAMES = [
  { label: "ده ولا ده؟", message: "نلعب ده ولا ده؟ اختار: بحر ولا جبل؟" },
  {
    label: "حقيقتين وكذبة",
    message: "نلعب حقيقتين وكذبة؟ اكتب ثلاث جمل عن نفسك، اثنتان صحيحتان وواحدة غير صحيحة.",
  },
  {
    label: "سؤال عشوائي",
    message: "سؤال عشوائي: لو تقدر تسافر الآن لأي مكان، وين تختار؟",
  },
];
function localeTag(locale: "ar" | "en" | "fr") {
  return locale === "ar" ? "ar-EG" : locale;
}

function numberFormatter(locale: "ar" | "en" | "fr") {
  return new Intl.NumberFormat(localeTag(locale));
}

const HOW_IT_WORKS = [
  {
    number: "01",
    title: "ابحث عن رفيق للحديث",
    description:
      "اختر اللغة، وحدد البلد إن رغبت، ودع وَنَس يبحث عن شخص يناسب تفضيلاتك.",
  },
  {
    number: "02",
    title: "ابدأ بتحية أو سؤال",
    description:
      "قل «أهلًا»، أو اختر بداية حديث تُشبهك وعدّلها قبل أن ترسلها.",
  },
  {
    number: "03",
    title: "غادر متى شئت",
    description:
      "أنه المحادثة أو انتقل إلى شخص آخر بزر «التالي» في أي وقت.",
  },
];

const CONVERSATION_STARTERS = [
  {
    category: "الحياة المحلية",
    questions: [
      "ما المكان الذي تحب زيارته في مدينتك؟",
      "كيف تحب أن تقضي يومًا هادئًا في منطقتك؟",
    ],
  },
  {
    category: "الطعام",
    questions: [
      "ما الأكلة التي تذكّرك بالبيت؟",
      "ما ألذ شيء تذوقته مؤخرًا؟",
    ],
  },
  {
    category: "الموسيقى",
    questions: [
      "ما أغنية تعود إليها دائمًا؟",
      "هل تفضّل الموسيقى الهادئة أم الإيقاعية؟",
    ],
  },
  {
    category: "أفراح صغيرة",
    questions: [
      "ما تفصيلة بسيطة تُحسّن يومك؟",
      "ما شيء لطيف حدث لك هذا الأسبوع؟",
    ],
  },
  {
    category: "اللغات",
    questions: [
      "ما كلمة بلغة أخرى تحب معناها؟",
      "أي لغة تتمنى أن تتعلمها؟",
    ],
  },
  {
    category: "وقت الفراغ",
    questions: [
      "كيف تحب قضاء وقت فراغك؟",
      "ما هواية تتمنى أن تجربها؟",
    ],
  },
];

const WAITING_PROMPTS = CONVERSATION_STARTERS.flatMap(
  (group) => group.questions,
);

function getNextWaitingPromptIndex(previousIndex: number | null) {
  const promptCount = WAITING_PROMPTS.length;
  if (promptCount < 2) return 0;

  const randomIndex = Math.floor(Math.random() * (promptCount - 1));
  return previousIndex !== null && randomIndex >= previousIndex
    ? randomIndex + 1
    : randomIndex;
}

function formatWaitingDuration(totalSeconds: number, locale: "ar" | "en" | "fr") {
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  const formatter = numberFormatter(locale);
  const zero = formatter.format(0);
  return `${formatter.format(minutes)}:${formatter.format(seconds).padStart(2, zero)}`;
}

const CONVERSATION_GUIDE = [
  {
    label: "بداية الحديث",
    title: "اسأل سؤالًا يفتح حكاية",
    description:
      "سؤال بسيط ومفتوح عن يوم لطيف أو مكان محبّب يترك للطرف الآخر مساحة يختار منها ما يشاركه.",
    icon: Sparkles,
  },
  {
    label: "إنصات واهتمام",
    title: "ابنِ الحديث على الإجابة",
    description:
      "التعارف مش قائمة أسئلة. التقط تفصيلة من الرد واسأل عنها، أو شارك حكاية قصيرة من عندك.",
    icon: Heart,
  },
  {
    label: "مساحة آمنة",
    title: "راحتك وحدودك أولًا",
    description:
      "لا تشارك بيانات حساسة. تقدر تنهي المحادثة أو تستخدم «إبلاغ وحظر» في أي وقت.",
    icon: ShieldCheck,
  },
];

const FAQ_ITEMS = [
  {
    question: "هل أحتاج إلى حساب؟",
    answer:
      "لا. تبدأ كضيف مجهول، ولا نطلب بريدًا إلكترونيًا أو رقم هاتف.",
  },
  {
    question: "هل أختار البلد أو اللغة؟",
    answer:
      "يمكنك اختيار لغة المحادثة، والعربية هي الافتراضية. البلد اختياري؛ اتركه على «الكل» إن لم تكن لديك تفضيلات.",
  },
  {
    question: "لماذا ما زلت أنتظر؟",
    answer:
      "تبحث المطابقة عن شخص يناسب اللغة وتفضيل البلد. قد يطول الانتظار إذا لم يتوفر شخص مناسب؛ لا نعرض أعدادًا غير مؤكدة. يمكنك إلغاء البحث ثم تعديل تفضيلاتك.",
  },
  {
    question: "ماذا يحدث عند مغادرة الطرف الآخر؟",
    answer:
      "ستظهر لك حالة انتهاء المحادثة، ويمكنك بدء بحث جديد من زر «ابدأ محادثة جديدة».",
  },
  {
    question: "كيف أختار أول رسالة؟",
    answer:
      "اختر سؤالًا من قسم «بدايات الحديث». سيظهر في حقل الكتابة عند فتح المحادثة، ويمكنك تعديله قبل الإرسال.",
  },
  {
    question: "هل يمكن استعادة محادثة قديمة؟",
    answer:
      "لا يمكن إعادة فتح محادثة انتهت. إذا كانت المحادثة ما تزال نشطة، تحاول وَنَس استعادة الجلسة الحالية عند إعادة فتح الصفحة.",
  },
];

type MatchStartRequest = {
  language?: string;
  country?: string;
};
type PeerProfile = {
  id: string;
  username: string | null;
  displayName: string | null;
  isStarred: boolean;
  passportNumber: string | null;
};
type PeerChatPassport =
  Database["public"]["Functions"]["get_peer_chat_passport"]["Returns"];
type AppView = "lobby" | "searching" | "matched" | "chat" | "ended";
type RealtimeStatus = "connecting" | "connected" | "disconnected";

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null;
}

function readChatMessage(value: unknown): ChatMessage | null {
  if (!isRecord(value)) return null;

  const { id, room_id, sender_id, body, created_at, expires_at } = value;
  if (
    typeof id !== "string" ||
    typeof room_id !== "string" ||
    typeof sender_id !== "string" ||
    typeof body !== "string" ||
    typeof created_at !== "string" ||
    typeof expires_at !== "string"
  ) {
    return null;
  }

  return { id, room_id, sender_id, body, created_at, expires_at };
}

function mergeMessages(
  current: ChatMessage[],
  incoming: ChatMessage[],
): ChatMessage[] {
  const messagesById = new Map(current.map((message) => [message.id, message]));
  for (const message of incoming) messagesById.set(message.id, message);

  return [...messagesById.values()].sort(
    (first, second) =>
      new Date(first.created_at).getTime() -
      new Date(second.created_at).getTime(),
  );
}

function getErrorMessage(
  error: unknown,
  t: (source: string) => string,
): string {
  if (error instanceof Error) return error.message;
  if (isRecord(error) && typeof error.message === "string") {
    return error.message;
  }
  return t("حدث خطأ غير معروف.");
}

function getSupabaseErrorDiagnostic(error: unknown): string {
  if (!isRecord(error)) {
    return error instanceof Error ? error.message : "No error details returned.";
  }
  const details = ["code", "message", "details", "hint"].flatMap((key) =>
    typeof error[key] === "string" && error[key]
      ? [`${key}=${error[key]}`]
      : [],
  );
  return details.join(" | ") || "No error details returned.";
}

function isNonnegativeInteger(value: unknown): value is number {
  return (
    typeof value === "number" &&
    Number.isSafeInteger(value) &&
    value >= 0
  );
}

function readPeerChatPassport(value: unknown): PeerChatPassport | null {
  if (!isRecord(value)) return null;

  const countryCode = value.country_code;
  if (
    typeof value.is_registered !== "boolean" ||
    (typeof value.display_name !== "string" &&
      value.display_name !== null) ||
    (typeof value.username !== "string" && value.username !== null) ||
    typeof value.is_starred !== "boolean" ||
    (countryCode !== null &&
      (typeof countryCode !== "string" ||
        !/^[A-Z]{2}$/.test(countryCode))) ||
    !isNonnegativeInteger(value.total_chats_count) ||
    !isNonnegativeInteger(value.chats_today) ||
    !isNonnegativeInteger(value.chats_last_7d) ||
    !isNonnegativeInteger(value.chats_last_30d) ||
    !Array.isArray(value.top_countries)
  ) {
    return null;
  }

  const topCountries: PeerChatPassport["top_countries"] = [];
  for (const country of value.top_countries as unknown[]) {
    if (
      !isRecord(country) ||
      typeof country.country_code !== "string" ||
      !/^[A-Z]{2}$/.test(country.country_code) ||
      !isNonnegativeInteger(country.count)
    ) {
      return null;
    }
    topCountries.push({
      country_code: country.country_code,
      count: country.count,
    });
  }

  return {
    is_registered: value.is_registered,
    display_name: value.display_name,
    username: value.username,
    is_starred: value.is_starred,
    country_code: countryCode,
    total_chats_count: value.total_chats_count,
    chats_today: value.chats_today,
    chats_last_7d: value.chats_last_7d,
    chats_last_30d: value.chats_last_30d,
    top_countries: topCountries,
  };
}

function getCountryDisplayName(
  code: string,
  locale: string,
  t: (source: string) => string,
): string {
  const country = getCountryByCode(code);
  if (country) return t(country.label);
  return new Intl.DisplayNames([locale], { type: "region" }).of(code) ?? code;
}

function getCountryFlagEmoji(code: string): string {
  return String.fromCodePoint(
    ...Array.from(code.toUpperCase(), (letter) => 127397 + letter.charCodeAt(0)),
  );
}

function formatMessageTime(value: string, locale: "ar" | "en" | "fr"): string {
  const date = new Date(value);
  if (Number.isNaN(date.getTime())) return "";
  return date.toLocaleTimeString(localeTag(locale), {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function formatMessageCount(
  count: number,
  locale: "ar" | "en" | "fr",
  t: (source: string) => string,
): string {
  const formattedCount = numberFormatter(locale).format(count);
  if (count === 0) return t("لا رسائل");
  if (locale === "ar") {
    const plural = new Intl.PluralRules("ar-EG").select(count);
    const unit =
      plural === "two"
        ? "رسالتان"
        : plural === "few"
          ? "رسائل"
          : "رسالة";
    return `${formattedCount} ${unit}`;
  }
  const unit = count === 1 ? t("رسالة") : t("رسائل");
  return `${formattedCount} ${unit}`;
}

function formatApproximateDuration(
  room: ChatRoom | null,
  locale: "ar" | "en" | "fr",
  t: (source: string) => string,
): string | null {
  if (!room?.ended_at) return null;

  const startedAt = Date.parse(room.created_at);
  const endedAt = Date.parse(room.ended_at);
  if (
    !Number.isFinite(startedAt) ||
    !Number.isFinite(endedAt) ||
    endedAt < startedAt
  ) {
    return null;
  }

  const totalMinutes = Math.floor((endedAt - startedAt) / 60_000);
  const formatNumber = (value: number) => numberFormatter(locale).format(value);

  if (totalMinutes === 0) return t("أقل من دقيقة");
  if (totalMinutes < 60) {
    return t("نحو {count} دقيقة").replace("{count}", formatNumber(totalMinutes));
  }

  const hours = Math.floor(totalMinutes / 60);
  const minutes = totalMinutes % 60;
  return minutes === 0
    ? t("نحو {count} ساعة").replace("{count}", formatNumber(hours))
    : t("نحو {hours} ساعة و{minutes} دقيقة")
        .replace("{hours}", formatNumber(hours))
        .replace("{minutes}", formatNumber(minutes));
}

function getEndedSummaryText(
  messageCount: number,
  duration: string | null,
  locale: "ar" | "en" | "fr",
  t: (source: string) => string,
): string {
  const durationText = duration
    ? `${t("المدة التقريبية")}: ${duration}.`
    : t("المدة غير متاحة.");

  return `${t("ملخص لقاء من وَنَس")}\n${t("عدد الرسائل")}: ${formatMessageCount(messageCount, locale, t)}.\n${durationText}`;
}

const ChatMessageRow = memo(function ChatMessageRow({
  message,
  mine,
  locale,
  t,
}: {
  message: ChatMessage;
  mine: boolean;
  locale: "ar" | "en" | "fr";
  t: (source: string) => string;
}) {
  const [reaction, setReaction] = useState<string | null>(null);
  const [reactionPickerOpen, setReactionPickerOpen] = useState(false);

  return (
    <div
      className={`${styles.messageRow} ${
        mine ? styles.myMessageRow : styles.partnerMessageRow
      }`}
    >
      {!mine && (
        <span className={styles.messageAvatar}>
          <Heart size={14} />
        </span>
      )}
      <div
        className={`${styles.messageBubble} ${
          mine ? styles.myMessageBubble : styles.partnerMessageBubble
        }`}
      >
        <p>{message.body}</p>
        <time dateTime={message.created_at}>{formatMessageTime(message.created_at, locale)}</time>
      </div>
      <div className={styles.messageReactionControl}>
        <button
          type="button"
          className={styles.messageReactionButton}
          aria-label={t(reaction ? "تغيير التفاعل" : "إضافة تفاعل")}
          aria-expanded={reactionPickerOpen}
          onClick={() => setReactionPickerOpen((open) => !open)}
        >
          <Smile size={15} aria-hidden="true" />
        </button>
        {reactionPickerOpen && (
          <div
            className={styles.messageReactionPicker}
            role="group"
            aria-label={t("اختر تفاعلًا محليًا")}
          >
            {QUICK_EMOJIS.slice(0, 5).map((emoji) => (
              <button
                type="button"
                key={emoji}
                aria-label={t("التفاعل بـ {emoji}").replace("{emoji}", emoji)}
                aria-pressed={reaction === emoji}
                onClick={() => {
                  setReaction((current) => (current === emoji ? null : emoji));
                  setReactionPickerOpen(false);
                }}
              >
                {emoji}
              </button>
            ))}
          </div>
        )}
        {reaction && (
          <span className={styles.messageReaction} aria-label={t("تفاعلك {reaction}").replace("{reaction}", reaction)}>
            {reaction}
          </span>
        )}
      </div>
    </div>
  );
});

const ChatMessageList = memo(function ChatMessageList({
  messages,
  userId,
  locale,
  t,
}: {
  messages: ChatMessage[];
  userId: string | null;
  locale: "ar" | "en" | "fr";
  t: (source: string) => string;
}) {
  return (
    <div className={styles.messageList}>
      {messages.map((message) => (
        <ChatMessageRow
          key={message.id}
          message={message}
          mine={message.sender_id === userId}
          locale={locale}
          t={t}
        />
      ))}
    </div>
  );
});

function WanasExperience({
  onboardingProfile,
  onUpdateProfile,
  onRestartOnboarding,
  animateEntry,
  initialStart,
  initialCountry,
}: {
  onboardingProfile: OnboardingProfile | null;
  onUpdateProfile: (profile: OnboardingProfile) => boolean;
  onRestartOnboarding: () => void;
  animateEntry: boolean;
  initialStart: MatchStartRequest | null;
  initialCountry: MatchCountry | null;
}) {
  const { locale, t, path } = useLocale();
  const languageOptions = LANGUAGES.map((item) => ({
    ...item,
    label: t(item.label),
  }));
  const countryOptions = COUNTRY_OPTIONS.map((item) => ({
    ...item,
    label: t(item.label),
  }));
  const formatOnlineCount = () => numberFormatter(locale).format(onlineCount);
  const configured = isSupabaseConfigured();
  const [view, setView] = useState<AppView>("lobby");
  const [activeIndex, setActiveIndex] = useState<number | null>(null);
  const [booting, setBooting] = useState(configured);
  const [starting, setStarting] = useState(false);
  const [cancellingSearch, setCancellingSearch] = useState(false);
  const [searchStartedAt, setSearchStartedAt] = useState<number | null>(null);
  const [searchClock, setSearchClock] = useState(0);
  const [waitingPromptIndex, setWaitingPromptIndex] = useState<number | null>(
    null,
  );
  const [matchStatus, setMatchStatus] = useState<"connecting" | "searching">(
    "connecting",
  );
  const [endingChat, setEndingChat] = useState(false);
  const [roomAction, setRoomAction] = useState<"next" | "report" | null>(null);
  const [currentUserId, setCurrentUserId] = useState<string | null>(null);
  const [room, setRoom] = useState<ChatRoom | null>(null);
  const [peerUserId, setPeerUserId] = useState<string | null>(null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [language, setLanguage] = useState<string>(
    () =>
      LANGUAGES.find((option) => option.value === initialStart?.language)
        ?.value ?? locale,
  );
  const [country, setCountry] = useState<MatchCountry>(
    () => {
      if (isMatchCountry(initialStart?.country)) return initialStart.country;
      return (
        readMatchCountry() ??
        initialCountry ??
        getBrowserMatchCountry() ??
        ""
      );
    },
  );
  const [selectedOpeningPrompt, setSelectedOpeningPrompt] = useState("");
  const [chatPromptsOpen, setChatPromptsOpen] = useState(true);
  const [chatPromptIndexes, setChatPromptIndexes] = useState([0, 1, 2]);
  const [draft, setDraft] = useState("");
  const [sending, setSending] = useState(false);
  const [emojiPickerOpen, setEmojiPickerOpen] = useState(false);
  const [partnerTyping, setPartnerTyping] = useState(false);
  const [partnerOnline, setPartnerOnline] = useState(false);
  const [partnerCountry, setPartnerCountry] = useState<string | null>(null);
  const [partnerDisplayName, setPartnerDisplayName] = useState<string | null>(
    null,
  );
  const [partnerUsername, setPartnerUsername] = useState<string | null>(null);
  const [partnerStarred, setPartnerStarred] = useState(false);
  const [peerChatPassport, setPeerChatPassport] =
    useState<PeerChatPassport | null>(null);
  const [peerPassportLoading, setPeerPassportLoading] = useState(false);
  const [peerPassportError, setPeerPassportError] = useState(false);
  const [peerPassportRetry, setPeerPassportRetry] = useState(0);
  const [onlineCount, setOnlineCount] = useState(0);
  const [onlineMenuOpen, setOnlineMenuOpen] = useState(false);
  const [chatToolsOpen, setChatToolsOpen] = useState(false);
  const [realtimeStatus, setRealtimeStatus] =
    useState<RealtimeStatus>("connecting");
  const [endedMessageCount, setEndedMessageCount] = useState<number | null>(
    null,
  );
  const [endedSummaryLoading, setEndedSummaryLoading] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [announcementText, setAnnouncementText] = useState("");
  const [announcementType, setAnnouncementType] = useState<
    "info" | "warning" | "urgent"
  >("info");
  const [announcementExpiresAt, setAnnouncementExpiresAt] = useState<
    string | null
  >(null);
  const [maintenanceMode, setMaintenanceMode] = useState(false);
  const [readOnlyMode, setReadOnlyMode] = useState(false);
  const [allowGuestLogin, setAllowGuestLogin] = useState(true);
  const [userWarnings, setUserWarnings] = useState<UserWarning[]>([]);
  const [acknowledgingWarningId, setAcknowledgingWarningId] = useState<
    string | null
  >(null);
  const [reportOpen, setReportOpen] = useState(false);
  const [reportReason, setReportReason] = useState("");
  const [reporting, setReporting] = useState(false);
  const [passportOpen, setPassportOpen] = useState(false);
  const [profileOpen, setProfileOpen] = useState(false);
  const [usernameRevoked, setUsernameRevoked] = useState(
    onboardingProfile?.usernameCleared === true,
  );
  const [peerProfileOpen, setPeerProfileOpen] = useState(false);
  const [backToTopAnimating, setBackToTopAnimating] = useState(false);
  const passportTriggerRef = useRef<HTMLButtonElement | null>(null);
  const profileTriggerRef = useRef<HTMLButtonElement | null>(null);
  const peerProfileTriggerRef = useRef<HTMLButtonElement | null>(null);
  const peerProfileCloseRef = useRef<HTMLButtonElement | null>(null);
  const chatToolsRef = useRef<HTMLDivElement | null>(null);
  const {
    data: passportData,
    loaded: passportLoaded,
    storageError: passportStorageError,
    recordMessage: recordPassportMessage,
    reset: resetPassport,
  } = useLocalPassport();

  const channelRef = useRef<RealtimeChannel | null>(null);
  const onlineChannelRef = useRef<RealtimeChannel | null>(null);
  const matchPreviewTimeoutRef = useRef<number | null>(null);
  const typingTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const typingThrottleRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const partnerTypingTimeoutRef =
    useRef<ReturnType<typeof setTimeout> | null>(null);
  const ownTypingRef = useRef(false);
  const composerRef = useRef<HTMLTextAreaElement | null>(null);
  const messagesEndRef = useRef<HTMLDivElement | null>(null);
  const searchRequestRef = useRef<Promise<void> | null>(null);
  const openingPromptRef = useRef("");
  const waitingPromptIndexRef = useRef<number | null>(null);
  const passportFocusFrameRef = useRef<number | null>(null);
  const sectionJumpFrameRef = useRef<number | null>(null);
  const sectionJumpTimeoutRef = useRef<number | null>(null);
  const sectionJumpTargetRef = useRef<HTMLElement | null>(null);
  const backToTopTimeoutRef = useRef<number | null>(null);
  const autoStartRequestedRef = useRef(initialStart !== null);
  const autoStartHandledRef = useRef(false);
  const linkedVisitorProfileRef = useRef<string | null>(null);
  const usernameStatusCheckingRef = useRef(false);
  const onboardingProfileRef = useRef(onboardingProfile);

  useEffect(() => {
    onboardingProfileRef.current = onboardingProfile;
  }, [onboardingProfile]);

  const checkVisitorUsernameStatus = useCallback(async () => {
    const currentProfile = onboardingProfileRef.current;
    if (
      !configured ||
      !currentProfile?.username ||
      usernameStatusCheckingRef.current
    ) {
      return;
    }

    usernameStatusCheckingRef.current = true;
    try {
      const visitorId =
        currentProfile.visitorId ?? getOrCreateVisitorId();
      const response = await fetch(
        `/api/onboarding?visitorId=${encodeURIComponent(visitorId)}`,
        {
          cache: "no-store",
          headers: { Accept: "application/json" },
        },
      );
      if (response.status === 404) return;
      if (!response.ok) {
        throw new Error(
          `Visitor username status request failed (${response.status}).`,
        );
      }

      const payload: unknown = await response.json();
      if (
        !isRecord(payload) ||
        typeof payload.usernameCleared !== "boolean"
      ) {
        throw new Error("Visitor username status response was invalid.");
      }
      if (!payload.usernameCleared) return;

      const clearedProfile: OnboardingProfile = {
        ...currentProfile,
        username: null,
        usernameCleared: true,
      };
      onboardingProfileRef.current = clearedProfile;
      if (!onUpdateProfile(clearedProfile)) {
        console.error("Could not persist the cleared visitor username locally.");
      }
      setUsernameRevoked(true);
      setProfileOpen(true);
    } catch (error: unknown) {
      console.error("Could not verify visitor username status", error);
    } finally {
      usernameStatusCheckingRef.current = false;
    }
  }, [configured, onUpdateProfile]);

  useEffect(() => {
    if (!onboardingProfile?.username) return;

    const checkIfVisible = () => {
      if (document.visibilityState === "visible") {
        void checkVisitorUsernameStatus();
      }
    };
    const interval = window.setInterval(checkIfVisible, 30_000);
    const initialCheck = window.setTimeout(
      () => void checkVisitorUsernameStatus(),
      0,
    );
    document.addEventListener("visibilitychange", checkIfVisible);
    window.addEventListener("focus", checkIfVisible);

    return () => {
      window.clearTimeout(initialCheck);
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", checkIfVisible);
      window.removeEventListener("focus", checkIfVisible);
    };
  }, [
    checkVisitorUsernameStatus,
    onboardingProfile?.username,
    onboardingProfile?.visitorId,
  ]);

  const linkVisitorProfile = useCallback(
    async (userId: string, visitorId: string) => {
      const linkKey = `${userId}:${visitorId}`;
      if (linkedVisitorProfileRef.current === linkKey) return;
      linkedVisitorProfileRef.current = linkKey;

      try {
        const { data, error } = await getSupabaseClient().rpc(
          "link_visitor_profile_to_current_user",
          { p_visitor_id: visitorId },
        );
        if (error) throw error;
        if (!data && linkedVisitorProfileRef.current === linkKey) {
          linkedVisitorProfileRef.current = null;
        }
      } catch (error) {
        if (linkedVisitorProfileRef.current === linkKey) {
          linkedVisitorProfileRef.current = null;
        }
        console.error(
          "Could not link visitor profile for chat passport",
          getSupabaseErrorDiagnostic(error),
        );
      }
    },
    [],
  );

  const beginSearchExperience = useCallback(() => {
    const startedAt = Date.now();
    const promptIndex = getNextWaitingPromptIndex(
      waitingPromptIndexRef.current,
    );
    waitingPromptIndexRef.current = promptIndex;
    setSearchStartedAt(startedAt);
    setSearchClock(startedAt);
    setWaitingPromptIndex(promptIndex);
  }, []);

  useEffect(() => {
    if (view !== "searching" || searchStartedAt === null) return;

    const clockTimer = window.setInterval(() => {
      setSearchClock(Date.now());
    }, 1000);
    const promptTimer = window.setInterval(() => {
      const promptIndex = getNextWaitingPromptIndex(
        waitingPromptIndexRef.current,
      );
      waitingPromptIndexRef.current = promptIndex;
      setWaitingPromptIndex(promptIndex);
    }, 9000);

    return () => {
      window.clearInterval(clockTimer);
      window.clearInterval(promptTimer);
    };
  }, [searchStartedAt, view]);

  useEffect(
    () => () => {
      if (passportFocusFrameRef.current !== null) {
        window.cancelAnimationFrame(passportFocusFrameRef.current);
      }
      if (sectionJumpFrameRef.current !== null) {
        window.cancelAnimationFrame(sectionJumpFrameRef.current);
      }
      if (sectionJumpTimeoutRef.current !== null) {
        window.clearTimeout(sectionJumpTimeoutRef.current);
      }
      if (backToTopTimeoutRef.current !== null) {
        window.clearTimeout(backToTopTimeoutRef.current);
      }
      sectionJumpTargetRef.current?.classList.remove(styles.sectionJumpTarget);
    },
    [],
  );

  const sendTyping = useCallback(
    (typing: boolean) => {
      const channel = channelRef.current;
      if (!channel || realtimeStatus !== "connected" || !currentUserId) {
        if (!typing) ownTypingRef.current = false;
        return;
      }

      if (!typing) {
        const wasTyping = ownTypingRef.current;
        ownTypingRef.current = false;
        if (!wasTyping) return;
      } else {
        ownTypingRef.current = true;
      }

      void channel
        .send({
          type: "broadcast",
          event: "typing",
          payload: { user_id: currentUserId, is_typing: typing },
        })
        .then((result) => {
          if (result !== "ok") console.error("Typing broadcast failed", result);
        })
        .catch((broadcastError: unknown) => {
          console.error("Typing broadcast failed", broadcastError);
        });
    },
    [currentUserId, realtimeStatus],
  );

  const stopTyping = useCallback(() => {
    if (typingTimeoutRef.current !== null) {
      clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
    if (typingThrottleRef.current !== null) {
      clearTimeout(typingThrottleRef.current);
      typingThrottleRef.current = null;
    }
    sendTyping(false);
  }, [sendTyping]);

  const closePassport = useCallback(() => {
    setPassportOpen(false);
    if (passportFocusFrameRef.current !== null) {
      window.cancelAnimationFrame(passportFocusFrameRef.current);
    }
    passportFocusFrameRef.current = window.requestAnimationFrame(() => {
      passportFocusFrameRef.current = null;
      passportTriggerRef.current?.focus();
    });
  }, [setPassportOpen]);

  const closeProfile = useCallback(() => {
    setProfileOpen(false);
    window.requestAnimationFrame(() => profileTriggerRef.current?.focus());
  }, []);

  const closePeerProfile = useCallback(() => {
    setPeerProfileOpen(false);
    peerProfileTriggerRef.current?.focus();
  }, []);

  const navigateToSection = useCallback((sectionId: string) => {
    const target = document.getElementById(sectionId);
    if (!target) return;

    sectionJumpTargetRef.current?.classList.remove(styles.sectionJumpTarget);
    if (sectionJumpFrameRef.current !== null) {
      window.cancelAnimationFrame(sectionJumpFrameRef.current);
      sectionJumpFrameRef.current = null;
    }
    if (sectionJumpTimeoutRef.current !== null) {
      window.clearTimeout(sectionJumpTimeoutRef.current);
      sectionJumpTimeoutRef.current = null;
    }

    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    target.scrollIntoView({
      behavior: reducedMotion ? "auto" : "smooth",
      block: "start",
    });
    sectionJumpTargetRef.current = target;
    sectionJumpFrameRef.current = window.requestAnimationFrame(() => {
      sectionJumpFrameRef.current = null;
      target.classList.add(styles.sectionJumpTarget);
      sectionJumpTimeoutRef.current = window.setTimeout(() => {
        target.classList.remove(styles.sectionJumpTarget);
        sectionJumpTimeoutRef.current = null;
        if (sectionJumpTargetRef.current === target) {
          sectionJumpTargetRef.current = null;
        }
      }, 950);
    });
  }, []);

  const scrollBackToTop = useCallback(() => {
    if (backToTopTimeoutRef.current !== null) {
      window.clearTimeout(backToTopTimeoutRef.current);
    }
    setBackToTopAnimating(true);
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    window.scrollTo({
      top: 0,
      behavior: reducedMotion ? "auto" : "smooth",
    });
    backToTopTimeoutRef.current = window.setTimeout(() => {
      backToTopTimeoutRef.current = null;
      setBackToTopAnimating(false);
    }, 900);
  }, []);

  const openRoom = useCallback(
    async (
      roomId: string,
      currentUserId: string,
      canCommit: () => boolean = () => true,
      showMatchPreview = false,
    ) => {
      const { data, error } = await getSupabaseClient()
        .from("chat_rooms")
        .select("*")
        .eq("id", roomId)
        .single();

      if (error) throw error;
      if (!canCommit()) return;

      const peerId =
        data.user_one_id === currentUserId
          ? data.user_two_id
          : data.user_one_id;
      if (
        (data.user_one_id !== currentUserId &&
          data.user_two_id !== currentUserId) ||
        peerId === currentUserId
      ) {
        throw new Error("Chat room does not contain a distinct peer user.");
      }
      const onlinePresence =
        onlineChannelRef.current?.presenceState<{
          user_id: string;
          country?: string | null;
        }>();
      const partnerPresence = onlinePresence
        ? Object.values(onlinePresence)
            .flat()
            .find((presence) => presence.user_id === peerId)
        : undefined;
      const selectedPartnerCountry =
        typeof partnerPresence?.country === "string" &&
        getCountryByCode(partnerPresence.country)
          ? partnerPresence.country
          : null;

      setRoom(data);
      setPeerUserId(peerId);
      setMessages([]);
      setDraft(t(openingPromptRef.current));
      setEmojiPickerOpen(false);
      setPartnerOnline(false);
      setPartnerCountry(selectedPartnerCountry);
      setPartnerDisplayName(null);
      setPartnerUsername(null);
      setPartnerStarred(false);
      setPeerChatPassport(null);
      setPeerPassportError(false);
      setPeerPassportLoading(true);
      setPeerProfileOpen(false);
      setPartnerTyping(false);
      setRealtimeStatus("connecting");
      setEndedMessageCount(null);
      setEndedSummaryLoading(data.status === "ended");

      const reducedMotion =
        typeof window !== "undefined" &&
        window.matchMedia("(prefers-reduced-motion: reduce)").matches;
      if (showMatchPreview && data.status === "active" && !reducedMotion) {
        setView("matched");
        await new Promise<void>((resolve) => {
          matchPreviewTimeoutRef.current = window.setTimeout(() => {
            matchPreviewTimeoutRef.current = null;
            resolve();
          }, 1650);
        });
        setView("chat");
        return;
      }

      setView(data.status === "active" ? "chat" : "ended");
    },
    [setPeerPassportError, setPeerPassportLoading, t],
  );

  useEffect(
    () => () => {
      if (matchPreviewTimeoutRef.current !== null) {
        window.clearTimeout(matchPreviewTimeoutRef.current);
        matchPreviewTimeoutRef.current = null;
      }
    },
    [],
  );

  useEffect(() => {
    if (!configured) return;

    let cancelled = false;

    async function restoreSession() {
      try {
        const client = getSupabaseClient();
        const {
          data: { session },
          error: sessionError,
        } = await client.auth.getSession();

        if (sessionError) throw sessionError;
        if (!session || cancelled) return;

        const currentUserId = session.user.id;
        setCurrentUserId(currentUserId);
        const profileToLink = onboardingProfileRef.current;
        if (profileToLink) {
          await linkVisitorProfile(
            currentUserId,
            profileToLink.visitorId ?? getOrCreateVisitorId(),
          );
        }

        const { data: activeRoom, error: roomError } = await client
          .from("chat_rooms")
          .select("*")
          .eq("status", "active")
          .or(
            `user_one_id.eq.${currentUserId},user_two_id.eq.${currentUserId}`,
          )
          .order("created_at", { ascending: false })
          .limit(1)
          .maybeSingle();

        if (roomError) throw roomError;
        if (activeRoom && !cancelled) {
          await openRoom(activeRoom.id, currentUserId, () => !cancelled);
        }
      } catch (error) {
        if (cancelled) return;
        console.error("Could not restore the Supabase session", error);
        setErrorMessage(
          t("تعذّر استعادة الجلسة السابقة. {detail}").replace("{detail}", t(getErrorMessage(error, t))),
        );
      } finally {
        if (!cancelled) setBooting(false);
      }
    }

    void restoreSession();
    return () => {
      cancelled = true;
    };
  }, [configured, linkVisitorProfile, openRoom, t]);

  useEffect(() => {
    if (!configured || !currentUserId || !onboardingProfile) return;
    void linkVisitorProfile(
      currentUserId,
      onboardingProfile.visitorId ?? getOrCreateVisitorId(),
    );
  }, [configured, currentUserId, linkVisitorProfile, onboardingProfile]);

  useEffect(() => {
    if (!configured) return;

    let cancelled = false;
    const client = getSupabaseClient();

    async function loadRuntimeStatus() {
      const { data, error } = await client.rpc("get_public_runtime_status");
      if (error) {
        const fallback = await client.rpc("get_public_announcement");
        if (fallback.error) {
          console.error("Could not load public runtime status or announcement", {
            runtimeStatus: {
              code: error.code,
              message: error.message,
              details: error.details,
              hint: error.hint,
            },
            announcement: {
              code: fallback.error.code,
              message: fallback.error.message,
              details: fallback.error.details,
              hint: fallback.error.hint,
            },
          });
          return;
        }
        if (!cancelled) {
          setAnnouncementText(fallback.data?.trim() ?? "");
          setMaintenanceMode(false);
          setReadOnlyMode(false);
          setAllowGuestLogin(true);
          setAnnouncementType("info");
          setAnnouncementExpiresAt(null);
        }
      } else {
        const status = data[0];
        if (!cancelled && status) {
          setAnnouncementText(status.announcement_text?.trim() ?? "");
          setMaintenanceMode(status.maintenance_mode);
          setReadOnlyMode(status.read_only_mode);
          setAllowGuestLogin(status.allow_guest_login);
          setAnnouncementType(status.announcement_type);
          setAnnouncementExpiresAt(status.announcement_expires_at);
        }
      }
    }

    const refreshVisibleStatus = () => {
      if (document.visibilityState === "visible") {
        void loadRuntimeStatus().catch((error: unknown) => {
          console.error(
            "Could not refresh public runtime status",
            error instanceof Error ? error.message : String(error),
          );
        });
      }
    };
    void loadRuntimeStatus().catch((error: unknown) => {
      console.error(
        "Could not load public runtime status",
        error instanceof Error ? error.message : String(error),
      );
    });
    const timer = window.setInterval(refreshVisibleStatus, 30_000);
    document.addEventListener("visibilitychange", refreshVisibleStatus);

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshVisibleStatus);
    };
  }, [configured]);

  useEffect(() => {
    if (!announcementText || !announcementExpiresAt) return;
    const expiresAt = Date.parse(announcementExpiresAt);
    if (!Number.isFinite(expiresAt)) return;

    let timer: number | undefined;
    const expireAnnouncement = () => {
      const remaining = expiresAt - Date.now();
      if (remaining <= 0) {
        setAnnouncementText("");
        return;
      }
      timer = window.setTimeout(
        expireAnnouncement,
        Math.min(remaining, 2_147_000_000),
      );
    };

    expireAnnouncement();
    return () => {
      if (timer !== undefined) window.clearTimeout(timer);
    };
  }, [announcementExpiresAt, announcementText]);

  useEffect(() => {
    if (!configured || !currentUserId) return;

    let active = true;
    const client = getSupabaseClient();
    const loadWarnings = async () => {
      const { data, error } = await client
        .from("user_warnings")
        .select("*")
        .order("created_at", { ascending: false })
        .limit(20);
      if (error) {
        console.error("Could not load user warnings", error);
        return;
      }
      if (active) setUserWarnings(data);
    };

    void loadWarnings().catch((error: unknown) => {
      console.error("Could not load user warnings", error);
    });

    const channel = client
      .channel(`wanas:user-warnings:${currentUserId}`, {
        config: { private: true },
      })
      .on(
        "broadcast",
        { event: "warning_changed" },
        () => {
          void loadWarnings().catch((error: unknown) => {
            console.error("Could not refresh user warnings", error);
          });
        },
      )
      .subscribe((status) => {
        if (status === "CHANNEL_ERROR" || status === "TIMED_OUT") {
          console.error("Realtime warning notifications are unavailable.");
        }
      });

    return () => {
      active = false;
      void client.removeChannel(channel);
    };
  }, [configured, currentUserId]);

  useEffect(() => {
    if (!configured || !currentUserId) return;

    const client = getSupabaseClient();
    const onlineChannel = client.channel("wanas:presence", {
      config: {
        private: true,
        presence: { key: currentUserId },
      },
    });

    onlineChannelRef.current = onlineChannel;

    const updateOnlineCount = () => {
      const state = onlineChannel.presenceState<{ user_id: string }>();
      const uniqueUserIds = new Set(
        Object.values(state)
          .flat()
          .map((presence) => presence.user_id)
          .filter((id): id is string => typeof id === "string"),
      );
      setOnlineCount(uniqueUserIds.size);
    };

    onlineChannel
      .on("presence", { event: "sync" }, updateOnlineCount)
      .on("presence", { event: "join" }, updateOnlineCount)
      .on("presence", { event: "leave" }, updateOnlineCount)
      .subscribe((status) => {
        if (status !== "SUBSCRIBED") return;
        void onlineChannel
          .track({ user_id: currentUserId, country: country || null })
          .catch((trackError: unknown) => {
            console.error("Could not publish global online presence", trackError);
          });
      });

    return () => {
      if (onlineChannelRef.current === onlineChannel) {
        onlineChannelRef.current = null;
      }
      setOnlineCount(0);
      setOnlineMenuOpen(false);
      void client.removeChannel(onlineChannel);
    };
  }, [configured, country, currentUserId]);

  useEffect(() => {
    if (view !== "searching" || currentUserId === null) return;
    const matchingUserId = currentUserId;

    let cancelled = false;
    let timer: ReturnType<typeof setTimeout> | undefined;

    async function checkForMatch() {
      try {
        const { data, error } = await getSupabaseClient().rpc(
          "match_stranger",
          {
            p_language: language,
            p_country: country || null,
          },
        );

        if (error) throw error;

        if (cancelled) {
          const result = data[0];
          const client = getSupabaseClient();
          const { error: queueError } = await client
            .from("waiting_queue")
            .delete()
            .eq("user_id", matchingUserId);

          if (queueError) {
            console.error(
              "Could not clear the cancelled queue entry",
              queueError,
            );
          }
          if (result?.room_id) {
            const { error: endError } = await client.rpc("end_chat_room", {
              p_room_id: result.room_id,
            });
            if (endError) {
              console.error(
                "Could not close a match after cancellation",
                endError,
              );
            }
          }
          return;
        }

        const match = data[0];
        if (match?.room_id) {
          await openRoom(
            match.room_id,
            matchingUserId,
            () => !cancelled,
            true,
          );
          return;
        }

        setMatchStatus("searching");
        timer = setTimeout(() => {
          if (cancelled) return;
          runMatchCheck();
        }, 2500);
      } catch (error) {
        if (cancelled) return;
        console.error("Stranger matching failed", error);
        const detail = getErrorMessage(error, t);
        setErrorMessage(
          detail.includes("READ_ONLY_MODE")
            ? t("وضع القراءة فقط مفعل؛ لا يمكن بدء محادثات جديدة.")
            : detail.includes("GUEST_LOGIN_DISABLED")
              ? t("بدء جلسات الضيوف متوقف حاليًا.")
              : detail.includes("MATCH_CAPACITY_REACHED")
                ? t("بلغت المنصة الحد الأقصى للمستخدمين النشطين. حاول مجددًا لاحقًا.")
                : detail.includes("RATE_LIMIT_MATCH")
                  ? t("انتظر قليلًا قبل بدء بحث جديد.")
                  : detail.includes("maintenance") ||
                      detail.includes("المطابقة متوقفة مؤقتًا بسبب الصيانة")
                    ? t("المطابقة متوقفة مؤقتًا بسبب أعمال الصيانة.")
                    : t("تعذّر البحث عن شريك. تحقّق من اتصال المنصة بقاعدة البيانات. {detail}").replace("{detail}", t(detail)),
        );
        setView("lobby");
      }
    }

    function runMatchCheck() {
      const request = checkForMatch();
      searchRequestRef.current = request;
      void request.finally(() => {
        if (searchRequestRef.current === request) {
          searchRequestRef.current = null;
        }
      });
    }

    runMatchCheck();
    return () => {
      cancelled = true;
      if (timer) clearTimeout(timer);
    };
  }, [country, currentUserId, language, openRoom, t, view]);

  useEffect(() => {
    if (
      view !== "chat" ||
      room === null ||
      !peerUserId ||
      !currentUserId ||
      peerUserId === currentUserId
    ) {
      return;
    }
    const activeRoom = room;

    let cancelled = false;
    const client = getSupabaseClient();
    const channel = client.channel(`room:${activeRoom.id}`, {
      config: {
        private: true,
        presence: { key: currentUserId },
      },
    });

    ownTypingRef.current = false;
    if (typingThrottleRef.current !== null) {
      clearTimeout(typingThrottleRef.current);
      typingThrottleRef.current = null;
    }
    channelRef.current = channel;

    const clearPartnerTyping = () => {
      setPartnerTyping(false);
      if (partnerTypingTimeoutRef.current !== null) {
        clearTimeout(partnerTypingTimeoutRef.current);
        partnerTypingTimeoutRef.current = null;
      }
    };

    channel
      .on(
        "postgres_changes",
        {
          event: "INSERT",
          schema: "public",
          table: "messages",
          filter: `room_id=eq.${activeRoom.id}`,
        },
        (payload) => {
          const message = readChatMessage(payload.new);
          if (message) {
            if (message.sender_id === peerUserId) clearPartnerTyping();
            setMessages((current) => mergeMessages(current, [message]));
            recordPassportMessage(message.room_id, message.created_at);
          }
        },
      )
      .on(
        "postgres_changes",
        {
          event: "UPDATE",
          schema: "public",
          table: "chat_rooms",
          filter: `id=eq.${activeRoom.id}`,
        },
        (payload) => {
          if (!isRecord(payload.new) || payload.new.status !== "ended") return;

          const endedAt =
            typeof payload.new.ended_at === "string"
              ? payload.new.ended_at
              : null;
          setRoom((current) =>
            current
              ? { ...current, status: "ended", ended_at: endedAt }
              : current,
          );
          setEndedMessageCount(null);
          setEndedSummaryLoading(true);
          setErrorMessage(null);
          clearPartnerTyping();
          setPartnerDisplayName(null);
          setPartnerUsername(null);
          setPartnerStarred(false);
          setPeerProfileOpen(false);
          setView("ended");
        },
      )
      .on("broadcast", { event: "typing" }, ({ payload }) => {
        if (!isRecord(payload) || payload.user_id !== peerUserId) return;

        const typing = payload.is_typing === true;
        if (!typing) {
          clearPartnerTyping();
          return;
        }

        setPartnerTyping(true);
        if (partnerTypingTimeoutRef.current !== null) {
          clearTimeout(partnerTypingTimeoutRef.current);
        }
        partnerTypingTimeoutRef.current = setTimeout(() => {
          partnerTypingTimeoutRef.current = null;
          setPartnerTyping(false);
        }, 2200);
      })
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState<{
          user_id: string;
          country?: string | null;
          display_name?: string | null;
          username?: string | null;
          is_starred?: boolean;
        }>();
        const presentUsers = Object.values(state).flat();
        const partnerPresence =
          peerUserId !== currentUserId
            ? presentUsers.find(
                (presence) => presence.user_id === peerUserId,
              )
            : undefined;
        const isPartnerOnline = partnerPresence !== undefined;
        setPartnerOnline(isPartnerOnline);
        setPartnerCountry(
          partnerPresence && typeof partnerPresence.country === "string"
            ? partnerPresence.country
            : null,
        );
        setPartnerDisplayName(
          partnerPresence &&
            typeof partnerPresence.display_name === "string" &&
            partnerPresence.display_name.length <= 40
            ? partnerPresence.display_name
            : null,
        );
        setPartnerUsername(
          partnerPresence &&
            typeof partnerPresence.username === "string" &&
          ONBOARDING_USERNAME_PATTERN.test(partnerPresence.username)
            ? partnerPresence.username
            : null,
        );
        setPartnerStarred(partnerPresence?.is_starred === true);
        if (!isPartnerOnline) clearPartnerTyping();
      })
      .subscribe((status, subscribeError) => {
        if (cancelled) return;

        if (status === "SUBSCRIBED") {
          setRealtimeStatus("connected");
          // Optional identity is sent only to the current room, never global presence.
          const visibleIdentity =
            onboardingProfile?.showName &&
            onboardingProfile.displayName &&
            onboardingProfile.username
              ? {
                  display_name: onboardingProfile.displayName,
                  username: onboardingProfile.username,
                }
              : {};
          const visitorId =
            onboardingProfile?.visitorId ?? getOrCreateVisitorId();
          void (async () => {
            let isStarred = false;
            try {
              const { data: starStatus, error: starStatusError } =
                await client.rpc("get_public_visitor_star", {
                  p_visitor_id: visitorId,
                });
              if (starStatusError) {
                console.error("Could not load visitor star status", {
                  code: starStatusError.code,
                  message: starStatusError.message,
                  details: starStatusError.details,
                  hint: starStatusError.hint,
                });
              } else if (typeof starStatus === "boolean") {
                isStarred = starStatus;
              }
            } catch (starStatusError: unknown) {
              console.error("Could not load visitor star status", starStatusError);
            }

            const result = await channel.track({
              user_id: currentUserId,
              is_starred: isStarred,
              country: country || null,
              ...visibleIdentity,
            });
            if (result !== "ok") {
              console.error("Could not publish chat presence", result);
            }
          })().catch((trackError: unknown) => {
            console.error("Could not publish chat presence", trackError);
          });
          return;
        }

        if (
          status === "CHANNEL_ERROR" ||
          status === "TIMED_OUT" ||
          status === "CLOSED"
        ) {
          setRealtimeStatus("disconnected");
          clearPartnerTyping();
          if (subscribeError) {
            console.error("Supabase Realtime channel failed", subscribeError);
            setErrorMessage(
              t("انقطع الاتصال اللحظي. تحقّق من الاتصال وسياسات الأمان."),
            );
          }
        }
      });

    async function loadMessages() {
      const { data, error } = await client
        .from("messages")
        .select("*")
        .eq("room_id", activeRoom.id)
        .order("created_at", { ascending: true });

      if (cancelled) return;
      if (error) {
        console.error("Could not load chat messages", error);
        setErrorMessage(t("تعذّر تحميل الرسائل. {detail}").replace("{detail}", t(getErrorMessage(error, t))));
        return;
      }

      for (const message of data) {
        recordPassportMessage(message.room_id, message.created_at);
      }
      setMessages((current) => mergeMessages(current, data));
    }

    void loadMessages();

    return () => {
      cancelled = true;
      if (typingTimeoutRef.current !== null) {
        clearTimeout(typingTimeoutRef.current);
        typingTimeoutRef.current = null;
      }
      if (ownTypingRef.current) {
        ownTypingRef.current = false;
        void channel
          .send({
            type: "broadcast",
            event: "typing",
            payload: { user_id: currentUserId, is_typing: false },
          })
          .then((result) => {
            if (result !== "ok") {
              console.error("Could not clear chat typing status", result);
            }
          })
          .catch((broadcastError: unknown) => {
            console.error("Could not clear chat typing status", broadcastError);
          });
      }
      if (typingThrottleRef.current !== null) {
        clearTimeout(typingThrottleRef.current);
        typingThrottleRef.current = null;
      }
      if (partnerTypingTimeoutRef.current !== null) {
        clearTimeout(partnerTypingTimeoutRef.current);
        partnerTypingTimeoutRef.current = null;
      }
      setPartnerTyping(false);
      if (channelRef.current === channel) channelRef.current = null;
      void client.removeChannel(channel);
    };
  }, [
    country,
    onboardingProfile,
    peerUserId,
    recordPassportMessage,
    room,
    t,
    currentUserId,
    view,
  ]);

  useEffect(() => {
    if (view !== "ended" || !room) return;

    const activeRoom = room;
    let cancelled = false;

    async function loadEndedMessages() {
      const { data, error } = await getSupabaseClient()
        .from("messages")
        .select("*")
        .eq("room_id", activeRoom.id)
        .order("created_at", { ascending: true });

      if (cancelled) return;
      if (error) {
        console.error("Could not load the ended chat summary", error);
        setErrorMessage(
          t("تعذّر تحميل ملخص المحادثة. {detail}").replace("{detail}", t(getErrorMessage(error, t))),
        );
        setEndedSummaryLoading(false);
        return;
      }

      for (const message of data) {
        recordPassportMessage(message.room_id, message.created_at);
      }
      setMessages((current) => mergeMessages(current, data));
      setEndedMessageCount(data.length);
      setEndedSummaryLoading(false);
    }

    void loadEndedMessages();
    return () => {
      cancelled = true;
    };
  }, [recordPassportMessage, room, t, view]);

  useEffect(() => {
    const reducedMotion = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    messagesEndRef.current?.scrollIntoView({
      behavior: reducedMotion ? "auto" : "smooth",
      block: "end",
    });
  }, [messages, partnerTyping]);

  useEffect(() => {
    if (!notice) return;
    const timeout = window.setTimeout(
      () => setNotice(null),
      NOTICE_DURATION_MS,
    );
    return () => window.clearTimeout(timeout);
  }, [notice]);

  useLayoutEffect(() => {
    const textarea = composerRef.current;
    if (!textarea || view !== "chat") return;

    if (!draft) {
      textarea.style.height = "";
      textarea.style.overflowY = "";
      return;
    }

    textarea.style.height = "auto";
    const height = Math.min(textarea.scrollHeight, 140);
    textarea.style.height = `${height}px`;
    textarea.style.overflowY =
      textarea.scrollHeight > 140 ? "auto" : "hidden";
  }, [draft, view]);

  useEffect(() => {
    if (!reportOpen) return;

    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape" && !reporting) setReportOpen(false);
    }

    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [reportOpen, reporting]);

  useEffect(() => {
    if (!peerProfileOpen) return;

    peerProfileCloseRef.current?.focus();
    function closeOnEscape(event: KeyboardEvent) {
      if (event.key === "Escape") closePeerProfile();
    }

    window.addEventListener("keydown", closeOnEscape);
    return () => window.removeEventListener("keydown", closeOnEscape);
  }, [closePeerProfile, peerProfileOpen]);

  useEffect(() => {
    if (
      !room ||
      !currentUserId ||
      !peerUserId ||
      peerUserId === currentUserId ||
      (view !== "chat" && view !== "ended")
    ) {
      return;
    }

    let cancelled = false;
    void (async () => {
      try {
        const { data, error } = await getSupabaseClient().rpc(
          "get_peer_chat_passport",
          { p_room_id: room.id },
        );
        if (error) throw error;

        const passport = readPeerChatPassport(data);
        if (!passport) {
          throw new Error("Chat passport RPC returned an invalid response.");
        }
        if (!cancelled) setPeerChatPassport(passport);
      } catch (error) {
        if (cancelled) return;
        console.error(
          "Could not load peer chat passport",
          getSupabaseErrorDiagnostic(error),
        );
        setPeerPassportError(true);
      } finally {
        if (!cancelled) setPeerPassportLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [
    currentUserId,
    peerPassportRetry,
    peerUserId,
    room,
    view,
  ]);

  useEffect(() => {
    if (!onlineMenuOpen && !chatToolsOpen) return;

    function closeChatMenus(event: KeyboardEvent) {
      if (event.key === "Escape") {
        setOnlineMenuOpen(false);
        setChatToolsOpen(false);
      }
    }

    window.addEventListener("keydown", closeChatMenus);
    return () => window.removeEventListener("keydown", closeChatMenus);
  }, [chatToolsOpen, onlineMenuOpen]);

  useEffect(() => {
    if (!chatToolsOpen) return;

    function closeChatToolsOnOutsideClick(event: PointerEvent) {
      if (
        event.target instanceof Node &&
        !chatToolsRef.current?.contains(event.target)
      ) {
        setChatToolsOpen(false);
        setOnlineMenuOpen(false);
      }
    }

    document.addEventListener("pointerdown", closeChatToolsOnOutsideClick);
    return () =>
      document.removeEventListener("pointerdown", closeChatToolsOnOutsideClick);
  }, [chatToolsOpen]);

  const startSearch = useCallback(async (startFreshConversation = false) => {
    if (!configured || starting || booting || cancellingSearch) return;
    if (usernameRevoked) {
      setProfileOpen(true);
      setErrorMessage(t("يجب تعيين يوزر جديد قبل بدء محادثة أخرى."));
      return;
    }
    if (readOnlyMode) {
      setErrorMessage(t("وضع القراءة فقط مفعل؛ لا يمكن بدء محادثات جديدة."));
      return;
    }
    if (maintenanceMode) {
      setErrorMessage(t("المطابقة متوقفة مؤقتًا بسبب أعمال الصيانة."));
      return;
    }

    setStarting(true);
    setErrorMessage(null);
    setNotice(null);
    let creatingGuestSession = false;

    try {
      const client = getSupabaseClient();
      const {
        data: { session },
        error: sessionError,
      } = await client.auth.getSession();
      if (sessionError) throw sessionError;

      let currentUserId = session?.user.id;
      let accessToken = session?.access_token;
      if (!currentUserId) {
        if (!allowGuestLogin) {
          throw new Error(t("بدء جلسات الضيوف متوقف حاليًا."));
        }
        creatingGuestSession = true;
        const { data, error } = await client.auth.signInAnonymously();
        if (error) throw error;
        currentUserId = data.user?.id;
        accessToken = data.session?.access_token;
        creatingGuestSession = false;
      }

      if (!currentUserId || !accessToken) {
        throw new Error(t("تعذّر إنشاء جلسة ضيف."));
      }

      await checkIpBeforeMatch(accessToken, locale, t);
      if (onboardingProfile) {
        await linkVisitorProfile(
          currentUserId,
          onboardingProfile.visitorId ?? getOrCreateVisitorId(),
        );
      }

      if (startFreshConversation) {
        const { error: queueError } = await client
          .from("waiting_queue")
          .delete()
          .eq("user_id", currentUserId);
        if (queueError) throw queueError;

        const { data: activeRoom, error: roomError } = await client
          .from("chat_rooms")
          .select("id")
          .eq("status", "active")
          .or(`user_one_id.eq.${currentUserId},user_two_id.eq.${currentUserId}`)
          .limit(1)
          .maybeSingle();
        if (roomError) throw roomError;

        if (activeRoom) {
          const { error: endError } = await client.rpc("end_chat_room", {
            p_room_id: activeRoom.id,
          });
          if (endError) throw endError;
        }
      }

      setCurrentUserId(currentUserId);
      setRoom(null);
      setPeerUserId(null);
      setPeerProfileOpen(false);
      setMessages([]);
      setPeerChatPassport(null);
      setPeerPassportError(false);
      setPeerPassportLoading(false);
      setDraft("");
      setEmojiPickerOpen(false);
      setPartnerOnline(false);
      setPartnerCountry(null);
      setPartnerDisplayName(null);
      setPartnerUsername(null);
      setPartnerStarred(false);
      setPartnerTyping(false);
      setRealtimeStatus("connecting");
      setEndedMessageCount(null);
      setEndedSummaryLoading(false);
      setMatchStatus("connecting");
      beginSearchExperience();
      setView("searching");
    } catch (error) {
      console.error("Could not start matchmaking", error);
      const detail = getErrorMessage(error, t);
      if (detail.includes("بدء جلسات الضيوف متوقف حاليًا")) {
        setErrorMessage(detail);
      } else {
        setErrorMessage(
          creatingGuestSession
            ? t("تعذّر بدء جلسة الضيف. تحقّق من إعداد جلسات الضيوف لدى المنصة. {detail}").replace("{detail}", t(detail))
            : t("تعذّر بدء البحث. {detail}").replace("{detail}", t(detail)),
        );
      }
    } finally {
      setStarting(false);
    }
  }, [
    booting,
    cancellingSearch,
    configured,
    beginSearchExperience,
    allowGuestLogin,
    locale,
    linkVisitorProfile,
    maintenanceMode,
    readOnlyMode,
    onboardingProfile,
    setPeerPassportError,
    setPeerPassportLoading,
    starting,
    t,
    usernameRevoked,
  ]);

  useEffect(() => {
    if (
      !configured ||
      booting ||
      starting ||
      !autoStartRequestedRef.current ||
      autoStartHandledRef.current
    ) {
      return;
    }

    autoStartRequestedRef.current = false;
    autoStartHandledRef.current = true;
    const url = new URL(window.location.href);
    url.searchParams.delete("start");
    url.searchParams.delete("language");
    url.searchParams.delete("country");
    window.history.replaceState(
      window.history.state,
      "",
      `${url.pathname}${url.search}${url.hash}`,
    );
    void startSearch(true);
  }, [booting, configured, startSearch, starting]);

  const cancelSearch = useCallback(async () => {
    if (cancellingSearch) return;
    setCancellingSearch(true);
    setView("lobby");
    setNotice(null);
    setErrorMessage(null);

    try {
      const pendingRequest = searchRequestRef.current;
      if (pendingRequest) await pendingRequest;

      if (currentUserId && configured) {
        const client = getSupabaseClient();
        const { error: queueError } = await client
          .from("waiting_queue")
          .delete()
          .eq("user_id", currentUserId);
        if (queueError) throw queueError;

        const { data: activeRoom, error: roomError } = await client
          .from("chat_rooms")
          .select("id")
          .eq("status", "active")
          .or(
            `user_one_id.eq.${currentUserId},user_two_id.eq.${currentUserId}`,
          )
          .limit(1)
          .maybeSingle();
        if (roomError) throw roomError;

        if (activeRoom) {
          const { error: endError } = await client.rpc("end_chat_room", {
            p_room_id: activeRoom.id,
          });
          if (endError) throw endError;
        }
      }

      setNotice(t("تم إلغاء البحث."));
    } catch (error) {
      console.error("Could not cancel matchmaking", error);
      setErrorMessage(t("تعذّر إلغاء البحث. {detail}").replace("{detail}", t(getErrorMessage(error, t))));
    } finally {
      setCancellingSearch(false);
    }
  }, [cancellingSearch, configured, currentUserId, t]);

  const moveToNext = async () => {
    if (!room || roomAction || endingChat) return;
    if (readOnlyMode) {
      setErrorMessage(t("وضع القراءة فقط مفعل؛ لا يمكن بدء محادثات جديدة."));
      return;
    }
    if (maintenanceMode) {
      setErrorMessage(t("المطابقة متوقفة مؤقتًا بسبب أعمال الصيانة."));
      return;
    }

    stopTyping();
    setEmojiPickerOpen(false);
    setRoomAction("next");
    setErrorMessage(null);

    try {
      const { error } = await getSupabaseClient().rpc("end_chat_room", {
        p_room_id: room.id,
      });
      if (error) throw error;

      setRoom(null);
      setPeerUserId(null);
      setPeerProfileOpen(false);
      setMessages([]);
      setDraft("");
      setPartnerOnline(false);
      setPartnerCountry(null);
      setPartnerDisplayName(null);
      setPartnerUsername(null);
      setPartnerStarred(false);
      setPartnerTyping(false);
      setEndedMessageCount(null);
      setEndedSummaryLoading(false);
      setMatchStatus("connecting");
      setView("lobby");

      const {
        data: { session },
        error: sessionError,
      } = await getSupabaseClient().auth.getSession();
      if (sessionError) throw sessionError;
      if (!session?.access_token) {
        throw new Error(t("انتهت جلسة المستخدم؛ سجّل الدخول مجددًا."));
      }
      await checkIpBeforeMatch(session.access_token, locale, t);
      beginSearchExperience();
      setView("searching");
    } catch (error) {
      console.error("Could not move to the next stranger", error);
      setView("lobby");
      setErrorMessage(t("تعذّر بدء بحث جديد. {detail}").replace("{detail}", t(getErrorMessage(error, t))));
    } finally {
      setRoomAction(null);
    }
  };

  const leaveCurrentRoom = async () => {
    if (!room || endingChat || roomAction) return;

    stopTyping();
    setEmojiPickerOpen(false);
    setEndingChat(true);
    setErrorMessage(null);

    try {
      const { error } = await getSupabaseClient().rpc("end_chat_room", {
        p_room_id: room.id,
      });
      if (error) throw error;

      setRoom(null);
      setPeerUserId(null);
      setPeerProfileOpen(false);
      setMessages([]);
      setDraft("");
      setPartnerOnline(false);
      setPartnerCountry(null);
      setPartnerTyping(false);
      setEndedMessageCount(null);
      setEndedSummaryLoading(false);
      setView("lobby");
      setNotice(t("تم إنهاء الاتصال."));
    } catch (error) {
      console.error("Could not leave the current chat", error);
      setErrorMessage(t("تعذّر إنهاء المحادثة. {detail}").replace("{detail}", t(getErrorMessage(error, t))));
    } finally {
      setEndingChat(false);
    }
  };

  const submitReport = async () => {
    if (!room || !reportReason || reporting || endingChat) return;

    stopTyping();
    setEmojiPickerOpen(false);
    setReporting(true);
    setErrorMessage(null);

    try {
      const { error } = await getSupabaseClient().rpc(
        "report_and_block_stranger",
        {
          p_room_id: room.id,
          p_reason: reportReason,
        },
      );
      if (error) throw error;

      setReportOpen(false);
      setReportReason("");
      setRoom(null);
      setPeerUserId(null);
      setPeerProfileOpen(false);
      setMessages([]);
      setPartnerTyping(false);
      setPartnerCountry(null);
      setEndedMessageCount(null);
      setEndedSummaryLoading(false);
      setView("lobby");
      setNotice(
        view === "chat"
          ? t("تم استلام البلاغ وحظر هذا الحساب وإنهاء المحادثة.")
          : t("تم استلام البلاغ وحظر هذا الحساب."),
      );
    } catch (error) {
      console.error("Could not report and block the chat participant", error);
      const detail = getErrorMessage(error, t);
      setErrorMessage(
        detail.includes(
          "You cannot report a participant outside your active chat room.",
        )
          ? t("تعذّر إرسال البلاغ بسبب إعداد قديم لقاعدة البيانات. يُرجى تحديث إعدادات البلاغات على الخادم ثم إعادة المحاولة.")
          : t("تعذّر إرسال البلاغ. {detail}").replace("{detail}", t(detail)),
      );
    } finally {
      setReporting(false);
    }
  };

  const changeDraft = (value: string) => {
    setDraft(value);

    if (typingTimeoutRef.current !== null) {
      clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = null;
    }
    if (!value.trim()) {
      stopTyping();
      return;
    }

    if (typingThrottleRef.current === null) {
      sendTyping(true);
      typingThrottleRef.current = setTimeout(() => {
        typingThrottleRef.current = null;
      }, 900);
    }
    typingTimeoutRef.current = setTimeout(() => stopTyping(), 1200);
  };

  const submitMessage = async (messageText: string) => {
    const body = messageText.trim();
    if (!room || !currentUserId || view !== "chat" || !body || sending) return;
    if (body.length > 5000) {
      setErrorMessage(t("الرسالة أطول من الحد المسموح (5000 حرف)."));
      return;
    }

    setSending(true);
    setErrorMessage(null);
    stopTyping();
    setEmojiPickerOpen(false);

    try {
      const client = getSupabaseClient();
      const {
        data: { user },
        error: userError,
      } = await client.auth.getUser();
      if (userError) throw userError;
      if (!user || user.id !== currentUserId) {
        throw new Error(t("انتهت جلسة المستخدم؛ سجّل الدخول مجددًا."));
      }

      const { data: activeRoom, error: roomError } = await client
        .from("chat_rooms")
        .select("id,user_one_id,user_two_id,status,expires_at")
        .eq("id", room.id)
        .eq("status", "active")
        .gt("expires_at", new Date().toISOString())
        .or(`user_one_id.eq.${user.id},user_two_id.eq.${user.id}`)
        .maybeSingle();
      if (roomError) throw roomError;
      if (
        !activeRoom ||
        (activeRoom.user_one_id !== user.id &&
          activeRoom.user_two_id !== user.id)
      ) {
        throw new Error(
          t("انتهت هذه الجلسة. يمكنك بدء بحث جديد، وستبقى الرسائل السابقة ظاهرة هنا."),
        );
      }

      const { data, error } = await client
        .from("messages")
        .insert({
          room_id: room.id,
          sender_id: user.id,
          body,
        })
        .select("*")
        .single();

      if (error) throw error;
      setMessages((current) => mergeMessages(current, [data]));
      recordPassportMessage(data.room_id, data.created_at);
      setDraft("");
      if (composerRef.current) {
        composerRef.current.style.height = "";
        composerRef.current.style.overflowY = "";
      }
      openingPromptRef.current = "";
      setSelectedOpeningPrompt("");
    } catch (error) {
      const isErrorRecord = isRecord(error);
      console.error("Could not send chat message", {
        name: error instanceof Error ? error.name : undefined,
        message:
          isErrorRecord && typeof error.message === "string"
            ? error.message
            : error instanceof Error
              ? error.message
              : String(error),
        code: isErrorRecord ? error.code : undefined,
        details: isErrorRecord ? error.details : undefined,
        hint: isErrorRecord ? error.hint : undefined,
        status: isErrorRecord
          ? error.status ?? error.statusCode
          : undefined,
        stack: error instanceof Error ? error.stack : undefined,
      });
      const detail = getErrorMessage(error, t);
      setErrorMessage(
        detail.includes("CONTENT_BLOCKED")
          ? t("لم تُرسل الرسالة لأنها تتضمن كلمة أو رابطًا غير مسموح به. جرّب صياغة أخرى.")
          : detail.includes("RATE_LIMIT_MESSAGES")
            ? t("أرسلت رسائل بسرعة. انتظر قليلًا ثم حاول مجددًا.")
            : t("تعذّر إرسال الرسالة. {detail}").replace("{detail}", t(detail)),
      );
    } finally {
      setSending(false);
    }
  };

  const sendMessage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    await submitMessage(draft);
  };

  const shuffleChatPrompts = () => {
    const indexes = Array.from({ length: WAITING_PROMPTS.length }, (_, index) => index);
    for (let index = indexes.length - 1; index > 0; index -= 1) {
      const swapIndex = Math.floor(Math.random() * (index + 1));
      [indexes[index], indexes[swapIndex]] = [indexes[swapIndex], indexes[index]];
    }
    setChatPromptIndexes(indexes.slice(0, 3));
  };

  const selectOpeningPrompt = useCallback((prompt: string) => {
    const nextPrompt = openingPromptRef.current === prompt ? "" : prompt;
    openingPromptRef.current = nextPrompt;
    setSelectedOpeningPrompt(nextPrompt);
  }, []);

  const insertEmoji = (emoji: string) => {
    const textarea = composerRef.current;
    const start = textarea?.selectionStart ?? draft.length;
    const end = textarea?.selectionEnd ?? draft.length;
    const nextDraft = `${draft.slice(0, start)}${emoji}${draft.slice(end)}`;

    changeDraft(nextDraft);
    setEmojiPickerOpen(false);
    window.requestAnimationFrame(() => {
      textarea?.focus();
      textarea?.setSelectionRange(start + emoji.length, start + emoji.length);
    });
  };

  const copyEndedSummary = async () => {
    if (endedMessageCount === null) return;

    try {
      await navigator.clipboard.writeText(
        getEndedSummaryText(endedMessageCount, endedDuration, locale, t),
      );
      setNotice(t("نُسخ ملخص اللقاء إلى الحافظة."));
      setErrorMessage(null);
    } catch (error) {
      console.error("Could not copy the ended chat summary", error);
      setErrorMessage(t("تعذّر نسخ الملخص. تحقق من صلاحية الحافظة في المتصفح."));
    }
  };

  const shareEndedSummary = async () => {
    if (endedMessageCount === null) return;

    const text = getEndedSummaryText(endedMessageCount, endedDuration, locale, t);
    if (!navigator.share) {
      await copyEndedSummary();
      return;
    }

    try {
      await navigator.share({ title: t("ملخص لقاء من وَنَس"), text });
    } catch (error) {
      if (error instanceof DOMException && error.name === "AbortError") return;
      console.error("Could not share the ended chat summary", error);
      setErrorMessage(t("تعذّرت مشاركة الملخص من هذا المتصفح."));
    }
  };

  const downloadEndedTranscript = () => {
    if (endedMessageCount === null || !room) return;

    const transcript = [
      t("محادثة وَنَس — نسخة محلية"),
      t("احتفظ بهذا الملف بأمان؛ قد يحتوي على معلومات شخصية كتبها المشاركون."),
      "",
      ...messages.map((message) => {
        const sender =
          message.sender_id === currentUserId ? t("أنا") : t("الشريك");
        const time = formatMessageTime(message.created_at, locale);
        return `${time ? `[${time}] ` : ""}${sender}: ${message.body}`;
      }),
    ].join("\n");

    const file = new Blob([transcript], {
      type: "text/plain;charset=utf-8",
    });
    const url = URL.createObjectURL(file);
    const link = document.createElement("a");
    link.href = url;
    link.download = "wanas-conversation.txt";
    document.body.append(link);
    link.click();
    link.remove();
    URL.revokeObjectURL(url);
    setNotice(t("تم تنزيل نسخة المحادثة على جهازك."));
    setErrorMessage(null);
  };

  const acknowledgeWarning = async (warning: UserWarning) => {
    if (warning.acknowledged_at || acknowledgingWarningId) return;
    setAcknowledgingWarningId(warning.id);
    setErrorMessage(null);
    try {
      const { data, error } = await getSupabaseClient()
        .from("user_warnings")
        .update({ acknowledged_at: new Date().toISOString() })
        .eq("id", warning.id)
        .is("acknowledged_at", null)
        .select("id")
        .maybeSingle();
      if (error) throw error;
      if (!data) throw new Error("Warning was not acknowledged.");
      setUserWarnings((current) =>
        current.map((entry) =>
          entry.id === warning.id
            ? { ...entry, acknowledged_at: new Date().toISOString() }
            : entry,
        ),
      );
    } catch (error) {
      console.error("Could not acknowledge user warning", error);
      setErrorMessage(t("تعذّر تأكيد استلام التحذير. حاول مجددًا."));
    } finally {
      setAcknowledgingWarningId(null);
    }
  };

  const isChatView = view === "chat" || view === "ended";
  const peerProfile: PeerProfile | null =
    peerUserId !== null && peerUserId !== currentUserId
      ? {
          id: peerUserId,
          username: partnerUsername,
          displayName: partnerDisplayName,
          isStarred: partnerStarred,
          passportNumber: null,
        }
      : null;

  const handleUsernameRestored = useCallback(() => {
    setUsernameRevoked(false);
    setProfileOpen(false);
  }, []);

  useEffect(() => {
    if (!usernameRevoked) return;
    const action = window.setTimeout(() => {
      if (view === "searching") {
        void cancelSearch();
        return;
      }
      if (view === "lobby" || view === "ended") setProfileOpen(true);
    }, 0);
    return () => window.clearTimeout(action);
  }, [cancelSearch, usernameRevoked, view]);
  const hasPeerChatProfile = peerChatPassport?.is_registered === true;
  const peerDisplayName = hasPeerChatProfile
    ? peerChatPassport.display_name
    : partnerDisplayName;
  const peerUsername = hasPeerChatProfile
    ? peerChatPassport.username
    : partnerUsername;
  const peerStarred = hasPeerChatProfile
    ? peerChatPassport.is_starred
    : partnerStarred;
  const peerCountryCode = peerChatPassport?.country_code ?? partnerCountry;
  const peerDisplayLabel =
    peerDisplayName ?? (peerUsername ? `@${peerUsername}` : null);
  const endedDuration = formatApproximateDuration(room, locale, t);
  const howItWorksCards = useMemo(
    () =>
      HOW_IT_WORKS.map((step) => (
        <li className={styles.stepCard} key={step.number}>
          <span className={styles.stepNumber}>{step.number}</span>
          <div>
            <h3>{t(step.title)}</h3>
            <p>{t(step.description)}</p>
          </div>
        </li>
      )),
    [t],
  );
  const starterCategoryCards = useMemo(
    () =>
      CONVERSATION_STARTERS.map((group) => (
        <article className={styles.starterCategory} key={group.category}>
          <h3>{t(group.category)}</h3>
          <div className={styles.starterQuestions}>
            {group.questions.map((question) => {
              const selected = selectedOpeningPrompt === question;
              return (
                <button
                  type="button"
                  className={styles.starterPrompt}
                  aria-pressed={selected}
                  key={question}
                  onClick={() => selectOpeningPrompt(question)}
                >
                  <span>{t(question)}</span>
                  {selected ? (
                    <Check size={16} aria-hidden="true" />
                  ) : (
                    <ArrowLeft
                      size={15}
                      className={styles.directionalArrow}
                      aria-hidden="true"
                    />
                  )}
                </button>
              );
            })}
          </div>
        </article>
      )),
    [selectOpeningPrompt, selectedOpeningPrompt, t],
  );
  const guideCards = useMemo(
    () =>
      CONVERSATION_GUIDE.map((item) => {
        const GuideIcon = item.icon;
        return (
          <article className={styles.guideCard} key={item.title}>
            <span className={styles.guideIcon}>
              <GuideIcon size={18} />
            </span>
            <span className={styles.guideLabel}>{t(item.label)}</span>
            <h3>{t(item.title)}</h3>
            <p>{t(item.description)}</p>
          </article>
        );
      }),
    [t],
  );
  const faqItems = useMemo(
    () =>
      FAQ_ITEMS.map((item, index) => {
        const isOpen = activeIndex === index;
        const answerId = `faq-answer-${index}`;

        return (
          <article
            className={`${styles.faqItem} ${
              isOpen ? styles.faqItemOpen : ""
            }`}
            key={item.question}
          >
            <button
              className={styles.faqQuestion}
              type="button"
              aria-expanded={isOpen}
              aria-controls={answerId}
              onClick={() =>
                setActiveIndex((current) => (current === index ? null : index))
              }
            >
              <span className={styles.faqNumber}>
                {String(index + 1).padStart(2, "0")}
              </span>
              <span className={styles.faqQuestionText}>
                {t(item.question)}
              </span>
              <ChevronDown
                className={styles.faqChevron}
                size={18}
                aria-hidden="true"
              />
            </button>
            <div
              className={`${styles.faqAnswerPanel} ${
                isOpen ? styles.faqAnswerPanelOpen : ""
              }`}
              id={answerId}
              aria-hidden={!isOpen}
            >
              <div className={styles.faqAnswerInner}>
                <div className={styles.faqAnswer}>
                  <p>{t(item.answer)}</p>
                </div>
              </div>
            </div>
          </article>
        );
      }),
    [activeIndex, t],
  );

  return (
    <div
      className={`${styles.appShell} ${
        isChatView ? styles.appShellChat : ""
      } ${animateEntry ? styles.appShellInitialEntry : ""}`}
    >
      <header className={styles.header}>
        <div className={styles.headerInner}>
          <a
            className={styles.brand}
            href={path("/#home")}
            aria-label={t("وَنَس — الصفحة الرئيسية")}
            aria-describedby="wanas-beta-badge"
            onClick={(event) => {
              event.preventDefault();
              if (view === "chat") {
                setErrorMessage(t("أنهِ المحادثة بزر «التالي» قبل المغادرة."));
              } else {
                navigateToSection("home");
              }
            }}
          >
            <span className={styles.brandMark}>
              <BrandMark size={21} />
            </span>
            <span className={styles.brandName}>
              <strong>وَنَس</strong>
              <span>WANAS</span>
            </span>
            <span className={styles.betaBadge} id="wanas-beta-badge">
              {t("تجريبي")}
            </span>
          </a>

          {!isChatView ? (
            <nav className={styles.headerNav} aria-label={t("روابط وَنَس")}>
              <a href={path("#how-section")} onClick={(event) => { event.preventDefault(); navigateToSection("how-section"); }}>{t("كيف تعمل؟")}</a>
              <a href={path("#starters-section")} onClick={(event) => { event.preventDefault(); navigateToSection("starters-section"); }}>{t("بدايات الحديث")}</a>
              <a href={path("#guide-section")} onClick={(event) => { event.preventDefault(); navigateToSection("guide-section"); }}>{t("من دفتر وَنَس")}</a>
              <a href={path("#faq-section")} onClick={(event) => { event.preventDefault(); navigateToSection("faq-section"); }}>{t("الأسئلة الشائعة")}</a>
              <a className={styles.headerStartLink} href={path("#match-card")} onClick={(event) => { event.preventDefault(); navigateToSection("match-card"); }}>
              {t("ابدأ لقاء")}
                <ArrowLeft size={14} className={styles.directionalArrow} />
              </a>
            </nav>
          ) : (
            <div className={`${styles.headerMessage} ${styles.chatHeaderStatus}`} role="status">
              {view !== "ended" && (
                <button
                  ref={peerProfileTriggerRef}
                  type="button"
                  className={styles.chatPassportTrigger}
                  onClick={() => setPeerProfileOpen(true)}
                  aria-haspopup="dialog"
                  aria-expanded={peerProfileOpen}
                  aria-controls="peer-profile-dialog"
                  aria-label={t("فتح باسبور الطرف الآخر")}
                  title={t("فتح باسبور الطرف الآخر")}
                >
                  <span className={styles.chatPassportAvatar} aria-hidden="true">
                    <UserRound size={15} />
                  </span>
                  <span className={styles.chatPartnerIdentity}>
                    <strong>
                      {peerDisplayLabel ??
                        (peerPassportLoading
                          ? t("جارٍ تحميل الباسبور...")
                          : t("مستخدم مجهول"))}
                      {peerStarred && (
                        <Star
                          className={styles.goldStar}
                          size={14}
                          fill="currentColor"
                          aria-label={t("حاصل على النجمة الذهبية")}
                        />
                      )}
                    </strong>
                    <span className={styles.peerUsername} dir="ltr">
                      {peerUsername ? `@${peerUsername}` : t("بدون يوزر")}
                    </span>
                  </span>
                  <BookOpen
                    className={styles.chatPassportIcon}
                    size={15}
                    aria-hidden="true"
                  />
                  <span className={styles.chatPassportTriggerLabel}>
                    {t("باسبور")}
                  </span>
                </button>
              )}
              <span
                className={`${styles.headerDot} ${
                  view === "ended"
                    ? styles.chatHeaderStatusEnded
                    : realtimeStatus === "connected" && partnerOnline
                      ? styles.chatHeaderStatusOnline
                      : ""
                }`}
              />
              <span className={styles.chatStatusLabel}>
                {view === "ended"
                  ? t("انتهت المحادثة")
                  : realtimeStatus === "connecting"
                    ? t("جارٍ الاتصال")
                    : realtimeStatus === "disconnected"
                      ? t("الاتصال غير مستقر")
                      : partnerOnline
                        ? t("متصل الآن")
                        : t("جارٍ الاتصال")}
              </span>
              {view !== "ended" && peerCountryCode && (
                <span className={styles.chatHeaderCountry}>
                  <CountryFlag code={peerCountryCode} />
                  {getCountryDisplayName(
                    peerCountryCode,
                    locale,
                    t,
                  )}
                </span>
              )}
            </div>
          )}

          <div className={isChatView ? styles.chatHeaderActions : styles.lobbyHeaderActions}>
            {isChatView && (
              <>
                <div className={styles.onlineMenuWrap}>
                  <button
                    type="button"
                    className={styles.onlineMenuButton}
                    onClick={() => setOnlineMenuOpen((open) => !open)}
                    aria-expanded={onlineMenuOpen}
                    aria-haspopup="menu"
                    aria-controls="online-users-menu"
                    aria-label={t("{count} متصلين الآن").replace("{count}", formatOnlineCount())}
                  >
                    <UsersRound size={16} />
                    <span>{formatOnlineCount()}</span>
                    <ChevronDown size={13} />
                  </button>
                  {onlineMenuOpen && (
                    <div
                      id="online-users-menu"
                      className={styles.onlineMenu}
                      role="menu"
                      aria-label={t("المستخدمون المتصلون")}
                    >
                      <div className={styles.onlineMenuSummary}>
                        <span className={styles.onlineMenuIcon}>
                          <UsersRound size={18} />
                        </span>
                        <div>
                          <strong>{t("المتصلون الآن")}</strong>
                          <span>
                            {formatOnlineCount()} {t("متصلين على وَنَس")}
                          </span>
                        </div>
                      </div>
                      <p>
                        {t("لا تظهر هويات المستخدمين أو بلدانهم. نحسب الاتصال اللحظي المتاح عبر جلسات المتصفح.")}
                      </p>
                    </div>
                  )}
                </div>
                {(view === "chat" || view === "ended") && room && (
                  <button
                    type="button"
                    className={styles.chatHeaderIconButton}
                    onClick={() => {
                      setErrorMessage(null);
                      setReportOpen(true);
                    }}
                    disabled={roomAction !== null || endingChat}
                    aria-label={t("الإبلاغ عن الشريك")}
                    title={t("إبلاغ")}
                  >
                    <ShieldAlert size={18} />
                  </button>
                )}
              </>
            )}
            {!isChatView && (
              <>
                <button
                  ref={profileTriggerRef}
                  className={`${styles.headerPrivacy} ${styles.headerProfile}`}
                  type="button"
                  onClick={() => {
                    setPassportOpen(false);
                    setProfileOpen(true);
                  }}
                  aria-label={t("فتح بروفايل وَنَس")}
                  aria-haspopup="dialog"
                  aria-expanded={profileOpen}
                  title={t("بروفايل وَنَس")}
                >
                  <UserRound size={16} aria-hidden="true" />
                  <span>
                    {onboardingProfile?.username ? t("بروفايلي") : t("أضف يوزر")}
                  </span>
                </button>
                <button
                  ref={passportTriggerRef}
                  className={styles.headerPrivacy}
                  type="button"
                  onClick={() => setPassportOpen(true)}
                  aria-label={t("فتح جواز سفر وَنَس")}
                  aria-haspopup="dialog"
                  aria-expanded={passportOpen}
                >
                  <BookMarked size={16} />
                  <span>{t("جواز وَنَس")}</span>
                </button>
              </>
            )}
            <ThemeToggle className={styles.headerThemeToggle} />
            {isChatView && (
              <div className={styles.chatToolsWrap} ref={chatToolsRef}>
                <button
                  type="button"
                  className={styles.chatToolsTrigger}
                  onClick={() => {
                    setChatToolsOpen((open) => !open);
                    setOnlineMenuOpen(false);
                  }}
                  aria-label={t("المزيد من خيارات الدردشة")}
                  aria-expanded={chatToolsOpen}
                  aria-controls="chat-tools-panel"
                  title={t("المزيد")}
                >
                  {chatToolsOpen ? (
                    <X size={19} aria-hidden="true" />
                  ) : (
                    <MoreHorizontal size={19} aria-hidden="true" />
                  )}
                </button>
                {chatToolsOpen && (
                  <div
                    className={styles.chatToolsPanel}
                    id="chat-tools-panel"
                    role="group"
                    aria-label={t("خيارات إضافية")}
                  >
                    <Link
                      className={styles.chatToolsItem}
                      href={path("/articles/mobile-chat-without-app")}
                      onClick={() => setChatToolsOpen(false)}
                    >
                      <BookOpen size={17} aria-hidden="true" />
                      <span>{t("من دفتر وَنَس")}</span>
                    </Link>
                    <div className={styles.chatToolsTheme}>
                      <ThemeToggle
                        showLabel
                        onToggle={() => setChatToolsOpen(false)}
                      />
                    </div>
                    <div className={styles.chatToolsOnlineWrap}>
                      <button
                        type="button"
                        className={styles.chatToolsItem}
                        onClick={() => setOnlineMenuOpen((open) => !open)}
                        aria-expanded={onlineMenuOpen}
                        aria-controls="chat-tools-online-menu"
                      >
                        <UsersRound size={17} aria-hidden="true" />
                        <span>
                          {formatOnlineCount()} {t("متصلون الآن")}
                        </span>
                        <ChevronDown size={14} aria-hidden="true" />
                      </button>
                      {onlineMenuOpen && (
                        <div
                          id="chat-tools-online-menu"
                          className={styles.chatToolsOnlinePanel}
                        >
                          <strong>{t("المتصلون الآن")}</strong>
                          <p>
                            {t("لا تظهر هويات المستخدمين أو بلدانهم. نحسب الاتصال اللحظي المتاح عبر جلسات المتصفح.")}
                          </p>
                        </div>
                      )}
                    </div>
                    {room && (
                      <button
                        type="button"
                        className={styles.chatToolsItem}
                        onClick={() => {
                          setChatToolsOpen(false);
                          setErrorMessage(null);
                          setReportOpen(true);
                        }}
                        disabled={roomAction !== null || endingChat}
                      >
                        <ShieldAlert size={17} aria-hidden="true" />
                        <span>{t("الإبلاغ عن الشريك")}</span>
                      </button>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </header>

      {readOnlyMode && (
        <aside className={styles.readOnlyBanner} role="status">
          <LockKeyhole size={18} aria-hidden="true" />
          <p>{t("الموقع في وضع القراءة فقط؛ لا يمكن بدء محادثات جديدة.")}</p>
        </aside>
      )}

      {announcementText && (
        <aside
          className={`${styles.announcementBanner} ${
            announcementType === "urgent"
              ? styles.announcementBannerUrgent
              : announcementType === "warning"
                ? styles.announcementBannerWarning
                : ""
          }`}
          role={announcementType === "urgent" ? "alert" : "status"}
        >
          <Megaphone size={18} aria-hidden="true" />
          <p>{announcementText}</p>
        </aside>
      )}

      <div className={styles.warningStack}>
        {userWarnings
          .filter((warning) => !warning.acknowledged_at)
          .map((warning) => (
            <aside
              className={styles.warningBanner}
              role="alert"
              key={warning.id}
            >
              <TriangleAlert size={19} aria-hidden="true" />
              <div className={styles.warningCopy}>
                <strong>{t("تنبيه من فريق وَنَس")}</strong>
                <p>{t(warning.message)}</p>
                <time dateTime={warning.created_at}>
                  {new Intl.DateTimeFormat(localeTag(locale), {
                    dateStyle: "medium",
                    timeStyle: "short",
                  }).format(new Date(warning.created_at))}
                </time>
              </div>
              <button
                type="button"
                className={styles.warningAcknowledge}
                onClick={() => void acknowledgeWarning(warning)}
                disabled={acknowledgingWarningId === warning.id}
              >
                {acknowledgingWarningId === warning.id
                  ? t("جارٍ التأكيد...")
                  : t("فهمت")}
              </button>
            </aside>
          ))}
      </div>

      {usernameRevoked && (
        <aside className={styles.usernameRevokedBanner} role="alert">
          <ShieldAlert size={18} aria-hidden="true" />
          <div>
            <strong>{t("تم مسح اسم المستخدم بواسطة الإدارة.")}</strong>
            <p>
              {t(
                "يجب تعيين يوزر جديد قبل بدء محادثة أخرى. أصبح اسمك السابق متاحًا لمستخدمين آخرين.",
              )}
            </p>
          </div>
          {(view === "lobby" || view === "ended") && (
            <button
              type="button"
              className={styles.usernameRevokedAction}
              onClick={() => setProfileOpen(true)}
            >
              {t("تعيين يوزر جديد")}
            </button>
          )}
        </aside>
      )}

      {errorMessage && (
        <div className={styles.feedbackWrap}>
          <div className={styles.errorBanner} role="alert">
            <ShieldAlert size={18} />
            <p>{errorMessage}</p>
            <button
              type="button"
              className={styles.dismissButton}
              onClick={() => setErrorMessage(null)}
              aria-label={t("إغلاق التنبيه")}
            >
              <X size={17} />
            </button>
          </div>
        </div>
      )}

      {notice && (
        <div className={styles.feedbackWrap}>
          <div className={styles.noticeBanner} role="status">
            <Check size={18} />
            <p>{notice}</p>
            <button
              type="button"
              className={styles.dismissButton}
              onClick={() => setNotice(null)}
              aria-label={t("إغلاق التنبيه")}
            >
              <X size={17} />
            </button>
            <span className={styles.noticeProgress} aria-hidden="true" />
          </div>
        </div>
      )}

      {isChatView ? (
        <main className={styles.chatMain}>
          <section className={styles.chatCard} aria-label={t("غرفة الدردشة")}>
            <div className={styles.conversation} aria-live="polite">
              {view === "chat" && realtimeStatus === "connecting" && (
                <div className={styles.chatWaitingBanner} role="status">
                  <DotMatrixGlobe
                    variant="search"
                    className={styles.waitingGlobe}
                    paused={passportOpen || profileOpen || reportOpen}
                  />
                  <div className={styles.chatWaitingCopy}>
                    <strong>{t("جارٍ الاتصال...")}</strong>
                    <p>{t("تشعر بعدم الارتياح؟ يمكنك إنهاء الدردشة في أي وقت.")}</p>
                  </div>
                  <button
                    type="button"
                    className={styles.waitingCancelButton}
                    onClick={() => void leaveCurrentRoom()}
                    disabled={endingChat}
                  >
                    {endingChat ? (
                      <LoaderCircle size={15} className={styles.spin} />
                    ) : (
                      <X size={15} />
                    )}
                    <span>{t("إلغاء")}</span>
                  </button>
                </div>
              )}

              {messages.length === 0 && view === "chat" ? (
                <div className={styles.emptyConversation}>
                  <span className={styles.emptyConversationIcon}>
                    <Coffee size={24} />
                  </span>
                  <strong>{t("أهلًا بك في وَنَس")}</strong>
                  <p>
                    {t("كن لطيفًا، ولا تشارك بياناتك الشخصية. بداية بسيطة قد تفتح حكاية جميلة.")}
                  </p>
                </div>
              ) : messages.length > 0 ? (
                <ChatMessageList
                  messages={messages}
                  userId={currentUserId}
                  locale={locale}
                  t={t}
                />
              ) : null}

              {view === "chat" && chatPromptsOpen && (
                <section className={styles.chatStarterPanel} aria-label={t("بدايات الحديث والألعاب")}>
                  <div className={styles.chatStarterHeading}>
                    <div>
                      <Sparkles size={16} aria-hidden="true" />
                      <strong>{t("محتاج سؤال تبدأ بيه؟")}</strong>
                    </div>
                    <button
                      type="button"
                      className={styles.chatShuffleButton}
                      onClick={shuffleChatPrompts}
                      aria-label={t("تغيير أسئلة البداية")}
                      title={t("أسئلة أخرى")}
                    >
                      <Shuffle size={16} aria-hidden="true" />
                    </button>
                  </div>
                  <div className={styles.chatStarterPills}>
                    {chatPromptIndexes.map((index) => {
                      const prompt = WAITING_PROMPTS[index];
                      if (!prompt) return null;
                      return (
                        <button
                          type="button"
                          className={styles.chatStarterPill}
                          key={prompt}
                          onClick={() => void submitMessage(t(prompt))}
                          disabled={sending || roomAction !== null}
                        >
                          {t(prompt)}
                          <ArrowLeft
                            size={14}
                            className={styles.directionalArrow}
                            aria-hidden="true"
                          />
                        </button>
                      );
                    })}
                  </div>
                  <div className={styles.chatGames}>
                    <span>{t("أو العبوا لعبة سريعة")}</span>
                    <div>
                      {QUICK_GAMES.map((game) => (
                        <button
                          type="button"
                          key={game.label}
                          onClick={() => void submitMessage(t(game.message))}
                          disabled={sending || roomAction !== null}
                        >
                          {t(game.label)}
                        </button>
                      ))}
                    </div>
                  </div>
                </section>
              )}

              {partnerTyping && view === "chat" && (
                <div
                  className={styles.typingIndicator}
                  role="status"
                  aria-live="polite"
                >
                  <span className={styles.typingDots}>
                    <i />
                    <i />
                    <i />
                  </span>
                  <span>{t("الطرف الآخر يكتب...")}</span>
                </div>
              )}

              {view === "ended" && (
                <div className={styles.endedNotice} role="status">
                  <div className={styles.endedNoticeHeader}>
                    <span className={styles.endedIcon}>
                      <Heart size={20} />
                    </span>
                    <div className={styles.endedNoticeCopy}>
                      <strong>{t("انتهت المحادثة")}</strong>
                      <p>
                        {t("انتهت هذه الجلسة. يمكنك بدء بحث جديد، وستبقى الرسائل السابقة ظاهرة هنا.")}
                      </p>
                    </div>
                  </div>
                  <div className={styles.endedSummary} aria-label={t("ملخص الجلسة")}>
                    {endedSummaryLoading ? (
                      <span className={styles.endedSummaryPending}>
                        {t("جارٍ تجهيز ملخص الرسائل...")}
                      </span>
                    ) : endedMessageCount !== null ? (
                      <span className={styles.endedSummaryItem}>
                        <MessageCircle size={15} />
                        {formatMessageCount(endedMessageCount, locale, t)}
                      </span>
                    ) : (
                      <span className={styles.endedSummaryPending}>
                        {t("تعذّر تحميل عدد الرسائل.")}
                      </span>
                    )}
                    {endedDuration && (
                      <span className={styles.endedSummaryItem}>
                        <Clock size={15} />
                        {t("المدة التقريبية")}: {endedDuration}
                      </span>
                    )}
                  </div>
                  {endedMessageCount !== null && (
                    <div className={styles.endedActions}>
                      <button
                        type="button"
                        onClick={() => void copyEndedSummary()}
                      >
                        <Copy size={14} />
                        {t("نسخ الملخص")}
                      </button>
                      <button
                        type="button"
                        onClick={() => void shareEndedSummary()}
                      >
                        <Share2 size={14} />
                        {t("مشاركة الملخص")}
                      </button>
                      <button
                        type="button"
                        onClick={downloadEndedTranscript}
                      >
                        <Download size={14} />
                        {t("تنزيل المحادثة")}
                      </button>
                    </div>
                  )}
                </div>
              )}
              <div ref={messagesEndRef} />
            </div>

            {view === "chat" ? (
              <form
                className={styles.composer}
                onSubmit={sendMessage}
                onKeyDown={(event) => {
                  if (event.key === "Escape" && emojiPickerOpen) {
                    setEmojiPickerOpen(false);
                  }
                }}
              >
                {selectedOpeningPrompt && (
                  <div className={styles.openingDraftNotice}>
                    <span className={styles.openingDraftLabel}>
                      <Sparkles size={14} />
                      <span>{t("بداية مقترحة من بدايات الحديث")}</span>
                    </span>
                    <button
                      type="button"
                      className={styles.openingDraftRemove}
                      onClick={() => {
                        if (draft === t(selectedOpeningPrompt)) changeDraft("");
                        openingPromptRef.current = "";
                        setSelectedOpeningPrompt("");
                      }}
                    >
                      {t("إزالة")}
                    </button>
                  </div>
                )}
                <label className={styles.srOnly} htmlFor="chat-message">
                  {t("اكتب رسالتك")}
                </label>
                <div className={styles.composerRow}>
                  <button
                    type="button"
                    className={styles.chatSkipButton}
                    onClick={() => void moveToNext()}
                    disabled={roomAction !== null || endingChat || starting}
                  >
                    {roomAction === "next" ? (
                      <LoaderCircle size={16} className={styles.spin} />
                    ) : (
                      <ArrowLeft
                        size={16}
                        className={styles.directionalArrow}
                        aria-hidden="true"
                      />
                    )}
                    <span>{t("تخطي")}</span>
                  </button>
                  <button
                    type="button"
                    className={styles.chatPromptToggle}
                    onClick={() => setChatPromptsOpen((open) => !open)}
                    aria-label={t(chatPromptsOpen ? "إخفاء بدايات الحديث" : "عرض بدايات الحديث")}
                    aria-expanded={chatPromptsOpen}
                  >
                    <Sparkles size={18} aria-hidden="true" />
                  </button>
                  <textarea
                    ref={composerRef}
                    id="chat-message"
                    value={draft}
                    onChange={(event) => changeDraft(event.target.value)}
                    onKeyDown={(event: ReactKeyboardEvent<HTMLTextAreaElement>) => {
                      if (
                        event.key === "Enter" &&
                        !event.shiftKey &&
                        !event.nativeEvent.isComposing
                      ) {
                        event.preventDefault();
                        void submitMessage(draft);
                      }
                    }}
                    placeholder={t("اكتب رسالة لطيفة...")}
                    maxLength={5000}
                    rows={1}
                    disabled={sending || roomAction !== null}
                  />
                  <div className={styles.composerActions}>
                    <div className={styles.emojiControl}>
                      <button
                        type="button"
                        className={styles.emojiButton}
                        aria-label={t("اختيار إيموجي")}
                        aria-expanded={emojiPickerOpen}
                        aria-controls="chat-emoji-picker"
                        onClick={() => setEmojiPickerOpen((open) => !open)}
                        disabled={sending || roomAction !== null}
                      >
                        <Smile size={19} />
                      </button>
                      {emojiPickerOpen && (
                        <div
                          id="chat-emoji-picker"
                          className={styles.emojiMenu}
                          role="group"
                          aria-label={t("إيموجي مقترحة")}
                        >
                          {QUICK_EMOJIS.map((emoji) => (
                            <button
                              key={emoji}
                              type="button"
                              className={styles.emojiOption}
                              aria-label={t("إدراج {emoji}").replace("{emoji}", emoji)}
                              onClick={() => insertEmoji(emoji)}
                            >
                              {emoji}
                            </button>
                          ))}
                        </div>
                      )}
                    </div>
                    <button
                      type="submit"
                      className={styles.sendButton}
                      aria-label={t("إرسال الرسالة")}
                      disabled={
                        !draft.trim() || sending || roomAction !== null
                      }
                    >
                      {sending ? (
                        <LoaderCircle size={19} className={styles.spin} />
                      ) : (
                        <Send size={18} />
                      )}
                    </button>
                  </div>
                </div>
                <div className={styles.composerMeta}>
                  <p className={styles.composerHint}>
                    {t("كن لطيفًا، ولا تشارك بياناتك الشخصية.")}
                  </p>
                  <span className={styles.messageLimit}>
                    {draft.length}/5000
                  </span>
                </div>
              </form>
            ) : (
              <div className={styles.endedFooter}>
                <button
                  type="button"
                  className={styles.newMatchButton}
                  onClick={() => void startSearch()}
                  disabled={starting}
                >
                  {starting ? (
                    <LoaderCircle size={19} className={styles.spin} />
                  ) : (
                    <ArrowLeft
                      size={19}
                      className={styles.directionalArrow}
                      aria-hidden="true"
                    />
                  )}
                  <span>{t("ابحث عن شخص جديد")}</span>
                </button>
              </div>
            )}
          </section>

          <p className={styles.chatFootnote}>
            <ShieldCheck size={15} />
            <span>{t("لا تظهر هويتك للطرف الآخر.")}</span>
          </p>
        </main>
      ) : (
        <main className={styles.lobbyMain} id="home">
          <section className={styles.lobbyGrid}>
            <div className={styles.heroCopy}>
              <span className={styles.heroEyebrow}>
                <Sparkles size={15} />
                {t("لقاءات عفوية، بقلوب قريبة")}
              </span>
              <h1>
                {t("لأن كل غريب")}
                <br />
                <span>{t("ممكن يبقى صاحب.")}</span>
              </h1>
              <p className={styles.heroDescription}>
                {t("مساحة هادئة تجمعك بشخص جديد. ابدأ بكلمة، واكتشف حكاية لم تكن تعرف أنك تحتاجها.")}
              </p>

              <div className={styles.heroScene}>
                <DotMatrixGlobe
                  variant="hero"
                  paused={passportOpen || profileOpen || reportOpen}
                  matchPhase={
                    view === "searching"
                      ? "searching"
                      : view === "matched"
                        ? "matched"
                        : "idle"
                  }
                  matchedCountry={partnerCountry}
                />
                {(view === "searching" || view === "matched") && (
                  <div
                    className={`${styles.matchMapStatus} ${
                      view === "matched" ? styles.matchMapStatusFound : ""
                    }`}
                    role="status"
                    aria-live="polite"
                  >
                    <span className={styles.matchMapStatusDot} />
                    {view === "matched" && partnerCountry && (
                      <CountryFlag code={partnerCountry} decorative />
                    )}
                    <span>
                      {view === "searching"
                        ? t("جارٍ البحث عن شريك...")
                        : partnerCountry
                          ? t("تم الاتصال بشريك يفضّل {country}").replace("{country}", t(getCountryLabel(partnerCountry) ?? "هذه الدولة"))
                          : t("عثرنا على شريك.. جارٍ فتح المحادثة")}
                    </span>
                  </div>
                )}
              </div>
              <span className={styles.heroSceneCaption}>
                <Sparkles size={15} />
                <span>{t("أجمل الحكايات تبدأ بـ «أهلًا»")}</span>
              </span>

              <div className={styles.featureList}>
                <div className={styles.featureItem}>
                  <span className={styles.featureIcon}>
                    <UsersRound size={18} />
                  </span>
                  <span>{t("لقاء مع شخص واحد")}</span>
                </div>
                <div className={styles.featureItem}>
                  <span className={styles.featureIcon}>
                    <ShieldCheck size={18} />
                  </span>
                  <span>{t("حساب ضيف بلا بيانات شخصية")}</span>
                </div>
                <div className={styles.featureItem}>
                  <span className={styles.featureIcon}>
                    <Globe size={18} />
                  </span>
                  <span>{t("اختر لغتك، والباقي عفوي")}</span>
                </div>
              </div>
            </div>

            <aside className={styles.matchCard} id="match-card">
              <div className={styles.cardOrnament} aria-hidden="true">
                <span />
                <span />
              </div>

              {view === "matched" ? (
                <div className={styles.searchPanel} role="status" aria-live="polite">
                  <span className={styles.cardEyebrow}>{t("تم العثور على شريك")}</span>
                  <h2>
                    {partnerCountry
                      ? t("شريك يفضّل {country}").replace("{country}", t(getCountryLabel(partnerCountry) ?? "دولتك المفضلة"))
                      : t("عثرنا على شريك")}
                  </h2>
                  <p>{t("نجهّز مساحة هادئة لتبدأ المحادثة.")}</p>
                  <div className={styles.matchConnectionStatus}>
                    <span className={styles.matchStatusDot} />
                    {t("جارٍ فتح المحادثة")}
                  </div>
                  <div className={styles.searchProgress}>
                    <span />
                  </div>
                </div>
              ) : view === "searching" ? (
                <div className={styles.searchPanel}>
                  <div className={styles.searchSafety}>
                    <ShieldCheck size={17} />
                    <span>
                      {t("تشعر بعدم الارتياح؟ يمكنك إنهاء الدردشة في أي وقت.")}
                    </span>
                  </div>
                  <span className={styles.cardEyebrow}>{t("لحظة من فضلك")}</span>
                  <h2>
                    {matchStatus === "connecting"
                      ? t("جارٍ الاتصال...")
                      : t("جارٍ البحث عن شريك...")}
                  </h2>
                  <p>
                    {t("نبحث عن شخص يشاركك اللغة والتفضيلات. قد يستغرق العثور على شريك بعض الوقت.")}
                  </p>
                  <div className={styles.searchPreference}>
                    <span>
                      <Languages size={15} />
                      {languageOptions.find((item) => item.value === language)?.label}
                    </span>
                    <span>
                      <MapPin size={15} />
                      {countryOptions.find((item) => item.value === country)?.label}
                    </span>
                  </div>
                  <div className={styles.matchConnectionStatus} role="status">
                    <span className={styles.matchStatusDot} />
                    {matchStatus === "connecting"
                      ? t("جارٍ الاتصال بخدمة المطابقة")
                      : t("متصل بخدمة المطابقة — أنت في قائمة الانتظار")}
                  </div>
                  <div className={styles.waitingDetails}>
                    <div className={styles.waitingTimer}>
                      <Clock size={14} aria-hidden="true" />
                      <span>{t("مدة الانتظار")}</span>
                      <time
                        dateTime={`PT${Math.max(0, Math.floor((searchClock - (searchStartedAt ?? searchClock)) / 1000))}S`}
                      >
                        {formatWaitingDuration(
                          Math.max(
                            0,
                            Math.floor(
                              (searchClock - (searchStartedAt ?? searchClock)) /
                                1000,
                            ),
                          ),
                          locale,
                        )}
                      </time>
                    </div>
                    <p
                      className={styles.icebreakerSuggestion}
                      aria-live="polite"
                      aria-atomic="true"
                    >
                      <Sparkles size={14} aria-hidden="true" />
                      <span>
                        {t("سؤال خفيف لكسر الجليد:")}{" "}
                        <strong>
                          {t(waitingPromptIndex === null
                            ? WAITING_PROMPTS[0]
                            : WAITING_PROMPTS[waitingPromptIndex])}
                        </strong>
                      </span>
                    </p>
                    <p className={styles.retentionNotice}>
                      <ShieldCheck size={14} aria-hidden="true" />
                      <span>
                        {t(
                          "تُحذف المحادثات ورسائلها تلقائيًا خلال 24 ساعة حفاظًا على خصوصيتك.",
                        )}
                      </span>
                    </p>
                  </div>
                  <div className={styles.searchProgress}>
                    <span />
                  </div>
                  <button
                    type="button"
                    className={styles.cancelSearchButton}
                    onClick={() => void cancelSearch()}
                    disabled={cancellingSearch}
                  >
                    {cancellingSearch ? (
                      <LoaderCircle size={15} className={styles.spin} />
                    ) : (
                      <X size={15} />
                    )}
                    <span>{t(cancellingSearch ? "جارٍ الإلغاء..." : "إلغاء")}</span>
                  </button>
                </div>
              ) : (
                <>
                  <div className={styles.cardHeading}>
                    <div className={styles.cardHeadingTopline}>
                      <span className={styles.cardEyebrow}>{t("لقاءك يبدأ هنا")}</span>
                      <span
                        className={styles.matchOnlineBadge}
                        aria-label={t("{count} متصلون الآن").replace("{count}", formatOnlineCount())}
                      >
                        <span className={styles.matchOnlineDot} aria-hidden="true" />
                        <strong>
                          {formatOnlineCount()}
                        </strong>
                        <span>{t("متصلون الآن")}</span>
                      </span>
                    </div>
                    <h2>{t("على أي لغة نبدأ؟")}</h2>
                    <p>{t("اختر ما يريحك، واترك التعارف للبداية.")}</p>
                  </div>

                  <div className={styles.formFields}>
                    <div className={styles.formField}>
                      <label
                        id="preferred-language-label"
                        htmlFor="preferred-language"
                      >
                        <Languages size={16} />
                        {t("لغة المحادثة")}
                      </label>
                      <PreferenceDropdown
                        id="preferred-language"
                        labelledBy="preferred-language-label"
                        items={languageOptions}
                        value={language}
                        onChange={setLanguage}
                        disabled={booting || starting}
                      />
                    </div>

                    <div className={styles.formField}>
                      <label
                        id="preferred-country-label"
                        htmlFor="preferred-country"
                      >
                        <MapPin size={16} />
                        {t("الدولة")}
                        <small>{t("اختياري")}</small>
                      </label>
                      <CountryPicker
                        id="preferred-country"
                        labelledBy="preferred-country-label"
                        value={country}
                        onChange={(value) => {
                          if (!isMatchCountry(value)) {
                            console.error(
                              "Could not save an unsupported country preference",
                            );
                            return;
                          }

                          setCountry(value);
                          saveMatchCountry(value);
                        }}
                        disabled={booting || starting}
                      />
                    </div>
                  </div>

                  {!configured && (
                    <div className={styles.configNotice} role="status">
                      <ShieldAlert size={18} />
                      <div>
                        <strong>{t("باقي إعداد صغير قبل البدء")}</strong>
                        <p>
                          {t("أكمل إعداد اتصال قاعدة البيانات من إعدادات المشروع، ثم أعد تشغيل التطبيق.")}
                        </p>
                      </div>
                    </div>
                  )}

                  {booting && configured && (
                    <p className={styles.bootMessage} role="status">
                      <LoaderCircle size={15} className={styles.spin} />
                      {t("جارٍ استعادة جلستك...")}
                    </p>
                  )}

                  <button
                    type="button"
                    className={styles.startButton}
                    onClick={() => void startSearch()}
                    disabled={
                      !configured ||
                      booting ||
                      starting ||
                      cancellingSearch ||
                      maintenanceMode ||
                      readOnlyMode
                    }
                  >
                    {starting ? (
                      <LoaderCircle size={19} className={styles.spin} />
                    ) : (
                      <Sparkles size={18} />
                    )}
                    <span>{t("ابدأ وَنَس")}</span>
                    <ArrowLeft
                      size={18}
                      className={`${styles.startArrow} ${styles.directionalArrow}`}
                    />
                  </button>

                  <p className={styles.privacyNote}>
                    <span className={styles.privacyNoteItem}>
                      <ShieldCheck size={15} aria-hidden="true" />
                      <span>
                        {t("ندخلك كضيف؛ لا نطلب بريدًا أو رقم هاتف.")}
                      </span>
                    </span>
                    <span className={styles.privacyNoteItem}>
                      <Clock size={14} aria-hidden="true" />
                      <span>
                        {t(
                          "تُحذف المحادثات ورسائلها تلقائيًا خلال 24 ساعة حفاظًا على خصوصيتك.",
                        )}
                      </span>
                    </span>
                  </p>
                </>
              )}
            </aside>
          </section>

          <div className={styles.lobbySections}>
            <section
              className={styles.contentSection}
              id="how-section"
              aria-labelledby="how-title"
            >
              <div className={styles.sectionHeading}>
                <span className={styles.sectionEyebrow}>
                  <span className={styles.eyebrowLine} />
                  {t("لقاء بسيط، على راحتك")}
                </span>
                <h2 className={styles.sectionTitle} id="how-title">
                  {t("كيف تعمل الخدمة؟")}
                </h2>
                <p className={styles.sectionDescription}>
                  {t("ثلاث خطوات قصيرة، والباقي يصنعه الحديث بينكما.")}
                </p>
              </div>
              <ol className={styles.stepsGrid}>
                {howItWorksCards}
              </ol>
            </section>

            <section
              className={styles.contentSection}
              id="starters-section"
              aria-labelledby="starters-title"
            >
              <div className={styles.sectionHeading}>
                <span className={styles.sectionEyebrow}>
                  <span className={styles.eyebrowLine} />
                  {t("لا تعرف بمَ تبدأ؟")}
                </span>
                <h2 className={styles.sectionTitle} id="starters-title">
                  {t("بدايات الحديث")}
                </h2>
                <p className={styles.sectionDescription}>
                  {t("اختر سؤالًا يفتح بابًا لطيفًا، وعدّله كما تحب قبل الإرسال.")}
                </p>
              </div>
              <div className={styles.starterGrid}>
                {starterCategoryCards}
              </div>
              <p className={styles.starterFeedback} role="status">
                {selectedOpeningPrompt ? (
                  <>
                    {t("ستظهر هذه البداية في حقل الكتابة عند فتح المحادثة:")}{" "}
                    <strong>{t(selectedOpeningPrompt)}</strong>
                  </>
                ) : (
                  t("اختر أي سؤال؛ سيبقى محفوظًا كبداية مقترحة حتى تبدأ المحادثة.")
                )}
              </p>
            </section>

            <section
              className={`${styles.contentSection} ${styles.guideSection}`}
              id="guide-section"
              aria-labelledby="guide-title"
            >
              <div className={styles.sectionHeading}>
                <span className={styles.sectionEyebrow}>
                  <span className={styles.eyebrowLine} />
                  {t("أفكار صغيرة لحديث أدفأ")}
                </span>
                <h2 className={styles.sectionTitle} id="guide-title">
                  {t("من دفتر وَنَس")}
                </h2>
                <p className={styles.sectionDescription}>
                  {t("تلميحات خفيفة تساعد البدايات، من غير قواعد أو تكلف.")}
                </p>
              </div>
              <div className={styles.guideGrid}>
                {guideCards}
              </div>
            </section>

            <section
              className={`${styles.contentSection} ${styles.featuredArticleSection}`}
              aria-labelledby="featured-article-title"
            >
              <div className={styles.sectionHeading}>
                <span className={styles.sectionEyebrow}>
                  <span className={styles.eyebrowLine} />
                  {t("دليل وَنَس من هاتفك")}
                </span>
                <h2 className={styles.sectionTitle}>
                  {t("مقالة مميزة")}
                </h2>
                <p className={styles.sectionDescription}>
                  {t("تعرّف على طريقة بدء محادثة من متصفح الهاتف دون تنزيل تطبيق.")}
                </p>
              </div>
              <Link
                className={styles.featuredArticleCard}
                href={path("/articles/mobile-chat-without-app")}
                aria-labelledby="featured-article-title"
              >
                <span className={styles.featuredArticleImage}>
                  <Image
                    src={getArticleCoverImage(locale)}
                    alt={t("غلاف مقال وَنَس: دردش من متصفح هاتفك بدون تنزيل تطبيق.")}
                    fill
                    sizes="(max-width: 760px) calc(100vw - 32px), 580px"
                    onError={(event) =>
                      fallbackArticleCoverImage(event.currentTarget, locale)
                    }
                  />
                </span>
                <span className={styles.featuredArticleContent}>
                  <span className={styles.featuredArticleMeta}>
                    <span>
                      <BookMarked size={14} aria-hidden="true" />
                      {t("مقالة مميزة")}
                    </span>
                    <time dateTime="2026-12-17">{t("١٧ ديسمبر ٢٠٢٦")}</time>
                  </span>
                  <h3
                    className={styles.featuredArticleTitle}
                    id="featured-article-title"
                  >
                    {t("هل أحتاج إلى تطبيق وَنَس؟")}
                  </h3>
                  <span className={styles.featuredArticleSummary}>
                    {t("ابدأ محادثة من متصفح هاتفك مباشرة، واكتشف خطوات استخدام وَنَس بدون تنزيل تطبيق.")}
                  </span>
                  <span className={styles.featuredArticleCta}>
                    {t("اقرأ المقالة بالكامل")}
                    <ArrowLeft
                      className={styles.directionalArrow}
                      size={16}
                      aria-hidden="true"
                    />
                  </span>
                </span>
              </Link>
            </section>

            <section
              className={styles.contentSection}
              id="faq-section"
              aria-labelledby="faq-title"
            >
              <div className={styles.sectionHeading}>
                <span className={styles.sectionEyebrow}>
                  <span className={styles.eyebrowLine} />
                  {t("إجابات على راحتك")}
                </span>
                <h2 className={styles.sectionTitle} id="faq-title">
                  {t("الأسئلة الشائعة")}
                </h2>
              </div>
              <div className={styles.faqList}>
                {faqItems}
              </div>
            </section>
          </div>

          <section className={styles.bottomNote} id="safety-notes">
            <span className={styles.bottomNoteIcon}>
              <Heart size={18} />
            </span>
            <div>
              <strong>{t("خُذ من وَنَس ما يليق بك")}</strong>
              <p>
                {t("لا تشارك معلوماتك الخاصة، واستخدم «إبلاغ وحظر» إذا شعرت بعدم الارتياح.")}
              </p>
            </div>
            <span className={styles.bottomNoteDecoration} aria-hidden="true">
              وَنَس
            </span>
          </section>
        </main>
      )}

      {view === "lobby" && initialStart === null && (
        <AdUnit placement="footerBanner" />
      )}

      <footer
        className={`${styles.footer} ${
          isChatView ? styles.footerCompact : styles.footerLanding
        }`}
      >
        {isChatView ? (
          <>
            <span>وَنَس | WANAS</span>
            <span>{t("مساحة للّقاء، لا للأحكام.")}</span>
            <LocaleSwitcher compact />
          </>
        ) : (
          <>
            <div className={styles.footerTop}>
              <div className={styles.footerBrandColumn}>
                <a
                  className={styles.footerBrand}
                  href={path("/#home")}
                  onClick={(event) => {
                    event.preventDefault();
                    navigateToSection("home");
                  }}
                >
                  <span className={styles.footerBrandMark}>
                    <BrandMark size={19} />
                  </span>
                  <span>
                    <strong>وَنَس</strong>
                    <small>WANAS</small>
                  </span>
                </a>
                <p>
                  {t("مساحة هادئة للقاء أشخاص جدد، وحديث يبدأ بتحية وينتهي بذكرى لطيفة.")}
                </p>
                <span className={styles.footerMotto}>
                  {t("كل غريب ممكن يبقى صاحب.")}
                </span>
                <LocaleSwitcher />
              </div>

              <nav className={styles.footerLinks} aria-label={t("استكشف وَنَس")}>
                <strong>{t("استكشف")}</strong>
                <a href={path("#how-section")} onClick={(event) => { event.preventDefault(); navigateToSection("how-section"); }}>{t("كيف تعمل الخدمة؟")}</a>
                <a href={path("#starters-section")} onClick={(event) => { event.preventDefault(); navigateToSection("starters-section"); }}>{t("بدايات الحديث")}</a>
                <a href={path("#guide-section")} onClick={(event) => { event.preventDefault(); navigateToSection("guide-section"); }}>{t("من دفتر وَنَس")}</a>
                <a href={path("#faq-section")} onClick={(event) => { event.preventDefault(); navigateToSection("faq-section"); }}>{t("الأسئلة الشائعة")}</a>
                <a href={path("#safety-notes")} onClick={(event) => { event.preventDefault(); navigateToSection("safety-notes"); }}>{t("إرشادات الأمان")}</a>
              </nav>

              <div className={styles.footerLinks}>
                <strong>{t("مساحتك")}</strong>
                <a href={path("#match-card")} onClick={(event) => { event.preventDefault(); navigateToSection("match-card"); }}>{t("ابدأ لقاءً جديدًا")}</a>
                <button type="button" onClick={() => setPassportOpen(true)}>
                  {t("جواز سفر وَنَس")}
                </button>
                <a href={path("#preferred-language")} onClick={(event) => { event.preventDefault(); navigateToSection("match-card"); }}>{t("اختيار اللغة")}</a>
              </div>

              <nav className={styles.footerPrivacyLinks} aria-label={t("السياسات والشروط")}>
                <strong>
                  <ShieldCheck size={15} />
                  {t("الثقة والأمان")}
                </strong>
                <a href={path("/privacy")}>{t("سياسة الخصوصية")}</a>
                <a href={path("/terms")}>{t("شروط الاستخدام")}</a>
                <a href={path("/community-guidelines")}>{t("إرشادات المجتمع")}</a>
                <a href={path("/safety")}>{t("دليل الأمان")}</a>
                <a href={path("/about")}>{t("عن وَنَس")}</a>
                <Link
                  className={styles.footerContactCard}
                  href={path("/support")}
                >
                  <span className={styles.footerContactIcon}>
                    <MessageCircle size={17} aria-hidden="true" />
                  </span>
                  <span className={styles.footerContactCopy}>
                    <strong>{t("مركز التواصل")}</strong>
                    <small>{t("قنوات الدعم والتواصل والإعلام")}</small>
                  </span>
                  <ArrowLeft
                    className={styles.footerContactArrow}
                    size={15}
                    aria-hidden="true"
                  />
                </Link>
              </nav>
            </div>

            <div className={styles.footerBottom}>
              <span>وَنَس | WANAS</span>
              <span>{t("مساحة للّقاء، لا للأحكام.")}</span>
              <button
                type="button"
                className={`${styles.backToTop} ${
                  backToTopAnimating ? styles.backToTopAnimating : ""
                }`}
                onClick={scrollBackToTop}
                aria-label={t("العودة إلى أعلى الصفحة")}
              >
                <span aria-hidden="true">↑</span>
                {t("العودة إلى الأعلى")}
              </button>
            </div>
          </>
        )}
      </footer>

      {!isChatView && (
        <PassportPanel
          open={passportOpen}
          data={passportData}
          loaded={passportLoaded}
          storageError={passportStorageError}
          onClose={closePassport}
          onReset={resetPassport}
        />
      )}

      {peerProfileOpen && peerProfile && (
        <div className={styles.modalBackdrop}>
          <section
            className={styles.peerProfileDialog}
            id="peer-profile-dialog"
            role="dialog"
            aria-modal="true"
            aria-busy={peerPassportLoading}
            aria-labelledby="peer-profile-title"
            aria-describedby="peer-profile-description"
          >
            <button
              ref={peerProfileCloseRef}
              type="button"
              className={styles.modalClose}
              onClick={closePeerProfile}
              aria-label={t("إغلاق")}
            >
              <X size={17} aria-hidden="true" />
            </button>
            <span className={styles.peerProfileAvatar} aria-hidden="true">
              <UserRound size={22} />
            </span>
            <span className={styles.peerProfileEyebrow}>
              {t("باسبور المحادثة")}
            </span>
            <h2 id="peer-profile-title">
              {peerDisplayLabel ?? t("مستخدم مجهول")}
              {peerStarred && (
                <Star
                  className={styles.goldStar}
                  size={18}
                  fill="currentColor"
                  aria-label={t("حاصل على النجمة الذهبية")}
                />
              )}
            </h2>
            <p className={styles.peerProfileUsername} dir="ltr">
              {peerUsername ? `@${peerUsername}` : t("بدون يوزر")}
            </p>
            <span className={styles.peerPassportStatus}>
              {peerPassportLoading
                ? t("جارٍ تحميل الباسبور...")
                : hasPeerChatProfile || peerDisplayName || peerUsername
                  ? t("ملف مسجل")
                  : t("مستخدم مجهول")}
            </span>

            {peerCountryCode && (
              <div className={styles.peerPassportCountry}>
                <CountryFlag code={peerCountryCode} />
                <span>{t("الدولة")}</span>
                <strong>
                  {getCountryDisplayName(peerCountryCode, locale, t)}
                </strong>
              </div>
            )}

            {peerPassportLoading ? (
              <div
                className={styles.peerPassportLoading}
                role="status"
                aria-label={t("جارٍ تحميل الباسبور...")}
              >
                <span className={styles.peerPassportSkeleton} />
                <span className={styles.peerPassportSkeleton} />
                <span className={styles.peerPassportSkeleton} />
                <span className={styles.peerPassportSkeleton} />
              </div>
            ) : peerPassportError ? (
              <div className={styles.peerPassportEmpty} role="alert">
                <p>{t("تعذّر تحميل باسبور المحادثة.")}</p>
                <button
                  type="button"
                  className={styles.peerPassportRetry}
                  onClick={() => {
                    setPeerPassportError(false);
                    setPeerPassportLoading(true);
                    setPeerPassportRetry((retry) => retry + 1);
                  }}
                >
                  {t("إعادة المحاولة")}
                </button>
              </div>
            ) : peerChatPassport ? (
              <>
                <div className={styles.peerPassportStats}>
                  {[
                    {
                      label: "أشخاص مختلفون",
                      value: peerChatPassport.total_chats_count,
                    },
                    {
                      label: "محادثات اليوم",
                      value: peerChatPassport.chats_today,
                    },
                    {
                      label: "آخر ٧ أيام",
                      value: peerChatPassport.chats_last_7d,
                    },
                    {
                      label: "آخر ٣٠ يومًا",
                      value: peerChatPassport.chats_last_30d,
                    },
                  ].map((stat) => (
                    <div className={styles.peerPassportStat} key={stat.label}>
                      <strong>
                        {numberFormatter(locale).format(stat.value)}
                      </strong>
                      <span>{t(stat.label)}</span>
                    </div>
                  ))}
                </div>

                <section className={styles.peerPassportCountries}>
                  <h3>{t("أكثر الدول التي تواصل معها")}</h3>
                  {peerChatPassport.top_countries.length === 0 ? (
                    <p className={styles.peerPassportEmptyText}>
                      {t("لا توجد محادثات سابقة بعد.")}
                    </p>
                  ) : (
                    <ul>
                      {peerChatPassport.top_countries.map((entry) => (
                        <li key={entry.country_code}>
                          <span className={styles.peerPassportCountryName}>
                            <CountryFlag code={entry.country_code} />
                            <span>
                              {getCountryDisplayName(
                                entry.country_code,
                                locale,
                                t,
                              )}
                            </span>
                          </span>
                          <strong>
                            {numberFormatter(locale).format(entry.count)}
                          </strong>
                        </li>
                      ))}
                    </ul>
                  )}
                </section>
              </>
            ) : (
              <p className={styles.peerPassportEmptyText}>
                {t("لا توجد بيانات سابقة متاحة.")}
              </p>
            )}

            <p id="peer-profile-description" className={styles.peerProfileNote}>
              {t("لا نعرض عنوان IP أو أي بيانات خاصة في الباسبور.")}
            </p>
          </section>
        </div>
      )}

      {profileOpen &&
        ((!usernameRevoked && !isChatView) ||
          (usernameRevoked && (view === "lobby" || view === "ended"))) && (
        <ProfilePanel
          key={usernameRevoked ? "username-required" : "profile"}
          open={profileOpen}
          profile={onboardingProfile}
          usernameRequired={usernameRevoked}
          onClose={closeProfile}
          onSave={onUpdateProfile}
          onUsernameRestored={handleUsernameRestored}
          onRestartOnboarding={onRestartOnboarding}
        />
      )}

      {reportOpen && (
        <div className={styles.modalBackdrop}>
          <section
            className={styles.reportDialog}
            role="dialog"
            aria-modal="true"
            aria-labelledby="report-title"
            aria-describedby="report-description"
          >
            <button
              type="button"
              className={styles.modalClose}
              onClick={() => setReportOpen(false)}
              disabled={reporting}
              aria-label={t("إغلاق نافذة البلاغ")}
            >
              <X size={19} />
            </button>
            <span className={styles.reportIcon}>
              <ShieldAlert size={23} />
            </span>
            <span className={styles.cardEyebrow}>{t("نحن هنا للمساعدة")}</span>
            <h2 id="report-title">{t("إبلاغ وحظر")}</h2>
            <p id="report-description">
              {t("اختر السبب المناسب. سنسجل البلاغ ونحظر هذا الحساب")}
              {view === "chat" ? t(" وننهي المحادثة.") : "."}
            </p>

            <fieldset className={styles.reasonList}>
              <legend className={styles.srOnly}>{t("سبب الإبلاغ")}</legend>
              {REPORT_REASONS.map((reason) => (
                <label key={reason} className={styles.reasonOption}>
                  <input
                    type="radio"
                    name="report-reason"
                    value={reason}
                    checked={reportReason === reason}
                    onChange={() => setReportReason(reason)}
                  />
                  <span className={styles.radioVisual} />
                  <span>{t(reason)}</span>
                </label>
              ))}
            </fieldset>

            <div className={styles.dialogActions}>
              <button
                type="button"
                className={styles.dialogCancel}
                onClick={() => setReportOpen(false)}
                disabled={reporting}
              >
                {t("تراجع")}
              </button>
              <button
                type="button"
                className={styles.dialogConfirm}
                onClick={() => void submitReport()}
                disabled={!reportReason || reporting}
              >
                {reporting ? (
                  <LoaderCircle size={17} className={styles.spin} />
                ) : (
                  <ShieldAlert size={17} />
                )}
                <span>{t("إرسال وحظر")}</span>
              </button>
            </div>
            <p className={styles.dialogPrivacy}>
              <ShieldCheck size={14} />
              {t("لا نشارك هوية المُبلّغ مع الطرف الآخر.")}
            </p>
          </section>
        </div>
      )}
    </div>
  );
}

export default function WanasApp({
  initialStart,
  initialCountry,
}: {
  initialStart: MatchStartRequest | null;
  initialCountry: MatchCountry | null;
}) {
  const { t } = useLocale();
  const [onboardingState, setOnboardingState] = useState<
    "checking" | "onboarding" | "ready"
  >("checking");
  const [onboardingProfile, setOnboardingProfile] =
    useState<OnboardingProfile | null>(null);
  const [animateInitialEntry, setAnimateInitialEntry] = useState(false);
  const [storageWarning, setStorageWarning] = useState(false);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      const forceOnboarding =
        process.env.NODE_ENV === "development" &&
        new URLSearchParams(window.location.search).get("onboarding") ===
          "show";
      setOnboardingProfile(readOnboardingProfile());
      setOnboardingState(
        forceOnboarding || !hasCompletedOnboarding() ? "onboarding" : "ready",
      );
    }, 0);

    return () => window.clearTimeout(timer);
  }, []);

  const registerOnboardingProfile = useCallback(
    async (
      profile: OnboardingProfile,
    ): Promise<"saved" | "username-taken" | "failed"> => {
      try {
        const response = await fetch("/api/onboarding", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            visitorId: getOrCreateVisitorId(),
            gender: profile.gender,
            ageRange: profile.age,
            showName: profile.showName,
            displayName: profile.displayName,
            username: profile.username,
            termsAccepted: true,
          }),
        });
        if (response.status === 409) return "username-taken";
        if (!response.ok) {
          const errorDetails = await response.text();
          throw new Error(
            `Visitor profile sync failed (${response.status}): ${errorDetails}`,
          );
        }
        return "saved";
      } catch (syncError: unknown) {
        if (process.env.NODE_ENV !== "production") {
          console.warn("Could not sync visitor profile", syncError);
        }
        return "failed";
      }
    },
    [],
  );

  const completeOnboarding = useCallback((profile: OnboardingProfile) => {
    const profileWithVisitorId = {
      ...profile,
      visitorId: getOrCreateVisitorId(),
    };
    const saveResult = saveOnboardingProfile(profileWithVisitorId);
    if (saveResult.completionSaved) clearOnboardingDraft();
    setOnboardingProfile(profileWithVisitorId);
    setStorageWarning(
      !saveResult.completionSaved ||
        (profile.showName && !saveResult.profileSaved),
    );
    setAnimateInitialEntry(true);
    setOnboardingState("ready");
  }, []);

  const updateOnboardingProfile = useCallback(
    (profile: OnboardingProfile) => {
      const saveResult = saveOnboardingProfile(profile);
      setOnboardingProfile(profile);
      return saveResult.profileSaved;
    },
    [],
  );
  const restartOnboarding = useCallback(
    () => setOnboardingState("onboarding"),
    [],
  );

  if (onboardingState === "checking") {
    return (
      <main className={onboardingStyles.loadingScreen} aria-busy="true">
        <strong>وَنَس</strong>
        <span>{t("جارٍ تجهيز مساحتك...")}</span>
      </main>
    );
  }

  if (onboardingState === "onboarding") {
    return (
      <Onboarding
        onComplete={completeOnboarding}
        onRegisterProfile={registerOnboardingProfile}
        initialCountry={initialCountry}
      />
    );
  }

  return (
    <>
      <WanasExperience
        onboardingProfile={onboardingProfile}
        onUpdateProfile={updateOnboardingProfile}
        onRestartOnboarding={restartOnboarding}
        animateEntry={animateInitialEntry}
        initialStart={initialStart}
        initialCountry={initialCountry}
      />
      {storageWarning && (
        <p className={onboardingStyles.storageWarning} role="alert">
          {t(
            "تعذّر حفظ إعداداتك على هذا الجهاز. قد تظهر شاشة التهيئة مجددًا بعد تحديث الصفحة.",
          )}
        </p>
      )}
    </>
  );
}
