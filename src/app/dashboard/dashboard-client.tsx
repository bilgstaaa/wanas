"use client";

import {
  Activity,
  ArrowRight,
  Ban,
  BellRing,
  Check,
  CircleAlert,
  CircleHelp,
  Download,
  Eye,
  EyeOff,
  Flag,
  GitBranch,
  Home,
  LayoutDashboard,
  LoaderCircle,
  LockKeyhole,
  LogOut,
  MessageCircle,
  MessageSquareText,
  Plus,
  RefreshCw,
  Radio,
  Search,
  Save,
  Settings,
  ScrollText,
  Shield,
  Star,
  TriangleAlert,
  ShieldCheck,
  Trash2,
  UserRound,
  Users,
  Video as VideoIcon,
  Volume2,
  VolumeX,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ClipboardEvent,
  type FormEvent,
  type KeyboardEvent,
} from "react";
import Link from "next/link";
import type { Database } from "@/lib/database.types";
import LocaleSwitcher from "@/components/locale-switcher";
import { useLocale } from "@/components/locale-provider";
import { getDirection, type Locale } from "@/lib/i18n";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import {
  createDashboardAudioContext,
  playDashboardTone,
  unlockDashboardAudio,
  type DashboardTone,
} from "@/lib/dashboard-audio";
import ThemeToggle from "@/components/theme-toggle";
import VideoDashboard from "./video-dashboard";
import styles from "./dashboard.module.css";

type AdminUser = Database["public"]["Tables"]["admin_users"]["Row"];
type AdminPermission = Pick<
  AdminUser,
  | "can_view_chats"
  | "can_view_reports"
  | "can_ban_ips"
  | "can_manage_admins"
  | "can_manage_settings"
  | "can_view_visitor_profiles"
>;
type SystemSettings = Pick<
  Database["public"]["Tables"]["system_settings"]["Row"],
  | "maintenance_mode"
  | "read_only_mode"
  | "allow_guest_login"
  | "maintenance_message_ar"
  | "maintenance_message_en"
  | "maintenance_message_fr"
  | "maintenance_ends_at"
  | "max_concurrent_users"
  | "announcement_text"
  | "announcement_type"
  | "announcement_expires_at"
  | "max_messages_per_minute"
  | "matchmaking_cooldown_seconds"
  | "matchmaking_fallback_delay_seconds"
  | "allow_any_country_fallback"
>;
type AuditEntry = Database["public"]["Tables"]["admin_audit_logs"]["Row"];
type ReportEntry =
  Database["public"]["Functions"]["admin_list_reports"]["Returns"][number];
type ChatRoomEntry =
  Database["public"]["Functions"]["admin_list_chat_rooms"]["Returns"][number];
type ChatMessageEntry =
  Database["public"]["Functions"]["admin_read_chat_room"]["Returns"][number];
type RoomIpEntry =
  Database["public"]["Functions"]["admin_get_room_user_ips"]["Returns"][number];
type BannedIpEntry =
  Database["public"]["Functions"]["admin_list_banned_ips"]["Returns"][number];
type ModerationTerm =
  Database["public"]["Tables"]["moderation_terms"]["Row"];
type BlockedContentTerm =
  Database["public"]["Tables"]["blocked_content_terms"]["Row"];
type ActivityDay =
  Database["public"]["Functions"]["admin_get_activity_analytics"]["Returns"][number];
type VisitorProfilePage =
  Database["public"]["Functions"]["admin_list_visitor_profiles"]["Returns"];
type VisitorProfileEntry = VisitorProfilePage["profiles"][number];
type VisitorProfilePayloadEntry = Omit<VisitorProfileEntry, "is_starred"> & {
  is_starred?: boolean | null;
};
type VisitorProfilePayload = Omit<VisitorProfilePage, "profiles"> & {
  profiles: VisitorProfilePayloadEntry[];
};
type WanasTreePayload =
  Database["public"]["Functions"]["admin_get_wanas_tree"]["Returns"];
type WanasTreeBranch = WanasTreePayload["branches"][number];
type DashboardTab =
  | "overview"
  | "system_settings"
  | "admins"
  | "activity"
  | "visitors"
  | "reports"
  | "video"
  | "chats"
  | "wanasTree"
  | "bans";
type ReportFilter = "all" | "pending" | "reviewed" | "dismissed";
type ChatFilter = "all" | "active" | "ended";
type VisitorAccountFilter = "all" | "username" | "guest";
type VisitorAgeFilter =
  | "all"
  | "16-21"
  | "22-28"
  | "29-39"
  | "40-49"
  | "50-60";
type VisitorSort = "newest" | "oldest" | "recentlyUpdated" | "nameAscending";
type BanDuration = "24h" | "7d" | "permanent";
type BanTarget = {
  ipAddress: string;
  userId: string | null;
  roomId: string | null;
  reportId: string | null;
  description: string;
};

function translateTwoFactorMessage(
  message: string,
  locale: Locale,
  translate: (source: string) => string,
) {
  const attemptsMatch =
    /^رمز التحقق غير صحيح\. تبقى (\d+) محاولات\.$/.exec(message);
  if (attemptsMatch) {
    return translate("رمز التحقق غير صحيح. تبقى {attempts} محاولات.").replace(
      "{attempts}",
      new Intl.NumberFormat(locale).format(Number(attemptsMatch[1])),
    );
  }

  if (message.startsWith("فشل إرسال OTP عبر SMTP")) {
    return translate("تعذّر إرسال رمز التحقق حاليًا.");
  }

  if (/failed to fetch|fetch failed/i.test(message)) {
    return translate("تعذّر الاتصال بالخادم. تحقق من الشبكة وحاول مجددًا.");
  }

  return translate(message);
}

type DashboardLoadError = {
  message: string;
  diagnostic: string;
};
type DashboardRpcDiagnostic = {
  name: string;
  data: unknown;
};
type MessageCleanupToast = {
  mode: "expired" | "all";
  deletedCount: number;
};

const VISITOR_PAGE_SIZE = 30;
const SYSTEM_SETTINGS_SELECT =
  "maintenance_mode,read_only_mode,allow_guest_login,maintenance_message_ar,maintenance_message_en,maintenance_message_fr,maintenance_ends_at,max_concurrent_users,announcement_text,announcement_type,announcement_expires_at,max_messages_per_minute,matchmaking_cooldown_seconds,matchmaking_fallback_delay_seconds,allow_any_country_fallback" as const;
const VISITOR_AGE_RANGES: Exclude<VisitorAgeFilter, "all">[] = [
  "16-21",
  "22-28",
  "29-39",
  "40-49",
  "50-60",
];
const VISITOR_SORT_OPTIONS: Record<
  VisitorSort,
  { sortBy: string; direction: "asc" | "desc" }
> = {
  newest: { sortBy: "created_at", direction: "desc" },
  oldest: { sortBy: "created_at", direction: "asc" },
  recentlyUpdated: { sortBy: "updated_at", direction: "desc" },
  nameAscending: { sortBy: "display_name", direction: "asc" },
};

function isVisitorAgeFilter(value: string): value is VisitorAgeFilter {
  return value === "all" || VISITOR_AGE_RANGES.some((age) => age === value);
}

function isVisitorSort(value: string): value is VisitorSort {
  return Object.prototype.hasOwnProperty.call(VISITOR_SORT_OPTIONS, value);
}

function toDateTimeLocalValue(value: string | null) {
  if (!value) return "";
  const date = new Date(value);
  if (!Number.isFinite(date.getTime())) return "";
  return new Date(date.getTime() - date.getTimezoneOffset() * 60_000)
    .toISOString()
    .slice(0, 16);
}

function fromDateTimeLocalValue(value: string) {
  if (!value) return null;
  const date = new Date(value);
  return Number.isFinite(date.getTime()) ? date.toISOString() : null;
}

function getDashboardErrorDetails(error: unknown) {
  const getText = (key: string) => {
    if (typeof error !== "object" || error === null) return "";
    const value = Reflect.get(error, key);
    return typeof value === "string" ? value : "";
  };
  const rawStatus =
    typeof error === "object" && error !== null
      ? Reflect.get(error, "status")
      : undefined;

  return {
    code: getText("code"),
    message: getText("message") || (error instanceof Error ? error.message : ""),
    details: getText("details"),
    hint: getText("hint"),
    name: getText("name") || (error instanceof Error ? error.name : ""),
    status:
      typeof rawStatus === "number" && Number.isFinite(rawStatus)
        ? String(rawStatus)
        : typeof rawStatus === "string"
          ? rawStatus
          : "",
  };
}

function getAdminVerificationErrorMessage(error: unknown) {
  const { code, message, details } = getDashboardErrorDetails(error);
  const errorText = `${message} ${details}`;
  const missingVisitorPermissionColumn =
    /can_view_visitor_profiles/i.test(errorText) &&
    (["42703", "PGRST204"].includes(code) ||
      /column.*does not exist|schema cache/i.test(errorText));

  if (missingVisitorPermissionColumn) {
    return "إعدادات قاعدة البيانات غير محدثة لصلاحيات لوحة الإدارة. تحقّق من إعدادات المشرف على الخادم ثم أعد المحاولة.";
  }

  return "تعذّر التحقق من صلاحيات لوحة الإدارة. راجع إعدادات الدخول أو أعد المحاولة.";
}

function getVisitorProfilesErrorMessage(
  error: unknown,
  diagnostic: string,
): DashboardLoadError {
  const { code, message, status } = getDashboardErrorDetails(error);
  const normalizedMessage = message.toLowerCase();

  if (isMissingSupabaseObject(error)) {
    return {
      message: "ملفات الزوار غير مهيّأة. تحقّق من إعدادات ملفات الزوار على الخادم.",
      diagnostic,
    };
  }

  if (
    code === "42501" ||
    status === "401" ||
    status === "403" ||
    normalizedMessage.includes("permission denied") ||
    normalizedMessage.includes("visitor profile viewing permission required")
  ) {
    return {
      message: "صلاحية عرض ملفات الزوار مرفوضة. فعّل can_view_visitor_profiles لحساب المشرف.",
      diagnostic,
    };
  }

  if (/failed to fetch|fetch failed|network/i.test(normalizedMessage)) {
    return {
      message: "تعذّر الاتصال بقاعدة البيانات. تحقّق من الشبكة وحالة الخدمة.",
      diagnostic,
    };
  }

  return {
    message: "تعذّر تحميل ملفات الزوار. تحقّق من قاعدة البيانات وصلاحية المشرف ثم أعد المحاولة.",
    diagnostic,
  };
}

function getDashboardErrorDiagnostic(
  error: unknown,
  rpcDiagnostic?: DashboardRpcDiagnostic,
) {
  const { code, message, details, hint, status } =
    getDashboardErrorDetails(error);
  const diagnostic = [
    code && `code=${code}`,
    message,
    details,
    hint,
  ];

  if (rpcDiagnostic && process.env.NODE_ENV === "development") {
    diagnostic.push(
      `rpc=${rpcDiagnostic.name}`,
      `status=${status || "unavailable"}`,
      `rpc_code=${code || "unavailable"}`,
      `data_shape=${getDashboardRpcDataShape(rpcDiagnostic.data)}`,
    );
  }

  return diagnostic
    .filter(Boolean)
    .join(" | ")
    .replace(/\s+/g, " ")
    .slice(0, 640);
}

function getDashboardRpcDataShape(data: unknown) {
  const describeKeys = (value: unknown) =>
    typeof value === "object" && value !== null && !Array.isArray(value)
      ? `[${Object.keys(value).sort().slice(0, 20).join(",")}]`
      : "unavailable";

  if (data === null) return "null";
  if (Array.isArray(data)) {
    return `array(length=${data.length},item_keys=${describeKeys(data[0])})`;
  }
  if (typeof data !== "object") return typeof data;

  const profiles = Reflect.get(data, "profiles");
  const profilesShape = Array.isArray(profiles)
    ? `profiles=array(length=${profiles.length},item_keys=${describeKeys(profiles[0])})`
    : `profiles=${profiles === undefined ? "missing" : typeof profiles}`;
  return `object(keys=${describeKeys(data)},${profilesShape})`;
}

function isVisitorProfilesPayload(value: unknown): value is VisitorProfilePayload {
  if (
    typeof value !== "object" ||
    value === null ||
    !("total_count" in value) ||
    typeof value.total_count !== "number" ||
    !Number.isFinite(value.total_count) ||
    !("filtered_count" in value) ||
    typeof value.filtered_count !== "number" ||
    !Number.isFinite(value.filtered_count) ||
    !("profiles" in value) ||
    !Array.isArray(value.profiles)
  ) {
    return false;
  }

  return value.profiles.every(
    (profile) =>
      typeof profile === "object" &&
      profile !== null &&
      "visitor_id" in profile &&
      typeof profile.visitor_id === "string" &&
      "gender" in profile &&
      (profile.gender === "boy" || profile.gender === "girl") &&
      "age_range" in profile &&
      ["16-21", "22-28", "29-39", "40-49", "50-60"].includes(
        String(profile.age_range),
      ) &&
      "show_name" in profile &&
      typeof profile.show_name === "boolean" &&
      "display_name" in profile &&
      (typeof profile.display_name === "string" ||
        profile.display_name === null) &&
      "username" in profile &&
      (typeof profile.username === "string" || profile.username === null) &&
      (!("is_starred" in profile) ||
        typeof profile.is_starred === "boolean" ||
        profile.is_starred === null) &&
      "terms_accepted_at" in profile &&
      typeof profile.terms_accepted_at === "string" &&
      Number.isFinite(Date.parse(profile.terms_accepted_at)) &&
      "created_at" in profile &&
      typeof profile.created_at === "string" &&
      Number.isFinite(Date.parse(profile.created_at)) &&
      "updated_at" in profile &&
      typeof profile.updated_at === "string" &&
      Number.isFinite(Date.parse(profile.updated_at)) &&
      (!("ip_address" in profile) ||
        typeof profile.ip_address === "string" ||
        profile.ip_address === null),
  );
}

function isMissingSupabaseObject(error: unknown) {
  const { code, message } = getDashboardErrorDetails(error);
  return (
    ["PGRST202", "PGRST203", "PGRST204", "PGRST205", "42883", "42P01", "42703"].includes(code) ||
    /schema cache|does not exist|could not find (the )?(table|function)/i.test(message)
  );
}

function isExpectedDashboardReadError(error: unknown) {
  const { code, message, name, status } = getDashboardErrorDetails(error);
  return (
    !getDashboardErrorDiagnostic(error) ||
    isMissingSupabaseObject(error) ||
    ["42501", "PGRST301", "401", "403"].includes(code) ||
    ["401", "403"].includes(status) ||
    name === "AbortError" ||
    message.includes("استجابة دالة شجرة وَنَس غير صالحة") ||
    /permission denied|failed to fetch|fetch failed|network/i.test(message)
  );
}

function logUnexpectedDashboardReadError(
  context: string,
  error: unknown,
  diagnostic?: string,
) {
  if (isExpectedDashboardReadError(error)) return;

  console.error(
    context,
    diagnostic ||
      getDashboardErrorDiagnostic(error) ||
      "Supabase returned no error details.",
  );
}

function isWanasTreePayload(value: unknown): value is WanasTreePayload {
  if (
    typeof value !== "object" ||
    value === null ||
    !("generated_at" in value) ||
    typeof value.generated_at !== "string" ||
    !Number.isFinite(Date.parse(value.generated_at)) ||
    !("summary" in value) ||
    typeof value.summary !== "object" ||
    value.summary === null ||
    !("branches" in value) ||
    !Array.isArray(value.branches)
  ) {
    return false;
  }

  const summary = value.summary;
  if (
    !("waiting_count" in summary) ||
    typeof summary.waiting_count !== "number" ||
    !Number.isFinite(summary.waiting_count) ||
    !("active_rooms" in summary) ||
    typeof summary.active_rooms !== "number" ||
    !Number.isFinite(summary.active_rooms) ||
    !("exact_match_percentage" in summary) ||
    (summary.exact_match_percentage !== null &&
      (typeof summary.exact_match_percentage !== "number" ||
        !Number.isFinite(summary.exact_match_percentage))) ||
    !("average_wait_seconds" in summary) ||
    (summary.average_wait_seconds !== null &&
      (typeof summary.average_wait_seconds !== "number" ||
        !Number.isFinite(summary.average_wait_seconds)))
  ) {
    return false;
  }

  return value.branches.every(
    (branch) =>
      typeof branch === "object" &&
      branch !== null &&
      "language_code" in branch &&
      typeof branch.language_code === "string" &&
      "country_code" in branch &&
      typeof branch.country_code === "string" &&
      "waiting_count" in branch &&
      typeof branch.waiting_count === "number" &&
      Number.isFinite(branch.waiting_count) &&
      "active_rooms" in branch &&
      typeof branch.active_rooms === "number" &&
      Number.isFinite(branch.active_rooms) &&
      "status" in branch &&
      (branch.status === "waiting" ||
        branch.status === "active" ||
        branch.status === "both"),
  );
}

function getWanasTreeErrorMessage(error: unknown): DashboardLoadError {
  const { code, message } = getDashboardErrorDetails(error);
  const normalizedMessage = message.toLowerCase();
  const diagnostic = getDashboardErrorDiagnostic(error);

  if (
    code === "42501" ||
    normalizedMessage.includes("permission denied") ||
    normalizedMessage.includes("chat viewing permission required")
  ) {
    return {
      message: "صلاحية عرض الشجرة مرفوضة. فعّل صلاحية عرض المحادثات (can_view_chats) لحساب المشرف.",
      diagnostic,
    };
  }

  if (code === "PGRST301" || code === "401" || code === "403") {
    return {
      message: "انتهت جلسة المشرف أو بيانات الدخول؛ سجّل الخروج ثم الدخول مجددًا.",
      diagnostic,
    };
  }

  if (
    isMissingSupabaseObject(error) ||
    normalizedMessage.includes("schema cache") ||
    normalizedMessage.includes("admin_get_wanas_tree")
  ) {
    return {
      message: "لم تُهيّأ دالة شجرة وَنَس في قاعدة البيانات. تحقّق من إعدادات قاعدة البيانات على الخادم ثم أعد المحاولة.",
      diagnostic,
    };
  }

  if (normalizedMessage.includes("استجابة دالة شجرة وَنَس غير صالحة")) {
    return {
      message: "استجابة دالة شجرة وَنَس غير صالحة. تحقّق من إعدادات قاعدة البيانات على الخادم.",
      diagnostic,
    };
  }

  if (normalizedMessage.includes("missing required environment variable")) {
    return {
      message: "إعدادات اتصال قاعدة البيانات غير مكتملة. تحقّق من إعدادات الاتصال على الخادم.",
      diagnostic,
    };
  }

  if (
    normalizedMessage.includes("failed to fetch") ||
    normalizedMessage.includes("fetch failed") ||
    normalizedMessage.includes("network")
  ) {
    return {
      message: "تعذّر الاتصال بقاعدة البيانات. تحقّق من الشبكة وحالة الخدمة.",
      diagnostic,
    };
  }

  return {
    message: diagnostic
      ? "تعذّر تحميل شجرة وَنَس بسبب خطأ غير متوقع. راجع Console لمزيد من التفاصيل."
      : "لم تتوفر تفاصيل الخطأ. تحقّق من إعداد دالة الشجرة وصلاحية can_view_chats ثم أعد المحاولة.",
    diagnostic,
  };
}

function getBlockedTermsErrorMessage(error: unknown): DashboardLoadError {
  const { code, message } = getDashboardErrorDetails(error);
  const normalizedMessage = message.toLowerCase();

  if (isMissingSupabaseObject(error)) {
    return {
      message: "جدول قواعد المحتوى المحظور غير مهيّأ. تحقّق من إعدادات قاعدة البيانات على الخادم ثم أعد المحاولة.",
      diagnostic: getDashboardErrorDiagnostic(error),
    };
  }

  if (code === "42501" || normalizedMessage.includes("permission denied")) {
    return {
      message: "صلاحية إدارة إعدادات النظام مرفوضة. تحقّق من can_manage_settings وسياسات RLS لحساب المشرف.",
      diagnostic: getDashboardErrorDiagnostic(error),
    };
  }

  if (["PGRST301", "401", "403"].includes(code)) {
    return {
      message: "انتهت جلسة المشرف أو بيانات الدخول؛ سجّل الخروج ثم الدخول مجددًا.",
      diagnostic: getDashboardErrorDiagnostic(error),
    };
  }

  if (/failed to fetch|fetch failed|network/i.test(normalizedMessage)) {
    return {
      message: "تعذّر الاتصال بقاعدة البيانات. تحقّق من الشبكة وحالة الخدمة.",
      diagnostic: getDashboardErrorDiagnostic(error),
    };
  }

  return {
    message: "تعذّر تحميل قواعد المحتوى المحظور. تحقّق من قاعدة البيانات وصلاحية can_manage_settings ثم أعد المحاولة.",
    diagnostic: getDashboardErrorDiagnostic(error),
  };
}

const PERMISSIONS: {
  key: keyof AdminPermission;
  label: string;
}[] = [
  { key: "can_view_chats", label: "عرض إحصاءات المحادثات" },
  { key: "can_view_reports", label: "عرض البلاغات" },
  { key: "can_ban_ips", label: "إدارة عناوين IP المحظورة" },
  { key: "can_view_visitor_profiles", label: "عرض ملفات الزوار" },
  { key: "can_manage_settings", label: "إدارة إعدادات النظام" },
  { key: "can_manage_admins", label: "إدارة المشرفين" },
];

const STAT_LABELS = {
  queue: "المتصلون في الطابور",
  activeRooms: "الغرف النشطة",
  conversations: "إجمالي المحادثات",
  pendingReports: "البلاغات المعلقة",
  bannedIps: "عناوين IP المحظورة",
} as const;

const ACTION_LABELS: Record<string, string> = {
  insert: "إضافة",
  update: "تعديل",
  delete: "حذف",
  award_star: "منح نجمة ذهبية",
  revoke_star: "سحب النجمة الذهبية",
  clear_username: "مسح اسم المستخدم",
  view_list: "عرض قائمة",
  read_messages: "قراءة رسائل",
  view_participant_ips: "عرض عناوين IP للمشاركين",
  force_end: "إنهاء إجباري للغرفة",
  force_end_for_ip_ban: "إنهاء الغرفة بسبب حظر IP",
  warn: "إرسال تحذير",
};

const TARGET_LABELS: Record<string, string> = {
  admin_users: "مشرف",
  banned_ips: "عنوان IP",
  system_settings: "إعدادات النظام",
  visitor_profile: "ملف زائر",
  reports: "بلاغ",
  chat_room: "غرفة محادثة",
  chat_rooms: "غرف المحادثة",
  moderation_terms: "عبارة مراجعة",
};

const REPORT_STATUS_LABELS: Record<string, string> = {
  pending: "قيد المراجعة",
  reviewed: "تمت المراجعة",
  dismissed: "مرفوض",
};

const BAN_DURATION_LABELS: Record<BanDuration, string> = {
  "24h": "24 ساعة",
  "7d": "7 أيام",
  permanent: "حظر دائم",
};

function formatDate(value: string, locale: string) {
  return new Intl.DateTimeFormat(locale, {
    dateStyle: "medium",
    timeStyle: "short",
  }).format(new Date(value));
}

function shortId(value: string) {
  return value.length > 16 ? `${value.slice(0, 8)}…${value.slice(-5)}` : value;
}

function downloadCsv(
  filename: string,
  headers: string[],
  rows: (string | number | null)[][],
) {
  const escapeCell = (value: string | number | null) => {
    let text = value === null ? "" : String(value);
    if (/^[=+\-@\t\r]/.test(text)) text = `'${text}`;
    return `"${text.replaceAll('"', '""')}"`;
  };
  const csv = [headers, ...rows]
    .map((row) => row.map(escapeCell).join(","))
    .join("\r\n");
  const blob = new Blob(["\uFEFF", csv], {
    type: "text/csv;charset=utf-8",
  });
  const url = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = url;
  link.download = filename;
  document.body.append(link);
  link.click();
  link.remove();
  URL.revokeObjectURL(url);
}

function getAdminPermissions(admin: AdminUser): AdminPermission {
  return {
    can_view_chats: admin.can_view_chats,
    can_view_reports: admin.can_view_reports,
    can_ban_ips: admin.can_ban_ips,
    can_manage_admins: admin.can_manage_admins,
    can_manage_settings: admin.can_manage_settings,
    can_view_visitor_profiles: admin.can_view_visitor_profiles,
  };
}

function MessageTimeline({
  messages,
  firstUserId,
  secondUserId,
  firstLabel = "الطرف الأول",
  secondLabel = "الطرف الثاني",
}: {
  messages: ChatMessageEntry[];
  firstUserId: string;
  secondUserId: string;
  firstLabel?: string;
  secondLabel?: string;
}) {
  const { locale, t } = useLocale();

  if (messages.length === 0) {
    return <div className={styles.emptyState}>{t("لا توجد رسائل محفوظة في هذه الغرفة.")}</div>;
  }

  return (
    <div
      className={styles.messageTimeline}
      aria-label={t("سجل رسائل المحادثة")}
    >
      {messages.map((message) => {
        const fromFirst = message.sender_id === firstUserId;
        const fromSecond = message.sender_id === secondUserId;
        const senderLabel = fromFirst
          ? firstLabel
          : fromSecond
            ? secondLabel
            : t("مشارك غير معروف");
        return (
          <article
            className={`${styles.messageBubble} ${
              fromFirst ? styles.messageBubbleFirst : styles.messageBubbleSecond
            }`}
            key={message.id}
          >
            <header>
              <strong>{t(senderLabel)}</strong>
              <bdi>{shortId(message.sender_id)}</bdi>
            </header>
            <p>{message.body}</p>
            <time dateTime={message.created_at}>
              {formatDate(message.created_at, locale)}
            </time>
          </article>
        );
      })}
    </div>
  );
}

export default function DashboardClient() {
  const { locale, t, path } = useLocale();
  const translateDashboard = t;
  const configured = isSupabaseConfigured();
  const [admin, setAdmin] = useState<AdminUser | null>(null);
  const [checkingSession, setCheckingSession] = useState(configured);
  const [loginEmail, setLoginEmail] = useState("");
  const [loginPassword, setLoginPassword] = useState("");
  const [showLoginPassword, setShowLoginPassword] = useState(false);
  const [loginBusy, setLoginBusy] = useState(false);
  const [twoFactorChallengeId, setTwoFactorChallengeId] = useState("");
  const [otpCode, setOtpCode] = useState("");
  const [otpDigitValues, setOtpDigitValues] = useState<string[]>(() =>
    Array.from({ length: 6 }, () => ""),
  );
  const otpInputRefs = useRef<Array<HTMLInputElement | null>>([]);
  const [otpBusy, setOtpBusy] = useState(false);
  const [otpResendSeconds, setOtpResendSeconds] = useState(0);
  const [otpSentPulse, setOtpSentPulse] = useState(false);
  const [otpShake, setOtpShake] = useState(false);
  const [message, setMessage] = useState("");
  const [messageIsError, setMessageIsError] = useState(true);
  const [messageCleanupToast, setMessageCleanupToast] =
    useState<MessageCleanupToast | null>(null);
  const [messageCleanupMode, setMessageCleanupMode] = useState<
    "expired" | "all" | null
  >(null);
  const [activeTab, setActiveTab] = useState<DashboardTab>("overview");
  const [statsLoading, setStatsLoading] = useState(true);
  const [stats, setStats] = useState<Record<keyof typeof STAT_LABELS, number | null>>({
    queue: null,
    activeRooms: null,
    conversations: null,
    pendingReports: null,
    bannedIps: null,
  });
  const [runtimeMaintenanceMode, setRuntimeMaintenanceMode] = useState<boolean | null>(
    null,
  );
  const [realtimeStatus, setRealtimeStatus] = useState<
    "connecting" | "connected" | "disconnected"
  >("connecting");
  const [refreshRevision, setRefreshRevision] = useState(0);
  const [lastRefreshedAt, setLastRefreshedAt] = useState<Date | null>(null);
  const [quickSearch, setQuickSearch] = useState("");
  const [reportSoundEnabled, setReportSoundEnabled] = useState(false);
  const [welcomeToastVisible, setWelcomeToastVisible] = useState(false);
  const [welcomeToastExiting, setWelcomeToastExiting] = useState(false);
  const [welcomeSoundBlocked, setWelcomeSoundBlocked] = useState(false);
  const [settings, setSettings] = useState<SystemSettings | null>(null);
  const [settingsLoading, setSettingsLoading] = useState(true);
  const [settingsSaving, setSettingsSaving] = useState(false);
  const [settingsDraft, setSettingsDraft] = useState<SystemSettings>({
    maintenance_mode: false,
    read_only_mode: false,
    allow_guest_login: true,
    maintenance_message_ar: "",
    maintenance_message_en: "",
    maintenance_message_fr: "",
    maintenance_ends_at: null,
    max_concurrent_users: 500,
    announcement_text: "",
    announcement_type: "info",
    announcement_expires_at: null,
    max_messages_per_minute: 30,
    matchmaking_cooldown_seconds: 5,
    matchmaking_fallback_delay_seconds: 15,
    allow_any_country_fallback: true,
  });
  const [pendingMaintenanceMode, setPendingMaintenanceMode] = useState<
    boolean | null
  >(null);
  const [admins, setAdmins] = useState<AdminUser[]>([]);
  const [adminsLoading, setAdminsLoading] = useState(true);
  const [auditEntries, setAuditEntries] = useState<AuditEntry[]>([]);
  const [auditEmails, setAuditEmails] = useState<Record<string, string>>({});
  const [auditLoading, setAuditLoading] = useState(true);
  const [auditActionFilter, setAuditActionFilter] = useState("all");
  const [editingAdminId, setEditingAdminId] = useState<string | null>(null);
  const [permissionDraft, setPermissionDraft] = useState<AdminPermission | null>(
    null,
  );
  const [savingAdminId, setSavingAdminId] = useState<string | null>(null);
  const [signingOut, setSigningOut] = useState(false);
  const [reportFilter, setReportFilter] = useState<ReportFilter>("all");
  const [reports, setReports] = useState<ReportEntry[]>([]);
  const [reportsLoading, setReportsLoading] = useState(true);
  const [chatStatusFilter, setChatStatusFilter] = useState<ChatFilter>("all");
  const [roomSearchDraft, setRoomSearchDraft] = useState("");
  const [roomSearchApplied, setRoomSearchApplied] = useState("");
  const [chatRooms, setChatRooms] = useState<ChatRoomEntry[]>([]);
  const [chatRoomsLoading, setChatRoomsLoading] = useState(true);
  const [selectedRoom, setSelectedRoom] = useState<ChatRoomEntry | null>(null);
  const [selectedRoomMessages, setSelectedRoomMessages] = useState<
    ChatMessageEntry[]
  >([]);
  const [selectedRoomIps, setSelectedRoomIps] = useState<RoomIpEntry[]>([]);
  const [selectedRoomLoading, setSelectedRoomLoading] = useState(false);
  const [reviewRoom, setReviewRoom] = useState<ReportEntry | null>(null);
  const [reviewMessages, setReviewMessages] = useState<ChatMessageEntry[]>([]);
  const [reviewLoading, setReviewLoading] = useState(false);
  const [warningReport, setWarningReport] = useState<ReportEntry | null>(null);
  const [warningTextOverride, setWarningTextOverride] = useState<string | null>(
    null,
  );
  const warningText =
    warningTextOverride ??
    translateDashboard(
      "تم رصد سلوك مخالف لإرشادات وَنَس. يرجى الالتزام بآداب الحوار لتجنب تقييد الوصول.",
    );
  const setWarningText = setWarningTextOverride;
  const [warningSaving, setWarningSaving] = useState(false);
  const [banTarget, setBanTarget] = useState<BanTarget | null>(null);
  const [banReason, setBanReason] = useState("");
  const [banDuration, setBanDuration] = useState<BanDuration>("24h");
  const [banSaving, setBanSaving] = useState(false);
  const [bannedIps, setBannedIps] = useState<BannedIpEntry[]>([]);
  const [bannedIpsLoading, setBannedIpsLoading] = useState(true);
  const [unbanningIp, setUnbanningIp] = useState<string | null>(null);
  const [manualIp, setManualIp] = useState("");
  const [manualReason, setManualReason] = useState("");
  const [manualDuration, setManualDuration] = useState<BanDuration>("24h");
  const [terms, setTerms] = useState<ModerationTerm[]>([]);
  const [termsLoading, setTermsLoading] = useState(true);
  const [blockedTerms, setBlockedTerms] = useState<BlockedContentTerm[]>([]);
  const [blockedTermsLoading, setBlockedTermsLoading] = useState(true);
  const [blockedTermsError, setBlockedTermsError] =
    useState<DashboardLoadError | null>(null);
  const [newTerm, setNewTerm] = useState("");
  const [newBlockedPattern, setNewBlockedPattern] = useState("");
  const [newBlockedMatchType, setNewBlockedMatchType] = useState<
    "phrase" | "link"
  >("phrase");
  const [blockedTermSaving, setBlockedTermSaving] = useState(false);
  const [togglingBlockedTermId, setTogglingBlockedTermId] = useState<
    string | null
  >(null);
  const [termSaving, setTermSaving] = useState(false);
  const [deletingTermId, setDeletingTermId] = useState<string | null>(null);
  const [reportStatusSavingId, setReportStatusSavingId] = useState<string | null>(
    null,
  );
  const [endingRoom, setEndingRoom] = useState(false);
  const [analytics, setAnalytics] = useState<ActivityDay[]>([]);
  const [analyticsLoading, setAnalyticsLoading] = useState(true);
  const [visitorProfiles, setVisitorProfiles] = useState<VisitorProfileEntry[]>([]);
  const [visitorProfilesLoading, setVisitorProfilesLoading] = useState(false);
  const [visitorProfilesError, setVisitorProfilesError] =
    useState<DashboardLoadError | null>(null);
  const [visitorProfilesTotal, setVisitorProfilesTotal] = useState(0);
  const [visitorProfilesFiltered, setVisitorProfilesFiltered] = useState(0);
  const [savingVisitorStarId, setSavingVisitorStarId] = useState<string | null>(
    null,
  );
  const [visitorUsernameClearTarget, setVisitorUsernameClearTarget] =
    useState<VisitorProfileEntry | null>(null);
  const [clearingVisitorUsernameId, setClearingVisitorUsernameId] = useState<
    string | null
  >(null);
  const [visitorUsernameClearError, setVisitorUsernameClearError] = useState("");
  const [visitorSearchDraft, setVisitorSearchDraft] = useState("");
  const [visitorSearch, setVisitorSearch] = useState("");
  const [visitorAccountFilter, setVisitorAccountFilter] =
    useState<VisitorAccountFilter>("all");
  const [visitorAgeFilter, setVisitorAgeFilter] =
    useState<VisitorAgeFilter>("all");
  const [visitorSort, setVisitorSort] = useState<VisitorSort>("newest");
  const [visitorPage, setVisitorPage] = useState(0);
  const [wanasTree, setWanasTree] = useState<WanasTreePayload | null>(null);
  const [wanasTreeLoading, setWanasTreeLoading] = useState(true);
  const [wanasTreeError, setWanasTreeError] =
    useState<DashboardLoadError | null>(null);
  const settingsDirtyRef = useRef(false);
  const reportSoundEnabledRef = useRef(false);
  const reportAudioContextRef = useRef<AudioContext | null>(null);
  const pendingReportAlertRef = useRef(false);
  const previousPendingReportsRef = useRef<number | null>(null);
  const statsRequestRef = useRef(0);
  const reportsRequestRef = useRef(0);
  const roomsRequestRef = useRef(0);
  const bansRequestRef = useRef(0);
  const termsRequestRef = useRef(0);
  const blockedTermsRequestRef = useRef(0);
  const visitorProfilesRequestRef = useRef(0);
  const visitorStarMutationRef = useRef(false);
  const visitorUsernameMutationRef = useRef(false);
  const messagesRequestRef = useRef(0);
  const treeRequestRef = useRef(0);
  const treeLoadedRef = useRef(false);
  const dashboardContextRef = useRef({
    activeTab,
    chatStatusFilter,
    roomSearchApplied,
    reportFilter,
  });

  useEffect(() => {
    if (!messageCleanupToast) return;

    const timeout = window.setTimeout(() => {
      setMessageCleanupToast(null);
    }, 5000);
    return () => window.clearTimeout(timeout);
  }, [messageCleanupToast]);

  useEffect(() => {
    if (!welcomeToastVisible) return;
    const timeout = window.setTimeout(
      () => setWelcomeToastExiting(true),
      4_000,
    );
    return () => window.clearTimeout(timeout);
  }, [welcomeToastVisible]);

  useEffect(() => {
    if (!welcomeToastExiting) return;
    const timeout = window.setTimeout(() => {
      setWelcomeToastVisible(false);
      setWelcomeToastExiting(false);
    }, 260);
    return () => window.clearTimeout(timeout);
  }, [welcomeToastExiting]);

  const canManageAdmins =
    admin?.role === "super_admin" || admin?.can_manage_admins === true;
  const canViewChats =
    admin?.role === "super_admin" || admin?.can_view_chats === true;
  const canViewReports =
    admin?.role === "super_admin" || admin?.can_view_reports === true;
  const canBanIps = admin?.role === "super_admin" || admin?.can_ban_ips === true;
  const canManageSettings =
    admin?.role === "super_admin" || admin?.can_manage_settings === true;
  const canViewVisitorProfiles =
    admin?.role === "super_admin" ||
    admin?.can_view_visitor_profiles === true;
  const canSeeAudit = canManageAdmins;
  const todayAnalytics = analytics[analytics.length - 1];
  const weeklyConversationCount = analytics.reduce(
    (total, entry) => total + (entry.conversations ?? 0),
    0,
  );
  const weeklyReportCount = analytics.reduce(
    (total, entry) => total + (entry.reports ?? 0),
    0,
  );
  const maximumDailyActivity = Math.max(
    1,
    ...analytics.flatMap((entry) => [
      entry.conversations ?? 0,
      entry.reports ?? 0,
    ]),
  );
  const filteredReports = reports.filter((report) => {
    const query = quickSearch.trim().toLocaleLowerCase();
    return (
      !query ||
      [
        report.id,
        report.room_id ?? "",
        report.video_room_id ?? "",
        report.report_type,
        report.reported_user_id,
        report.reporter_id,
        report.reason,
      ].some((value) => value.toLocaleLowerCase().includes(query))
    );
  });
  const filteredRooms = chatRooms.filter((room) => {
    const query = quickSearch.trim().toLocaleLowerCase();
    return !query || room.room_id.toLocaleLowerCase().includes(query);
  });
  const filteredBannedIps = bannedIps.filter((entry) => {
    const query = quickSearch.trim().toLocaleLowerCase();
    return (
      !query ||
      [entry.ip_address, entry.reason, entry.banned_by_email ?? ""].some((value) =>
        value.toLocaleLowerCase().includes(query),
      )
    );
  });
  const filteredAdmins = admins.filter((entry) => {
    const query = quickSearch.trim().toLocaleLowerCase();
    return (
      !query ||
      [entry.email, entry.user_id, entry.role].some((value) =>
        value.toLocaleLowerCase().includes(query),
      )
    );
  });
  const filteredAuditEntries = auditEntries.filter((entry) => {
    const query = quickSearch.trim().toLocaleLowerCase();
    return (
      (auditActionFilter === "all" || entry.action === auditActionFilter) &&
      (!query ||
        [
          entry.action,
          entry.target_type,
          entry.target_id,
          auditEmails[entry.admin_id] ?? "",
          JSON.stringify(entry.details) ?? "",
        ].some((value) => value.toLocaleLowerCase().includes(query)))
    );
  });
  const navItems = useMemo(
    () => [
      { id: "overview" as const, label: translateDashboard("نظرة عامة"), icon: LayoutDashboard },
      ...(canManageSettings
        ? [{ id: "system_settings" as const, label: translateDashboard("إعدادات النظام"), icon: Settings }]
        : []),
      ...(canViewChats
        ? [{ id: "chats" as const, label: translateDashboard("المحادثات"), icon: MessageCircle }]
        : []),
      ...(canViewChats
        ? [{ id: "wanasTree" as const, label: translateDashboard("شجرة وَنَس"), icon: GitBranch }]
        : []),
      ...(canViewReports
        ? [{ id: "reports" as const, label: translateDashboard("الشكاوى والإبلاغات"), icon: Flag }]
        : []),
      ...(canViewReports
        ? [{ id: "video" as const, label: translateDashboard("ونَس فيديو"), icon: VideoIcon }]
        : []),
      ...(canBanIps
        ? [{ id: "bans" as const, label: translateDashboard("حظر IP"), icon: Ban }]
        : []),
      ...(canManageAdmins
        ? [{ id: "admins" as const, label: translateDashboard("المشرفون"), icon: Users }]
        : []),
      ...(canViewVisitorProfiles
        ? [{ id: "visitors" as const, label: translateDashboard("ملفات الزوار"), icon: UserRound }]
        : []),
      ...(canSeeAudit
        ? [{ id: "activity" as const, label: translateDashboard("سجل النشاط"), icon: ScrollText }]
        : []),
    ],
    [
      canBanIps,
      canManageAdmins,
      canManageSettings,
      canSeeAudit,
      canViewVisitorProfiles,
      canViewChats,
      canViewReports,
      translateDashboard,
    ],
  );

  const getDashboardAudioContext = useCallback(() => {
    let context = reportAudioContextRef.current;
    if (context?.state === "closed") {
      context = null;
      reportAudioContextRef.current = null;
    }
    if (!context) {
      context = createDashboardAudioContext();
      reportAudioContextRef.current = context;
    }
    return context;
  }, []);

  const playDashboardSound = useCallback(
    (tone: DashboardTone) =>
      playDashboardTone(getDashboardAudioContext(), tone),
    [getDashboardAudioContext],
  );

  const playQueuedReportAlert = useCallback((context: AudioContext) => {
    if (!pendingReportAlertRef.current) return;
    if (!reportSoundEnabledRef.current) {
      pendingReportAlertRef.current = false;
      return;
    }

    pendingReportAlertRef.current = false;
    void playDashboardTone(context, "report").catch((error: unknown) => {
      pendingReportAlertRef.current =
        context.state !== "running" && reportSoundEnabledRef.current;
      console.error("Could not play the queued report alert", error);
      setMessage("تعذّر تشغيل التنبيه الصوتي.");
      setMessageIsError(true);
    });
  }, []);

  const playReportAlert = useCallback(() => {
    if (!reportSoundEnabledRef.current) return;
    pendingReportAlertRef.current = true;
    try {
      const context = getDashboardAudioContext();
      void unlockDashboardAudio(context)
        .then(() => playQueuedReportAlert(context))
        .catch((error: unknown) => {
          console.error("Could not resume report alert audio", error);
          setMessage("تعذّر تشغيل التنبيه الصوتي.");
          setMessageIsError(true);
        });
    } catch (error) {
      console.error("Could not play the report alert", error);
      setMessage("تعذّر تشغيل التنبيه الصوتي.");
      setMessageIsError(true);
    }
  }, [getDashboardAudioContext, playQueuedReportAlert]);

  const playWelcomeToastSound = async () => {
    try {
      await playDashboardSound("welcome");
      setWelcomeSoundBlocked(false);
    } catch (error) {
      console.info("Welcome audio requires a user gesture", error);
      setWelcomeSoundBlocked(true);
    }
  };

  const showDashboardWelcomeToast = async (
    audioUnlock: Promise<boolean>,
  ) => {
    let shouldShow = true;
    try {
      const key = "wanas-admin-dashboard-welcome-shown";
      if (window.sessionStorage.getItem(key) === "shown") {
        shouldShow = false;
      } else {
        window.sessionStorage.setItem(key, "shown");
      }
    } catch (error) {
      console.error("Could not save the dashboard welcome session flag", error);
    }
    if (!shouldShow) return;

    setWelcomeToastExiting(false);
    setWelcomeSoundBlocked(false);
    setWelcomeToastVisible(true);
    if (await audioUnlock) {
      await playWelcomeToastSound();
    } else {
      setWelcomeSoundBlocked(true);
    }
  };

  const verifyAdmin = useCallback(async (userId: string) => {
    const client = getSupabaseClient();
    const { data: profile, error } = await client
      .from("admin_users")
      .select(
        "user_id,email,role,can_view_chats,can_view_reports,can_ban_ips,can_manage_admins,can_manage_settings,can_view_visitor_profiles,is_active,created_at",
      )
      .eq("user_id", userId)
      .maybeSingle();

    if (error) {
      const { code, message, details } = getDashboardErrorDetails(error);
      console.error("Could not verify dashboard permissions", {
        code,
        message,
        details,
      });
    }

    if (error || !profile || !profile.is_active) {
      const { error: signOutError } = await client.auth.signOut({
        scope: "local",
      });
      if (signOutError) {
        console.error("Could not clear the unauthorized dashboard session", signOutError);
      }
      visitorProfilesRequestRef.current += 1;
      setVisitorProfiles([]);
      setVisitorProfilesTotal(0);
      setVisitorProfilesFiltered(0);
      setVisitorProfilesLoading(false);
      setVisitorProfilesError(null);
      setAdmin(null);
      setMessage(
        error
          ? getAdminVerificationErrorMessage(error)
          : "غير مصرح لك بالوصول",
      );
      setMessageIsError(true);
      return false;
    }

    previousPendingReportsRef.current = null;
    treeRequestRef.current += 1;
    treeLoadedRef.current = false;
    setWanasTree(null);
    setWanasTreeLoading(true);
    setWanasTreeError(null);
    visitorProfilesRequestRef.current += 1;
    setVisitorProfiles([]);
    setVisitorProfilesTotal(0);
    setVisitorProfilesFiltered(0);
    setVisitorProfilesLoading(false);
    setVisitorProfilesError(null);
    setAdmin(profile);
    setActiveTab("overview");
    setStatsLoading(true);
    setSettingsLoading(true);
    setAdminsLoading(true);
    setAuditLoading(true);
    setRealtimeStatus("connecting");
    setMessage("");
    setMessageIsError(false);
    return true;
  }, []);

  const loadReports = useCallback(
    async (filter: ReportFilter) => {
      if (!canViewReports) return;
      const requestId = ++reportsRequestRef.current;
      try {
        const { data, error } = await getSupabaseClient().rpc(
          "admin_list_reports",
          { p_status: filter },
        );
        if (error) throw error;
        if (requestId === reportsRequestRef.current) setReports(data);
      } catch (error) {
        logUnexpectedDashboardReadError("Could not load reports", error);
        if (requestId === reportsRequestRef.current) {
          setMessage("تعذّر تحميل البلاغات.");
          setMessageIsError(true);
        }
      } finally {
        if (requestId === reportsRequestRef.current) setReportsLoading(false);
      }
    },
    [canViewReports],
  );

  const loadChatRooms = useCallback(
    async (search: string, filter: ChatFilter) => {
      if (!canViewChats) return;
      const requestId = ++roomsRequestRef.current;
      try {
        const { data, error } = await getSupabaseClient().rpc(
          "admin_list_chat_rooms",
          { p_search: search.trim() || null, p_status: filter },
        );
        if (error) throw error;
        if (data.some((room) => !Number.isFinite(Date.parse(room.expires_at)))) {
          throw new Error(
            "Chat room expiration was not returned; apply supabase/chat_ttl.sql.",
          );
        }
        if (requestId === roomsRequestRef.current) {
          const now = Date.now();
          setChatRooms(
            data.filter((room) => Date.parse(room.expires_at) > now),
          );
        }
      } catch (error) {
        if (isExpectedDashboardReadError(error)) {
          const { code, name, status } = getDashboardErrorDetails(error);
          console.error("Could not load chat rooms", {
            rpc: "admin_list_chat_rooms",
            code: code || "unavailable",
            status: status || "unavailable",
            error: name || "unknown",
          });
        } else {
          logUnexpectedDashboardReadError("Could not load chat rooms", error);
        }
        if (requestId === roomsRequestRef.current) {
          setMessage("تعذّر تحميل المحادثات.");
          setMessageIsError(true);
        }
      } finally {
        if (requestId === roomsRequestRef.current) setChatRoomsLoading(false);
      }
    },
    [canViewChats],
  );

  useEffect(() => {
    if (chatRooms.length === 0) return;

    const expirations = chatRooms
      .map((room) => Date.parse(room.expires_at))
      .filter(Number.isFinite);
    if (expirations.length === 0) return;

    const nextExpiry = Math.min(...expirations);
    const timeout = window.setTimeout(() => {
      const now = Date.now();
      const expiredRoomIds = new Set(
        chatRooms
          .filter((room) => Date.parse(room.expires_at) <= now)
          .map((room) => room.room_id),
      );
      setChatRooms((current) =>
        current.filter((room) => Date.parse(room.expires_at) > now),
      );

      if (selectedRoom && expiredRoomIds.has(selectedRoom.room_id)) {
        messagesRequestRef.current += 1;
        setSelectedRoom(null);
        setSelectedRoomMessages([]);
        setSelectedRoomIps([]);
        setSelectedRoomLoading(false);
      }
    }, Math.max(0, nextExpiry - Date.now()));

    return () => window.clearTimeout(timeout);
  }, [chatRooms, selectedRoom]);

  useEffect(() => {
    if (!reviewRoom?.room_expires_at) return;
    const expiresAt = Date.parse(reviewRoom.room_expires_at);
    if (!Number.isFinite(expiresAt)) return;

    const timeout = window.setTimeout(() => {
      messagesRequestRef.current += 1;
      setReviewMessages([]);
      setReviewLoading(false);
    }, Math.max(0, expiresAt - Date.now()));

    return () => window.clearTimeout(timeout);
  }, [reviewRoom]);

  const loadBannedIps = useCallback(async () => {
    if (!canBanIps) return;
    const requestId = ++bansRequestRef.current;
    try {
      const { data, error } = await getSupabaseClient().rpc(
        "admin_list_banned_ips",
      );
      if (error) throw error;
      if (requestId === bansRequestRef.current) setBannedIps(data);
    } catch (error) {
      logUnexpectedDashboardReadError("Could not load IP bans", error);
      if (requestId === bansRequestRef.current) {
        setMessage("تعذّر تحميل قائمة عناوين IP المحظورة.");
        setMessageIsError(true);
      }
    } finally {
      if (requestId === bansRequestRef.current) setBannedIpsLoading(false);
    }
  }, [canBanIps]);

  const loadWanasTree = useCallback(async () => {
    if (!canViewChats) return;

    const requestId = ++treeRequestRef.current;
    if (!treeLoadedRef.current) setWanasTreeLoading(true);
    try {
      const { data, error } = await getSupabaseClient().rpc(
        "admin_get_wanas_tree",
      );
      if (error) throw error;
      if (!isWanasTreePayload(data)) {
        throw new Error("استجابة دالة شجرة وَنَس غير صالحة. تحقّق من إعدادات قاعدة البيانات على الخادم.");
      }
      if (requestId === treeRequestRef.current) {
        setWanasTree(data);
        setWanasTreeError(null);
        treeLoadedRef.current = true;
      }
    } catch (error) {
      if (requestId !== treeRequestRef.current) return;
      logUnexpectedDashboardReadError(
        "Could not load WANAS Tree statistics",
        error,
      );
      setWanasTreeError(getWanasTreeErrorMessage(error));
    } finally {
      if (requestId === treeRequestRef.current) setWanasTreeLoading(false);
    }
  }, [canViewChats]);

  const loadBlockedTerms = useCallback(async () => {
    if (!canManageSettings) return;

    const requestId = ++blockedTermsRequestRef.current;
    setBlockedTermsLoading(true);
    setBlockedTermsError(null);
    try {
      const { data, error } = await getSupabaseClient()
        .from("blocked_content_terms")
        .select("*")
        .order("created_at", { ascending: false });
      if (error) throw error;
      if (requestId === blockedTermsRequestRef.current) {
        setBlockedTerms(data ?? []);
      }
    } catch (error) {
      if (requestId !== blockedTermsRequestRef.current) return;
      logUnexpectedDashboardReadError(
        "Could not load blocked content patterns",
        error,
      );
      setBlockedTerms([]);
      setBlockedTermsError(getBlockedTermsErrorMessage(error));
    } finally {
      if (requestId === blockedTermsRequestRef.current) {
        setBlockedTermsLoading(false);
      }
    }
  }, [canManageSettings]);

  const loadVisitorProfiles = useCallback(async (silent = false) => {
    if (!canViewVisitorProfiles) return;

    const rpcName = "admin_list_visitor_profiles";
    let rpcData: unknown = null;
    const requestId = ++visitorProfilesRequestRef.current;
    const sort = VISITOR_SORT_OPTIONS[visitorSort];
    if (!silent) setVisitorProfilesLoading(true);
    setVisitorProfilesError(null);

    try {
      const { data, error } = await getSupabaseClient().rpc(
        rpcName,
        {
          p_search: visitorSearch || null,
          p_account_type: visitorAccountFilter,
          p_age_range: visitorAgeFilter === "all" ? null : visitorAgeFilter,
          p_sort_by: sort.sortBy,
          p_sort_direction: sort.direction,
          p_page_size: VISITOR_PAGE_SIZE,
          p_offset: visitorPage * VISITOR_PAGE_SIZE,
        },
      );
      rpcData = data;
      if (error) throw error;
      if (
        data === null ||
        data === undefined ||
        (Array.isArray(data) && data.length === 0)
      ) {
        if (requestId === visitorProfilesRequestRef.current) {
          setVisitorProfiles([]);
          setVisitorProfilesTotal(0);
          setVisitorProfilesFiltered(0);
        }
        return;
      }
      if (!isVisitorProfilesPayload(data)) {
        throw new Error("Visitor profile RPC returned an invalid response.");
      }

      if (requestId === visitorProfilesRequestRef.current) {
        setVisitorProfiles(
          data.profiles.map((profile) => ({
            ...profile,
            is_starred: profile.is_starred ?? false,
          })),
        );
        setVisitorProfilesTotal(data.total_count);
        setVisitorProfilesFiltered(data.filtered_count);
      }
    } catch (error) {
      if (requestId !== visitorProfilesRequestRef.current) return;
      const diagnostic = getDashboardErrorDiagnostic(error, {
        name: rpcName,
        data: rpcData,
      });
      logUnexpectedDashboardReadError(
        "Could not load visitor profiles",
        error,
        diagnostic,
      );
      if (silent) {
        setMessage("تعذّرت مزامنة حالة ملفات الزوار.");
        setMessageIsError(true);
      } else {
        setVisitorProfiles([]);
        setVisitorProfilesError(
          getVisitorProfilesErrorMessage(error, diagnostic),
        );
      }
    } finally {
      if (requestId === visitorProfilesRequestRef.current) {
        setVisitorProfilesLoading(false);
      }
    }
  }, [
    canViewVisitorProfiles,
    visitorAccountFilter,
    visitorAgeFilter,
    visitorPage,
    visitorSearch,
    visitorSort,
  ]);

  const setVisitorStar = useCallback(
    async (profile: VisitorProfileEntry) => {
      if (
        !canViewVisitorProfiles ||
        visitorStarMutationRef.current ||
        visitorUsernameMutationRef.current
      ) {
        return;
      }

      visitorStarMutationRef.current = true;
      setSavingVisitorStarId(profile.visitor_id);
      setMessage("");
      const rpcName = "admin_set_visitor_star";
      try {
        const { data, error } = await getSupabaseClient().rpc(
          rpcName,
          {
            p_visitor_id: profile.visitor_id,
            p_is_starred: !profile.is_starred,
          },
        );
        if (error) throw error;
        if (!data) {
          setMessage("ملف الزائر غير موجود أو تغيّر قبل حفظ النجمة.");
          setMessageIsError(true);
          await loadVisitorProfiles();
          return;
        }

        setVisitorProfiles((current) =>
          current.map((entry) =>
            entry.visitor_id === profile.visitor_id
              ? {
                  ...entry,
                  is_starred: !profile.is_starred,
                  updated_at: new Date().toISOString(),
                }
              : entry,
          ),
        );
        setMessage(
          profile.is_starred
            ? "تم سحب النجمة الذهبية من المستخدم."
            : "تم منح النجمة الذهبية للمستخدم.",
        );
        setMessageIsError(false);
        await loadVisitorProfiles(true);
      } catch (error) {
        const diagnostic = getDashboardErrorDiagnostic(error, {
          name: rpcName,
          data: null,
        });
        console.error(
          "Could not update visitor star status",
          diagnostic || "No error details were available.",
        );
        setMessage("تعذّر تغيير النجمة الذهبية للمستخدم.");
        setMessageIsError(true);
      } finally {
        visitorStarMutationRef.current = false;
        setSavingVisitorStarId(null);
      }
    },
    [canViewVisitorProfiles, loadVisitorProfiles],
  );

  const clearVisitorUsername = useCallback(async () => {
    const profile = visitorUsernameClearTarget;
    if (
      !profile?.username ||
      !canViewVisitorProfiles ||
      visitorStarMutationRef.current ||
      visitorUsernameMutationRef.current
    ) {
      return;
    }

    visitorUsernameMutationRef.current = true;
    setClearingVisitorUsernameId(profile.visitor_id);
    setVisitorUsernameClearError("");
    const rpcName = "admin_clear_visitor_username";
    try {
      const { data, error } = await getSupabaseClient().rpc(rpcName, {
        p_visitor_id: profile.visitor_id,
      });
      if (error) throw error;

      const result = data?.[0];
      if (
        !result ||
        typeof result.cleared !== "boolean" ||
        (typeof result.previous_username !== "string" &&
          result.previous_username !== null)
      ) {
        throw new Error("Visitor username clear RPC returned invalid data.");
      }
      if (!result.cleared || !result.previous_username) {
        setVisitorUsernameClearTarget(null);
        setMessage("اسم المستخدم تغيّر أو سبق مسحه. تم تحديث القائمة.");
        setMessageIsError(false);
        await loadVisitorProfiles(true);
        return;
      }

      setVisitorProfiles((current) =>
        current.map((entry) =>
          entry.visitor_id === profile.visitor_id
            ? {
                ...entry,
                username: null,
                updated_at: new Date().toISOString(),
              }
            : entry,
        ),
      );
      setVisitorUsernameClearTarget(null);
      setMessage("تم مسح اليوزر وإتاحته للآخرين.");
      setMessageIsError(false);
      await loadVisitorProfiles(true);
    } catch (error) {
      const diagnostic = getDashboardErrorDiagnostic(error, {
        name: rpcName,
        data: null,
      });
      console.error(
        "Could not clear visitor username",
        diagnostic || "No error details were available.",
      );
      setVisitorUsernameClearError("تعذّر مسح اسم المستخدم.");
    } finally {
      visitorUsernameMutationRef.current = false;
      setClearingVisitorUsernameId(null);
    }
  }, [
    canViewVisitorProfiles,
    loadVisitorProfiles,
    visitorUsernameClearTarget,
  ]);

  const readChatMessages = useCallback(
    async (roomId: string) => {
      if (!canViewChats) {
        throw new Error("Chat viewing permission required.");
      }
      const { data, error } = await getSupabaseClient().rpc(
        "admin_read_chat_room",
        { p_room_id: roomId },
      );
      if (error) throw error;
      return data;
    },
    [canViewChats],
  );

  const refreshStats = useCallback(async () => {
    if (!admin) return;
    const requestId = ++statsRequestRef.current;
    try {
      const { data, error } = await getSupabaseClient().rpc(
        "admin_get_dashboard_stats",
      );
      if (error) throw error;
      const result = data[0];
      if (!result) throw new Error("Dashboard statistics were not returned.");
      if (requestId !== statsRequestRef.current) return;
      const previousPendingReports = previousPendingReportsRef.current;
      if (
        canViewReports &&
        previousPendingReports !== null &&
        result.pending_reports !== null &&
        result.pending_reports > previousPendingReports
      ) {
        playReportAlert();
      }
      if (canViewReports) {
        previousPendingReportsRef.current = result.pending_reports;
      }
      setStats({
        queue: result.queue_count,
        activeRooms: result.active_rooms,
        conversations: result.total_conversations,
        pendingReports: result.pending_reports,
        bannedIps: result.active_bans,
      });
      setRuntimeMaintenanceMode(result.maintenance_mode);
      setLastRefreshedAt(new Date());
    } catch (error) {
      if (requestId !== statsRequestRef.current) return;
      logUnexpectedDashboardReadError(
        "Could not load dashboard statistics",
        error,
      );
      setMessage("تعذّر تحميل الإحصاءات. تحقق من صلاحيات قاعدة البيانات.");
      setMessageIsError(true);
    } finally {
      if (requestId === statsRequestRef.current) setStatsLoading(false);
    }
  }, [admin, canViewReports, playReportAlert]);

  useEffect(() => {
    if (!configured) return;

    let active = true;
    const client = getSupabaseClient();
    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((event) => {
      if (event === "SIGNED_OUT" && active) {
        setAdmin(null);
        setActiveTab("overview");
        visitorProfilesRequestRef.current += 1;
        setVisitorProfiles([]);
        setVisitorProfilesTotal(0);
        setVisitorProfilesFiltered(0);
        setVisitorProfilesLoading(false);
        setVisitorProfilesError(null);
        treeRequestRef.current += 1;
        treeLoadedRef.current = false;
        setWanasTree(null);
        setWanasTreeLoading(true);
        setWanasTreeError(null);
      }
    });

    async function restoreSession() {
      try {
        const {
          data: { session },
          error,
        } = await client.auth.getSession();
        if (error) throw error;
        if (!active) return;
        if (session?.user.id) {
          await verifyAdmin(session.user.id);
        }
      } catch (error) {
        console.error("Could not restore the dashboard session", error);
        if (active) {
          setMessage("تعذّر التحقق من الجلسة. حاول تسجيل الدخول مجددًا.");
          setMessageIsError(true);
        }
      } finally {
        if (active) setCheckingSession(false);
      }
    }

    void restoreSession();
    return () => {
      active = false;
      subscription.unsubscribe();
    };
  }, [configured, verifyAdmin]);

  useEffect(() => {
    const timer = window.setTimeout(() => {
      try {
        const savedSound = window.localStorage.getItem(
          "wanas-admin-report-sound",
        );
        const soundEnabled = savedSound === "enabled";
        reportSoundEnabledRef.current = soundEnabled;
        setReportSoundEnabled(soundEnabled);
      } catch (error) {
        console.error("Could not read dashboard display preferences", error);
      }
    }, 0);
    return () => window.clearTimeout(timer);
  }, []);

  useEffect(
    () => () => {
      const context = reportAudioContextRef.current;
      reportAudioContextRef.current = null;
      if (context && context.state !== "closed") void context.close();
    },
    [],
  );

  const toggleReportSound = async () => {
    const nextEnabled = !reportSoundEnabled;
    if (nextEnabled) {
      try {
        await playDashboardSound("preview");
      } catch (error) {
        console.error("Could not initialize the report alert audio", error);
        setMessage("تعذّر تفعيل التنبيه الصوتي على هذا المتصفح.");
        setMessageIsError(true);
        return;
      }
    }

    if (!nextEnabled) pendingReportAlertRef.current = false;
    reportSoundEnabledRef.current = nextEnabled;
    setReportSoundEnabled(nextEnabled);
    try {
      window.localStorage.setItem(
        "wanas-admin-report-sound",
        nextEnabled ? "enabled" : "muted",
      );
    } catch (error) {
      console.error("Could not save the report alert preference", error);
      setMessage("تغيّر الصوت لهذه الجلسة، لكن تعذّر حفظ الاختيار على الجهاز.");
      setMessageIsError(true);
    }
  };

  useEffect(() => {
    if (!admin || !reportSoundEnabled) return;

    const unlockFromUserGesture = () => {
      let context: AudioContext;
      try {
        context = getDashboardAudioContext();
      } catch (error) {
        console.error("Could not initialize dashboard report audio", error);
        return;
      }

      if (context.state === "running") {
        playQueuedReportAlert(context);
        return;
      }
      void unlockDashboardAudio(context)
        .then(() => playQueuedReportAlert(context))
        .catch((error: unknown) => {
          console.info("Dashboard report audio is waiting for a user gesture", error);
        });
    };

    document.addEventListener("pointerdown", unlockFromUserGesture, true);
    document.addEventListener("keydown", unlockFromUserGesture, true);
    return () => {
      document.removeEventListener("pointerdown", unlockFromUserGesture, true);
      document.removeEventListener("keydown", unlockFromUserGesture, true);
    };
  }, [
    admin,
    getDashboardAudioContext,
    playQueuedReportAlert,
    reportSoundEnabled,
  ]);

  useEffect(() => {
    if (!admin) return;

    const timer = window.setTimeout(() => {
      void refreshStats();
    }, 0);
    return () => window.clearTimeout(timer);
  }, [admin, refreshRevision, refreshStats]);

  useEffect(() => {
    if (!admin || !canViewReports) return;

    const refreshIfVisible = () => {
      if (document.visibilityState === "visible") void refreshStats();
    };
    const timer = window.setInterval(refreshIfVisible, 30_000);
    document.addEventListener("visibilitychange", refreshIfVisible);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refreshIfVisible);
    };
  }, [admin, canViewReports, refreshStats]);

  useEffect(() => {
    if (!admin || activeTab !== "overview") return;
    let active = true;
    const timer = window.setTimeout(() => {
      void (async () => {
        try {
          const { data, error } = await getSupabaseClient().rpc(
            "admin_get_activity_analytics",
          );
          if (error) throw error;
          if (active) setAnalytics(data);
        } catch (error) {
          logUnexpectedDashboardReadError(
            "Could not load dashboard activity analytics",
            error,
          );
          if (active) {
            setMessage("تعذّر تحميل تحليلات النشاط.");
            setMessageIsError(true);
          }
        } finally {
          if (active) setAnalyticsLoading(false);
        }
      })();
    }, 0);
    return () => {
      active = false;
      window.clearTimeout(timer);
    };
  }, [activeTab, admin, refreshRevision]);

  useEffect(() => {
    if (
      !admin ||
      (activeTab !== "overview" && activeTab !== "system_settings")
    ) {
      return;
    }

    let active = true;

    async function loadSettings() {
      const { data, error } = await getSupabaseClient()
        .from("system_settings")
        .select(SYSTEM_SETTINGS_SELECT)
        .eq("singleton", true)
        .maybeSingle();

      if (error) {
        logUnexpectedDashboardReadError("Could not load system settings", error);
        if (active) {
          setMessage("تعذّر تحميل إعدادات النظام.");
          setMessageIsError(true);
        }
      } else if (active && data) {
        setSettings(data);
        setRuntimeMaintenanceMode(data.maintenance_mode);
        if (canManageSettings && !settingsDirtyRef.current) {
          setSettingsDraft(data);
        }
      } else if (active) {
        if (canManageSettings) {
          setMessage("إعدادات النظام غير موجودة؛ طبّق ملف admin_dashboard.sql.");
          setMessageIsError(true);
        }
      }

      if (active) setSettingsLoading(false);
    }

    void loadSettings();
    return () => {
      active = false;
    };
  }, [activeTab, admin, canManageSettings, refreshRevision]);

  useEffect(() => {
    dashboardContextRef.current = {
      activeTab,
      chatStatusFilter,
      roomSearchApplied,
      reportFilter,
    };
  }, [activeTab, chatStatusFilter, roomSearchApplied, reportFilter]);

  useEffect(() => {
    if (!admin) return;

    let active = true;
    const client = getSupabaseClient();
    const refreshTimers = new Map<string, number>();
    const scheduleRefresh = (key: string, callback: () => void) => {
      const previousTimer = refreshTimers.get(key);
      if (previousTimer !== undefined) window.clearTimeout(previousTimer);
      refreshTimers.set(
        key,
        window.setTimeout(() => {
          refreshTimers.delete(key);
          callback();
        }, 180),
      );
    };
    const subscriptions: {
      topic: string;
      event: string;
      onMessage: () => void;
    }[] = [
      {
        topic: "wanas:admin-dashboard",
        event: "status_changed",
        onMessage: () =>
          scheduleRefresh("status", () => void refreshStats()),
      },
    ];

    if (canViewChats) {
      subscriptions.push({
        topic: "wanas:admin-chats",
        event: "dashboard_changed",
        onMessage: () =>
          scheduleRefresh("chats", () => {
          const context = dashboardContextRef.current;
          void refreshStats();
          if (context.activeTab === "chats") {
            void loadChatRooms(
              context.roomSearchApplied,
              context.chatStatusFilter,
            );
          }
          if (context.activeTab === "reports") {
            void loadReports(context.reportFilter);
          }
          if (context.activeTab === "wanasTree") {
            void loadWanasTree();
          }
          }),
      });
    }
    if (canViewReports) {
      subscriptions.push({
        topic: "wanas:admin-reports",
        event: "dashboard_changed",
        onMessage: () =>
          scheduleRefresh("reports", () => {
          const context = dashboardContextRef.current;
          void refreshStats();
          if (context.activeTab === "reports") {
            void loadReports(context.reportFilter);
          }
          }),
      });
    }
    if (canBanIps) {
      subscriptions.push({
        topic: "wanas:admin-bans",
        event: "dashboard_changed",
        onMessage: () =>
          scheduleRefresh("bans", () => {
          const context = dashboardContextRef.current;
          void refreshStats();
          if (context.activeTab === "bans") void loadBannedIps();
          }),
      });
    }
    if (canManageSettings) {
      subscriptions.push({
        topic: "wanas:admin-settings",
        event: "settings_changed",
        onMessage: () =>
          scheduleRefresh("settings", () => {
          void refreshStats();
          void getSupabaseClient()
            .from("system_settings")
              .select(SYSTEM_SETTINGS_SELECT)
            .eq("singleton", true)
            .maybeSingle()
            .then(({ data, error }) => {
              if (error) {
                logUnexpectedDashboardReadError(
                  "Could not refresh system settings",
                  error,
                );
                setMessage("تعذّر تحديث إعدادات النظام لحظيًا.");
                setMessageIsError(true);
                return;
              }
              if (!data) return;
              setSettings(data);
              setRuntimeMaintenanceMode(data.maintenance_mode);
              if (!settingsDirtyRef.current) setSettingsDraft(data);
              if (dashboardContextRef.current.activeTab === "system_settings") {
                setRefreshRevision((revision) => revision + 1);
              }
            });
          }),
      });
    }
    if (canManageAdmins) {
      subscriptions.push(
        {
          topic: "wanas:admin-admins",
          event: "dashboard_changed",
          onMessage: () =>
            scheduleRefresh("admins", () => {
            if (dashboardContextRef.current.activeTab === "admins") {
              setRefreshRevision((revision) => revision + 1);
            }
            }),
        },
        {
          topic: "wanas:admin-audit",
          event: "dashboard_changed",
          onMessage: () =>
            scheduleRefresh("audit", () => {
            if (dashboardContextRef.current.activeTab === "activity") {
              setRefreshRevision((revision) => revision + 1);
            }
            }),
        },
      );
    }

    const connectedTopics = new Set<string>();
    const channels: ReturnType<typeof client.channel>[] = [];
    for (const subscription of subscriptions) {
      const channel = client
        .channel(subscription.topic, { config: { private: true } })
        .on<{ source?: string }>(
          "broadcast",
          { event: subscription.event },
          () => subscription.onMessage(),
        )
        .subscribe((status, error) => {
          if (!active) return;
          if (status === "SUBSCRIBED") {
            connectedTopics.add(subscription.topic);
            if (connectedTopics.size === subscriptions.length) {
              setRealtimeStatus("connected");
            }
          } else if (
            status === "CHANNEL_ERROR" ||
            status === "TIMED_OUT" ||
            status === "CLOSED"
          ) {
            logUnexpectedDashboardReadError(
              `Dashboard Realtime subscription failed for ${subscription.topic}`,
              error,
            );
            setRealtimeStatus("disconnected");
          }
        });
      channels.push(channel);
    }

    return () => {
      active = false;
      for (const timer of refreshTimers.values()) window.clearTimeout(timer);
      for (const channel of channels) {
        void client.removeChannel(channel);
      }
    };
  }, [
    admin,
    canBanIps,
    canManageAdmins,
    canManageSettings,
    chatStatusFilter,
    canViewChats,
    canViewReports,
    loadBannedIps,
    loadBlockedTerms,
    loadChatRooms,
    loadReports,
    loadWanasTree,
    refreshStats,
  ]);

  useEffect(() => {
    if (!admin || !canViewChats || activeTab !== "wanasTree") return;

    const initialRefresh = window.setTimeout(() => {
      void loadWanasTree();
    }, 0);
    const timer = window.setInterval(() => {
      void loadWanasTree();
    }, 15_000);

    return () => {
      window.clearTimeout(initialRefresh);
      window.clearInterval(timer);
      treeRequestRef.current += 1;
    };
  }, [activeTab, admin, canViewChats, loadWanasTree, refreshRevision]);

  useEffect(() => {
    if (!admin || !canManageAdmins || activeTab !== "admins") return;

    let active = true;

    async function loadAdmins() {
      const { data, error } = await getSupabaseClient()
        .from("admin_users")
        .select(
          "user_id,email,role,can_view_chats,can_view_reports,can_ban_ips,can_manage_admins,can_manage_settings,can_view_visitor_profiles,is_active,created_at",
        )
        .order("created_at", { ascending: false });

      if (error) {
        logUnexpectedDashboardReadError("Could not load admin accounts", error);
        if (active) {
          setMessage("تعذّر تحميل قائمة المشرفين.");
          setMessageIsError(true);
        }
      } else if (active) {
        setAdmins(data);
      }
      if (active) setAdminsLoading(false);
    }

    void loadAdmins();
    return () => {
      active = false;
    };
  }, [activeTab, admin, canManageAdmins, refreshRevision]);

  useEffect(() => {
    if (!admin || !canSeeAudit || activeTab !== "activity") return;

    let active = true;

    async function loadAudit() {
      const client = getSupabaseClient();
      const [logsResult, adminsResult] = await Promise.all([
        client
          .from("admin_audit_logs")
          .select("*")
          .order("created_at", { ascending: false })
          .limit(100),
        client.from("admin_users").select("user_id,email"),
      ]);

      if (logsResult.error || adminsResult.error) {
        logUnexpectedDashboardReadError(
          "Could not load admin activity",
          logsResult.error ?? adminsResult.error,
        );
        if (active) {
          setMessage("تعذّر تحميل سجل النشاط.");
          setMessageIsError(true);
        }
      } else if (active) {
        setAuditEntries(logsResult.data);
        setAuditEmails(
          Object.fromEntries(
            adminsResult.data.map((entry) => [entry.user_id, entry.email]),
          ),
        );
      }
      if (active) setAuditLoading(false);
    }

    void loadAudit().catch((error: unknown) => {
      logUnexpectedDashboardReadError("Could not load admin activity", error);
      if (active) {
        setMessage("تعذّر تحميل سجل النشاط.");
        setMessageIsError(true);
        setAuditLoading(false);
      }
    });

    return () => {
      active = false;
    };
  }, [activeTab, admin, canSeeAudit, refreshRevision]);

  useEffect(() => {
    if (!admin || !canViewReports || activeTab !== "reports") return;
    const timer = window.setTimeout(() => {
      void loadReports(reportFilter);
    }, 0);
    return () => {
      window.clearTimeout(timer);
      reportsRequestRef.current += 1;
    };
  }, [activeTab, admin, canViewReports, loadReports, reportFilter, refreshRevision]);

  useEffect(() => {
    if (!admin || !canViewChats || activeTab !== "chats") return;
    const timer = window.setTimeout(() => {
      void loadChatRooms(roomSearchApplied, chatStatusFilter);
    }, 0);
    return () => {
      window.clearTimeout(timer);
      roomsRequestRef.current += 1;
    };
  }, [
    activeTab,
    admin,
    canViewChats,
    chatStatusFilter,
    loadChatRooms,
    refreshRevision,
    roomSearchApplied,
  ]);

  useEffect(() => {
    if (!admin || !canBanIps || activeTab !== "bans") return;
    const timer = window.setTimeout(() => {
      void loadBannedIps();
    }, 0);
    return () => {
      window.clearTimeout(timer);
      bansRequestRef.current += 1;
    };
  }, [activeTab, admin, canBanIps, loadBannedIps, refreshRevision]);

  useEffect(() => {
    if (!admin || !canViewVisitorProfiles || activeTab !== "visitors") return;
    const timer = window.setTimeout(() => {
      void loadVisitorProfiles();
    }, 0);
    return () => {
      window.clearTimeout(timer);
      visitorProfilesRequestRef.current += 1;
    };
  }, [
    activeTab,
    admin,
    canViewVisitorProfiles,
    loadVisitorProfiles,
    refreshRevision,
  ]);

  useEffect(() => {
    if (!admin || !canManageSettings || activeTab !== "system_settings") return;
    const requestId = ++termsRequestRef.current;
    let active = true;

    async function loadTerms() {
      try {
        const { data, error } = await getSupabaseClient().rpc(
          "admin_list_moderation_terms",
        );
        if (error) throw error;
        if (active && requestId === termsRequestRef.current) setTerms(data);
      } catch (error) {
        logUnexpectedDashboardReadError(
          "Could not load moderation terms",
          error,
        );
        if (active && requestId === termsRequestRef.current) {
          setMessage("تعذّر تحميل قائمة عبارات المراجعة.");
          setMessageIsError(true);
        }
      } finally {
        if (active && requestId === termsRequestRef.current) {
          setTermsLoading(false);
        }
      }
    }

    void loadTerms();
    const blockedTermsTimer = window.setTimeout(
      () => void loadBlockedTerms(),
      0,
    );
    return () => {
      active = false;
      window.clearTimeout(blockedTermsTimer);
      termsRequestRef.current += 1;
      blockedTermsRequestRef.current += 1;
    };
  }, [
    activeTab,
    admin,
    canManageSettings,
    loadBlockedTerms,
    refreshRevision,
  ]);

  const updateOtpDigits = (digits: string[]) => {
    const nextDigits = Array.from({ length: 6 }, (_, index) =>
      (digits[index] ?? "").replace(/\D/g, "").slice(0, 1),
    );
    setOtpDigitValues(nextDigits);
    setOtpCode(nextDigits.join(""));
  };

  const resetOtpCode = () => {
    updateOtpDigits([]);
  };

  const triggerOtpShake = () => {
    setOtpShake(false);
    window.requestAnimationFrame(() => setOtpShake(true));
  };

  const handleOtpDigitChange = (index: number, value: string) => {
    const enteredDigits = value.replace(/\D/g, "");
    if (!enteredDigits) {
      const nextDigits = [...otpDigitValues];
      nextDigits[index] = "";
      updateOtpDigits(nextDigits);
      return;
    }

    const startIndex = index === 0 && enteredDigits.length > 1 ? 0 : index;
    const acceptedDigits = enteredDigits.slice(0, 6 - startIndex);
    const nextDigits = [...otpDigitValues];
    for (const [offset, digit] of Array.from(acceptedDigits).entries()) {
      nextDigits[startIndex + offset] = digit;
    }
    updateOtpDigits(nextDigits);
    otpInputRefs.current[
      Math.min(startIndex + acceptedDigits.length, 5)
    ]?.focus();
  };

  const handleOtpPaste = (
    event: ClipboardEvent<HTMLInputElement>,
    index: number,
  ) => {
    const pastedDigits = event.clipboardData
      .getData("text")
      .replace(/\D/g, "")
      .slice(0, 6);
    if (!pastedDigits) return;

    event.preventDefault();
    const startIndex = pastedDigits.length === 1 ? index : 0;
    const acceptedDigits = pastedDigits.slice(0, 6 - startIndex);
    const nextDigits = [...otpDigitValues];
    for (const [offset, digit] of Array.from(acceptedDigits).entries()) {
      nextDigits[startIndex + offset] = digit;
    }
    updateOtpDigits(nextDigits);
    otpInputRefs.current[
      Math.min(startIndex + acceptedDigits.length, 5)
    ]?.focus();
  };

  const handleOtpKeyDown = (
    event: KeyboardEvent<HTMLInputElement>,
    index: number,
  ) => {
    if (event.key === "Backspace") {
      event.preventDefault();
      const clearIndex = otpDigitValues[index] ? index : Math.max(index - 1, 0);
      const nextDigits = [...otpDigitValues];
      nextDigits[clearIndex] = "";
      updateOtpDigits(nextDigits);
      otpInputRefs.current[clearIndex]?.focus();
    } else if (event.key === "Delete") {
      event.preventDefault();
      const nextDigits = [...otpDigitValues];
      nextDigits[index] = "";
      updateOtpDigits(nextDigits);
    } else if (event.key === "ArrowLeft" && index > 0) {
      event.preventDefault();
      otpInputRefs.current[index - 1]?.focus();
    } else if (event.key === "ArrowRight" && index < 5) {
      event.preventDefault();
      otpInputRefs.current[index + 1]?.focus();
    }
  };

  const handleLogin = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    setLoginBusy(true);
    setMessage("");

    try {
      const response = await fetch("/api/dashboard/2fa/request", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          email: loginEmail.trim(),
          password: loginPassword,
          lang: locale,
        }),
      });
      const data = (await response.json()) as {
        challengeId?: string;
        resendAvailableIn?: number;
        error?: string;
      };
      if (!response.ok || !data.challengeId) {
        throw new Error(
          data.error || "تعذّر تسجيل الدخول. تحقق من البريد الإلكتروني وكلمة المرور.",
        );
      }
      resetOtpCode();
      setTwoFactorChallengeId(data.challengeId);
      setOtpResendSeconds(data.resendAvailableIn ?? 60);
      setOtpSentPulse(true);
      setMessage("");
      setLoginPassword("");
      setMessageIsError(false);
    } catch (error) {
      console.error("Dashboard sign-in failed", error);
      setMessage(
        error instanceof Error
          ? error.message
          : "تعذّر تسجيل الدخول. تحقق من البريد الإلكتروني وكلمة المرور.",
      );
      setMessageIsError(true);
    } finally {
      setLoginBusy(false);
    }
  };

  useEffect(() => {
    if (otpResendSeconds <= 0) return;
    const timer = window.setInterval(() => {
      setOtpResendSeconds((seconds) =>
        seconds <= 1 ? 0 : seconds - 1,
      );
    }, 1000);
    return () => window.clearInterval(timer);
  }, [otpResendSeconds]);

  useEffect(() => {
    if (twoFactorChallengeId) otpInputRefs.current[0]?.focus();
  }, [twoFactorChallengeId]);

  useEffect(() => {
    if (!otpSentPulse) return;
    const timeout = window.setTimeout(() => setOtpSentPulse(false), 760);
    return () => window.clearTimeout(timeout);
  }, [otpSentPulse]);

  useEffect(() => {
    if (!otpShake) return;
    const timeout = window.setTimeout(() => setOtpShake(false), 420);
    return () => window.clearTimeout(timeout);
  }, [otpShake]);

  const handleOtpVerify = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!/^\d{6}$/.test(otpCode)) {
      setMessage("رمز التحقق يجب أن يتكون من 6 أرقام.");
      setMessageIsError(true);
      triggerOtpShake();
      return;
    }

    setOtpBusy(true);
    setMessage("");
    let welcomeAudioUnlock: Promise<boolean>;
    try {
      welcomeAudioUnlock = unlockDashboardAudio(getDashboardAudioContext())
        .then(() => true)
        .catch((error: unknown) => {
          console.info("Welcome audio may require another user gesture", error);
          return false;
        });
    } catch (error) {
      console.info("Welcome audio may require another user gesture", error);
      welcomeAudioUnlock = Promise.resolve(false);
    }
    try {
      const response = await fetch("/api/dashboard/2fa/verify", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          challengeId: twoFactorChallengeId,
          otp: otpCode,
        }),
      });
      const data = (await response.json()) as {
        accessToken?: string;
        refreshToken?: string;
        error?: string;
      };
      if (
        !response.ok ||
        !data.accessToken ||
        !data.refreshToken
      ) {
        throw new Error(data.error || "رمز التحقق غير صحيح.");
      }

      const client = getSupabaseClient();
      const { data: sessionData, error: sessionError } =
        await client.auth.setSession({
          access_token: data.accessToken,
          refresh_token: data.refreshToken,
        });
      if (sessionError || !sessionData.user) {
        throw new Error("تعذّر فتح جلسة لوحة الإدارة.");
      }
      const authorized = await verifyAdmin(sessionData.user.id);
      if (authorized) void showDashboardWelcomeToast(welcomeAudioUnlock);
      setTwoFactorChallengeId("");
      resetOtpCode();
    } catch (error) {
      console.error("Dashboard 2FA verification failed", error);
      setMessage(
        error instanceof Error
          ? error.message
          : "تعذّر التحقق من رمز الدخول.",
      );
      setMessageIsError(true);
      triggerOtpShake();
    } finally {
      setOtpBusy(false);
    }
  };

  const handleOtpResend = async () => {
    if (otpResendSeconds > 0 || !twoFactorChallengeId) return;
    setOtpBusy(true);
    setMessage("");
    try {
      const response = await fetch("/api/dashboard/2fa/resend", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          challengeId: twoFactorChallengeId,
          lang: locale,
        }),
      });
      const data = (await response.json()) as {
        resendAvailableIn?: number;
        error?: string;
      };
      if (!response.ok) {
        throw new Error(data.error || "تعذّر إعادة إرسال رمز التحقق.");
      }
      resetOtpCode();
      setOtpResendSeconds(data.resendAvailableIn ?? 60);
      setOtpSentPulse(true);
      setMessage("تم إرسال رمز تحقق جديد إلى بريدك.");
      setMessageIsError(false);
    } catch (error) {
      console.error("Dashboard 2FA resend failed", error);
      setMessage(
        error instanceof Error
          ? error.message
          : "تعذّر إعادة إرسال رمز التحقق.",
      );
      setMessageIsError(true);
    } finally {
      setOtpBusy(false);
    }
  };

  const handleOtpBack = () => {
    setTwoFactorChallengeId("");
    resetOtpCode();
    setOtpResendSeconds(0);
    setOtpSentPulse(false);
    setOtpShake(false);
    setMessage("");
  };

  const handleSignOut = async () => {
    setSigningOut(true);
    setMessage("");
    try {
      const { error } = await getSupabaseClient().auth.signOut({ scope: "local" });
      if (error) throw error;
      setAdmin(null);
      setActiveTab("overview");
      treeRequestRef.current += 1;
      treeLoadedRef.current = false;
      setWanasTree(null);
      setWanasTreeLoading(true);
      setWanasTreeError(null);
      setLoginPassword("");
      setTwoFactorChallengeId("");
      resetOtpCode();
      setOtpResendSeconds(0);
      setOtpSentPulse(false);
      setOtpShake(false);
    } catch (error) {
      console.error("Dashboard sign-out failed", error);
      setMessage("تعذّر تسجيل الخروج. حاول مجددًا.");
      setMessageIsError(true);
    } finally {
      setSigningOut(false);
    }
  };

  const saveSettings = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!admin || !(admin.role === "super_admin" || admin.can_manage_settings)) {
      return;
    }
    if (pendingMaintenanceMode !== null) {
      setMessage("أكّد تغيير وضع الصيانة أو ألغِه قبل حفظ الإعدادات.");
      setMessageIsError(true);
      return;
    }

    setSettingsSaving(true);
    setMessage("");
    try {
      const { data, error } = await getSupabaseClient()
        .from("system_settings")
        .update(settingsDraft)
        .eq("singleton", true)
        .select(SYSTEM_SETTINGS_SELECT)
        .single();
      if (error) throw error;
      setSettings(data);
      setSettingsDraft(data);
      setRuntimeMaintenanceMode(data.maintenance_mode);
      settingsDirtyRef.current = false;
      setMessage("تم حفظ إعدادات النظام.");
      setMessageIsError(false);
    } catch (error) {
      const { code, message, details, hint } = getDashboardErrorDetails(error);
      console.error("Could not save system settings", {
        code: code || undefined,
        message: message || undefined,
        details: details || undefined,
        hint: hint || undefined,
      });
      setMessage(
        code === "42501"
          ? "صلاحية إدارة إعدادات النظام مرفوضة. تحقّق من صلاحية المشرف."
          : ["PGRST204", "42703"].includes(code)
            ? "حقول إعدادات النظام غير مهيّأة. طبّق ملفات إعدادات قاعدة البيانات ثم أعد المحاولة."
            : "تعذّر حفظ إعدادات النظام. راجع Console لمزيد من التفاصيل.",
      );
      setMessageIsError(true);
    } finally {
      setSettingsSaving(false);
    }
  };

  const cleanupMessages = async (mode: "expired" | "all") => {
    if (
      !canManageSettings ||
      messageCleanupMode !== null ||
      (mode === "all" && admin?.role !== "super_admin")
    ) {
      return;
    }

    if (
      mode === "all" &&
      !window.confirm(
        translateDashboard(
          "سيتم حذف جميع الرسائل نهائيًا، ولا يمكن التراجع عن ذلك. هل تريد المتابعة؟",
        ),
      )
    ) {
      return;
    }

    setMessageCleanupMode(mode);
    setMessage("");
    try {
      const client = getSupabaseClient();
      const {
        data: { session },
        error: sessionError,
      } = await client.auth.getSession();
      if (sessionError) throw sessionError;
      if (!session?.access_token) {
        throw new Error("جلسة المستخدم غير صالحة؛ سجّل الدخول مجددًا.");
      }

      const response = await fetch("/api/dashboard/messages/cleanup", {
        method: "POST",
        headers: {
          Authorization: `Bearer ${session.access_token}`,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({ mode, confirm: mode === "all" }),
      });

      let payload: unknown;
      try {
        payload = await response.json();
      } catch {
        throw new Error("تعذّر قراءة استجابة تنظيف الرسائل.");
      }

      if (!response.ok) {
        const apiError =
          typeof payload === "object" &&
          payload !== null &&
          "error" in payload &&
          typeof payload.error === "string"
            ? payload.error
            : "تعذّر تنفيذ تنظيف الرسائل.";
        throw new Error(apiError);
      }

      if (
        typeof payload !== "object" ||
        payload === null ||
        !("deletedCount" in payload) ||
        typeof payload.deletedCount !== "number" ||
        !Number.isSafeInteger(payload.deletedCount) ||
        payload.deletedCount < 0
      ) {
        throw new Error("أعاد تنظيف الرسائل عددًا غير صالح.");
      }

      setMessageCleanupToast({
        mode,
        deletedCount: payload.deletedCount,
      });
    } catch (error) {
      console.error("Could not clean up dashboard messages", error);
      setMessage(
        error instanceof Error
          ? error.message
          : "تعذّر تنفيذ تنظيف الرسائل.",
      );
      setMessageIsError(true);
    } finally {
      setMessageCleanupMode(null);
    }
  };

  const setReportStatus = async (
    report: ReportEntry,
    status: "reviewed" | "dismissed",
  ) => {
    if (!canViewReports) return;
    setReportStatusSavingId(report.id);
    setMessage("");
    try {
      const { error } = await getSupabaseClient().rpc("admin_set_report_status", {
        p_report_id: report.id,
        p_status: status,
      });
      if (error) throw error;
      setReports((current) =>
        current
          .filter(
            (entry) =>
              reportFilter === "all" ||
              reportFilter === status ||
              entry.id !== report.id,
          )
          .map((entry) =>
            entry.id === report.id ? { ...entry, status } : entry,
          ),
      );
      setMessage(
        status === "reviewed" ? "تم تحديث البلاغ إلى تمت المراجعة." : "تم رفض البلاغ.",
      );
      setMessageIsError(false);
      void refreshStats();
    } catch (error) {
      console.error("Could not update report status", error);
      setMessage("تعذّر تغيير حالة البلاغ.");
      setMessageIsError(true);
    } finally {
      setReportStatusSavingId(null);
    }
  };

  const endReportedRoom = async (report: ReportEntry) => {
    if (
      !canViewChats ||
      report.report_type !== "chat" ||
      !report.room_id ||
      !report.room_active
    ) return;
    setEndingRoom(true);
    setMessage("");
    try {
      const { data, error } = await getSupabaseClient().rpc(
        "admin_force_end_chat_room",
        { p_room_id: report.room_id },
      );
      if (error) throw error;
      setReports((current) =>
        current.map((entry) =>
          entry.id === report.id ? { ...entry, room_active: false } : entry,
        ),
      );
      if (data) {
        setChatRooms((current) =>
          current.map((room) =>
            room.room_id === report.room_id
              ? { ...room, status: "ended", ended_at: new Date().toISOString() }
              : room,
          ),
        );
        setMessage("تم إنهاء الغرفة المرتبطة بالبلاغ.");
      } else {
        setMessage("كانت الغرفة منتهية بالفعل.");
      }
      setMessageIsError(false);
      void refreshStats();
    } catch (error) {
      console.error("Could not end the reported chat room", error);
      setMessage("تعذّر إنهاء الغرفة المرتبطة بالبلاغ.");
      setMessageIsError(true);
    } finally {
      setEndingRoom(false);
    }
  };

  const sendReportWarning = async () => {
    if (!canViewReports || !warningReport || !warningText.trim()) return;
    setWarningSaving(true);
    setMessage("");
    try {
      const { error } = await getSupabaseClient().rpc(
        "admin_warn_reported_user",
        {
          p_report_id: warningReport.id,
          p_message: warningText.trim(),
        },
      );
      if (error) throw error;
      setWarningReport(null);
      setMessage("تم إرسال التحذير مباشرة إلى حساب المستخدم وتسجيل الإجراء.");
      setMessageIsError(false);
    } catch (error) {
      console.error("Could not deliver the report warning", error);
      setMessage("تعذّر إرسال التحذير. لم يتم حفظه.");
      setMessageIsError(true);
    } finally {
      setWarningSaving(false);
    }
  };

  const reviewConversation = async (report: ReportEntry) => {
    if (report.report_type !== "chat") return;
    setReviewRoom(report);
    setReviewMessages([]);
    setMessage("");
    const roomExpiresAt = report.room_expires_at
      ? Date.parse(report.room_expires_at)
      : Number.NaN;
    if (!Number.isFinite(roomExpiresAt)) {
      setReviewLoading(false);
      return;
    }

    setReviewLoading(true);
    const requestId = ++messagesRequestRef.current;
    try {
      const { data: messages, error } = await getSupabaseClient().rpc(
        "admin_read_report_chat",
        { p_report_id: report.id },
      );
      if (error) throw error;
      if (requestId === messagesRequestRef.current) setReviewMessages(messages);
    } catch (error) {
      console.error("Could not read the reported chat", error);
      if (requestId === messagesRequestRef.current) {
        setMessage("تعذّرت قراءة المحادثة المرتبطة بالبلاغ.");
        setMessageIsError(true);
      }
    } finally {
      if (requestId === messagesRequestRef.current) setReviewLoading(false);
    }
  };

  const closeReviewConversation = () => {
    messagesRequestRef.current += 1;
    setReviewRoom(null);
    setReviewMessages([]);
    setReviewLoading(false);
  };

  const openChatRoom = async (room: ChatRoomEntry) => {
    if (!canViewChats) return;
    setSelectedRoom(room);
    setSelectedRoomMessages([]);
    setSelectedRoomIps([]);
    setSelectedRoomLoading(true);
    setMessage("");
    const requestId = ++messagesRequestRef.current;

    try {
      const messages = await readChatMessages(room.room_id);
      let ips: RoomIpEntry[] = [];
      if (canBanIps) {
        const { data, error } = await getSupabaseClient().rpc(
          "admin_get_room_user_ips",
          { p_room_id: room.room_id },
        );
        if (error) throw error;
        ips = data;
      }
      if (requestId === messagesRequestRef.current) {
        setSelectedRoomMessages(messages);
        setSelectedRoomIps(ips);
      }
    } catch (error) {
      console.error("Could not load the selected chat room", error);
      if (requestId === messagesRequestRef.current) {
        setMessage("تعذّر تحميل سجل الغرفة أو بيانات المشاركين.");
        setMessageIsError(true);
      }
    } finally {
      if (requestId === messagesRequestRef.current) setSelectedRoomLoading(false);
    }
  };

  const endSelectedRoom = async () => {
    if (!selectedRoom || selectedRoom.status !== "active" || !canViewChats) {
      return;
    }
    setEndingRoom(true);
    setMessage("");
    try {
      const { data, error } = await getSupabaseClient().rpc(
        "admin_force_end_chat_room",
        { p_room_id: selectedRoom.room_id },
      );
      if (error) throw error;
      if (!data) {
        setMessage("الغرفة منتهية بالفعل.");
        setMessageIsError(false);
        return;
      }

      const endedAt = new Date().toISOString();
      setSelectedRoom((current) =>
        current
          ? { ...current, status: "ended", ended_at: endedAt }
          : current,
      );
      setChatRooms((current) =>
        current.map((room) =>
          room.room_id === selectedRoom.room_id
            ? { ...room, status: "ended", ended_at: endedAt }
            : room,
        ),
      );
      setMessage("تم إنهاء الغرفة إجباريًا، وسُجّل الإجراء.");
      setMessageIsError(false);
    } catch (error) {
      console.error("Could not force-end the chat room", error);
      setMessage("تعذّر إنهاء الغرفة.");
      setMessageIsError(true);
    } finally {
      setEndingRoom(false);
    }
  };

  const openBanDialog = (target: BanTarget) => {
    if (!canBanIps) return;
    setBanTarget(target);
    setBanReason("");
    setBanDuration("24h");
    setMessage("");
  };

  const submitIpBan = async (
    target: BanTarget,
    reason: string,
    duration: BanDuration,
  ) => {
    if (!canBanIps || !target.ipAddress.trim() || !reason.trim()) return false;
    setBanSaving(true);
    setMessage("");
    try {
      const { error } = await getSupabaseClient().rpc("admin_ban_ip", {
        p_ip_address: target.ipAddress.trim(),
        p_reason: reason.trim(),
        p_duration: duration,
        p_user_id: target.userId,
        p_room_id: target.roomId,
        p_report_id: target.reportId,
      });
      if (error) throw error;

      if (target.roomId) {
        const endedAt = new Date().toISOString();
        setSelectedRoom((current) =>
          current?.room_id === target.roomId
            ? { ...current, status: "ended", ended_at: endedAt }
            : current,
        );
        setChatRooms((current) =>
          current.map((room) =>
            room.room_id === target.roomId
              ? { ...room, status: "ended", ended_at: endedAt }
              : room,
          ),
        );
      }

      setBanTarget(null);
      setBanReason("");
      setMessage(
        target.roomId
          ? "تم حظر عنوان IP وإنهاء الغرفة النشطة."
          : "تم حظر عنوان IP.",
      );
      setMessageIsError(false);
      void refreshStats();
      if (activeTab === "bans") void loadBannedIps();
      return true;
    } catch (error) {
      console.error("Could not ban the IP address", error);
      setMessage("تعذّر حظر عنوان IP. قد يكون عنوانه المسجّل قد تغيّر.");
      setMessageIsError(true);
      return false;
    } finally {
      setBanSaving(false);
    }
  };

  const submitManualBan = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    void submitIpBan(
      {
        ipAddress: manualIp,
        userId: null,
        roomId: null,
        reportId: null,
        description: translateDashboard("حظر يدوي"),
      },
      manualReason,
      manualDuration,
    ).then((succeeded) => {
      if (succeeded) {
        setManualIp("");
        setManualReason("");
      }
    });
  };

  const unbanIp = async (ipAddress: string) => {
    if (!canBanIps) return;
    setUnbanningIp(ipAddress);
    setMessage("");
    try {
      const { error } = await getSupabaseClient().rpc("admin_unban_ip", {
        p_ip_address: ipAddress,
      });
      if (error) throw error;
      setBannedIps((current) =>
        current.filter((entry) => entry.ip_address !== ipAddress),
      );
      setMessage("تم فك الحظر، وسُجّل الإجراء.");
      setMessageIsError(false);
      void refreshStats();
    } catch (error) {
      console.error("Could not unban the IP address", error);
      setMessage("تعذّر فك الحظر؛ ربما حُذف السجل مسبقًا.");
      setMessageIsError(true);
    } finally {
      setUnbanningIp(null);
    }
  };

  const addModerationTerm = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canManageSettings || !newTerm.trim()) return;
    setTermSaving(true);
    setMessage("");
    try {
      const { data, error } = await getSupabaseClient()
        .from("moderation_terms")
        .insert({ term: newTerm.trim() })
        .select("*")
        .single();
      if (error) throw error;
      setTerms((current) => [data, ...current]);
      setNewTerm("");
      setMessage("أُضيفت عبارة المراجعة وسُجّل الإجراء.");
      setMessageIsError(false);
    } catch (error) {
      console.error("Could not add a moderation term", error);
      setMessage("تعذّر إضافة العبارة؛ تأكد من عدم تكرارها.");
      setMessageIsError(true);
    } finally {
      setTermSaving(false);
    }
  };

  const deleteModerationTerm = async (term: ModerationTerm) => {
    if (!canManageSettings) return;
    setDeletingTermId(term.id);
    setMessage("");
    try {
      const { error } = await getSupabaseClient()
        .from("moderation_terms")
        .delete()
        .eq("id", term.id);
      if (error) throw error;
      setTerms((current) => current.filter((entry) => entry.id !== term.id));
      setMessage("حُذفت عبارة المراجعة وسُجّل الإجراء.");
      setMessageIsError(false);
    } catch (error) {
      console.error("Could not remove a moderation term", error);
      setMessage("تعذّر حذف العبارة.");
      setMessageIsError(true);
    } finally {
      setDeletingTermId(null);
    }
  };

  const addBlockedPattern = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!canManageSettings || !newBlockedPattern.trim()) return;
    setBlockedTermSaving(true);
    setMessage("");
    try {
      const { data, error } = await getSupabaseClient()
        .from("blocked_content_terms")
        .insert({
          pattern: newBlockedPattern.trim(),
          match_type: newBlockedMatchType,
          is_active: true,
        })
        .select("*")
        .single();
      if (error) throw error;
      setBlockedTerms((current) => [data, ...current]);
      setNewBlockedPattern("");
      setMessage("أُضيفت قاعدة الحظر، وتُسجّل جميع التغييرات في سجل النشاط.");
      setMessageIsError(false);
    } catch (error) {
      console.error("Could not add a blocked content pattern", error);
      setMessage("تعذّرت إضافة القاعدة؛ تحقق من الصيغة أو من عدم تكرارها.");
      setMessageIsError(true);
    } finally {
      setBlockedTermSaving(false);
    }
  };

  const toggleBlockedPattern = async (entry: BlockedContentTerm) => {
    if (!canManageSettings) return;
    setTogglingBlockedTermId(entry.id);
    setMessage("");
    try {
      const { error } = await getSupabaseClient()
        .from("blocked_content_terms")
        .update({ is_active: !entry.is_active })
        .eq("id", entry.id);
      if (error) throw error;
      setBlockedTerms((current) =>
        current.map((item) =>
          item.id === entry.id ? { ...item, is_active: !entry.is_active } : item,
        ),
      );
      setMessage(
        entry.is_active ? "تم إيقاف قاعدة الحظر." : "تم تفعيل قاعدة الحظر.",
      );
      setMessageIsError(false);
    } catch (error) {
      console.error("Could not toggle a blocked content pattern", error);
      setMessage("تعذّر تغيير حالة قاعدة الحظر.");
      setMessageIsError(true);
    } finally {
      setTogglingBlockedTermId(null);
    }
  };

  const deleteBlockedPattern = async (entry: BlockedContentTerm) => {
    if (!canManageSettings) return;
    setTogglingBlockedTermId(entry.id);
    setMessage("");
    try {
      const { error } = await getSupabaseClient()
        .from("blocked_content_terms")
        .delete()
        .eq("id", entry.id);
      if (error) throw error;
      setBlockedTerms((current) => current.filter((item) => item.id !== entry.id));
      setMessage("تم حذف قاعدة الحظر.");
      setMessageIsError(false);
    } catch (error) {
      console.error("Could not delete a blocked content pattern", error);
      setMessage("تعذّر حذف قاعدة الحظر.");
      setMessageIsError(true);
    } finally {
      setTogglingBlockedTermId(null);
    }
  };

  const toggleAdminActive = async (target: AdminUser) => {
    if (
      !admin ||
      !canManageAdmins ||
      target.user_id === admin.user_id ||
      (target.role === "super_admin" && admin.role !== "super_admin")
    ) {
      return;
    }

    setSavingAdminId(target.user_id);
    setMessage("");
    try {
      const { error } = await getSupabaseClient()
        .from("admin_users")
        .update({ is_active: !target.is_active })
        .eq("user_id", target.user_id);
      if (error) throw error;
      setAdmins((current) =>
        current.map((entry) =>
          entry.user_id === target.user_id
            ? { ...entry, is_active: !target.is_active }
            : entry,
        ),
      );
      setMessage(target.is_active ? "تم تعطيل حساب المشرف." : "تم تفعيل حساب المشرف.");
      setMessageIsError(false);
    } catch (error) {
      console.error("Could not change admin account status", error);
      setMessage("تعذّر تعديل حالة حساب المشرف.");
      setMessageIsError(true);
    } finally {
      setSavingAdminId(null);
    }
  };

  const saveAdminPermissions = async (targetId: string) => {
    if (!admin || !canManageAdmins || targetId === admin.user_id || !permissionDraft) {
      return;
    }
    const target = admins.find((entry) => entry.user_id === targetId);
    if (!target || (target.role === "super_admin" && admin.role !== "super_admin")) {
      return;
    }

    setSavingAdminId(targetId);
    setMessage("");
    try {
      const { error } = await getSupabaseClient()
        .from("admin_users")
        .update(permissionDraft)
        .eq("user_id", targetId);
      if (error) throw error;
      setAdmins((current) =>
        current.map((entry) =>
          entry.user_id === targetId ? { ...entry, ...permissionDraft } : entry,
        ),
      );
      setEditingAdminId(null);
      setPermissionDraft(null);
      setMessage("تم حفظ صلاحيات المشرف، وسُجّل التعديل في سجل النشاط.");
      setMessageIsError(false);
    } catch (error) {
      console.error("Could not update admin permissions", error);
      setMessage("تعذّر حفظ الصلاحيات. لا يمكن منح صلاحية لا تملكها.");
      setMessageIsError(true);
    } finally {
      setSavingAdminId(null);
    }
  };

  const selectTab = (tab: DashboardTab) => {
    messagesRequestRef.current += 1;
    if (tab === "admins") setAdminsLoading(true);
    if (tab === "activity") setAuditLoading(true);
    if (tab === "visitors") setVisitorProfilesLoading(true);
    if (tab === "reports") setReportsLoading(true);
    if (tab === "chats") {
      setChatRoomsLoading(true);
      setRoomSearchDraft("");
      setRoomSearchApplied("");
      setChatStatusFilter("all");
    }
    if (tab === "bans") setBannedIpsLoading(true);
    if (tab === "wanasTree" && !treeLoadedRef.current) {
      setWanasTreeLoading(true);
    }
    if (tab === "system_settings" && canManageSettings) {
      setSettingsLoading(true);
      setTermsLoading(true);
      setBlockedTermsLoading(true);
    }
    if (tab === "overview") setAnalyticsLoading(true);
    setActiveTab(tab);
    setMessage("");
    setReviewRoom(null);
    setReviewMessages([]);
    setReviewLoading(false);
    setBanTarget(null);
    setSelectedRoom(null);
    setSelectedRoomMessages([]);
    setSelectedRoomIps([]);
    setSelectedRoomLoading(false);
    setWarningReport(null);
  };

  const submitQuickSearch = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const query = quickSearch.trim();
    if (!query) return;

    if (activeTab === "chats" && canViewChats) {
      setRoomSearchDraft(query);
      setRoomSearchApplied(query);
      setChatStatusFilter("all");
      setChatRoomsLoading(true);
      return;
    }
    if (activeTab === "reports" && canViewReports) return;
    if (activeTab === "bans" && canBanIps) return;
    if (activeTab === "admins" && canManageAdmins) return;
    if (activeTab === "activity" && canSeeAudit) return;
    if (activeTab === "visitors" && canViewVisitorProfiles) {
      setVisitorSearchDraft(query);
      setVisitorSearch(query);
      setVisitorPage(0);
      setVisitorProfilesLoading(true);
      return;
    }

    if (/[@]/.test(query) && canManageAdmins) {
      selectTab("admins");
    } else if (/[.:]/.test(query) && canBanIps) {
      selectTab("bans");
    } else if (canViewChats) {
      selectTab("chats");
      setRoomSearchDraft(query);
      setRoomSearchApplied(query);
      setChatRoomsLoading(true);
    } else if (canViewReports) {
      selectTab("reports");
    } else if (canBanIps) {
      selectTab("bans");
    } else if (canManageAdmins) {
      selectTab("admins");
    } else if (canSeeAudit) {
      selectTab("activity");
    }
  };

  const refreshDashboard = () => {
    setMessage("");
    setStatsLoading(true);
    if (activeTab === "admins") setAdminsLoading(true);
    if (activeTab === "activity") setAuditLoading(true);
    if (activeTab === "reports") setReportsLoading(true);
    if (activeTab === "chats") setChatRoomsLoading(true);
    if (activeTab === "bans") setBannedIpsLoading(true);
    if (activeTab === "visitors") setVisitorProfilesLoading(true);
    if (activeTab === "wanasTree") setWanasTreeLoading(true);
    if (activeTab === "system_settings" && canManageSettings) {
      setSettingsLoading(true);
      setTermsLoading(true);
      setBlockedTermsLoading(true);
    }
    if (activeTab === "overview") setAnalyticsLoading(true);
    setRefreshRevision((revision) => revision + 1);
  };

  const exportFilteredReports = () => {
    downloadCsv(
      `wanas-reports-${new Date().toISOString().slice(0, 10)}.csv`,
      [translateDashboard("رقم البلاغ"), translateDashboard("الحالة"), translateDashboard("نوع البلاغ"), translateDashboard("وقت الإنشاء"), translateDashboard("السبب"), translateDashboard("رقم الغرفة"), translateDashboard("المبلغ عنه"), "IP", translateDashboard("الغرفة نشطة")],
      filteredReports.map((report) => [
        report.id,
        translateDashboard(REPORT_STATUS_LABELS[report.status] ?? report.status),
        report.report_type,
        report.created_at,
        report.reason,
        report.room_id ?? report.video_room_id,
        report.reported_user_id,
        report.reported_ip_address,
        report.room_active ? translateDashboard("نعم") : translateDashboard("لا"),
      ]),
    );
  };

  const exportFilteredAudit = () => {
    downloadCsv(
      `wanas-audit-${new Date().toISOString().slice(0, 10)}.csv`,
      [translateDashboard("المشرف"), translateDashboard("الإجراء"), translateDashboard("نوع الهدف"), translateDashboard("معرّف الهدف"), translateDashboard("الوقت"), translateDashboard("التفاصيل")],
      filteredAuditEntries.map((entry) => [
        auditEmails[entry.admin_id] ?? entry.admin_id,
        translateDashboard(ACTION_LABELS[entry.action] ?? entry.action),
        translateDashboard(TARGET_LABELS[entry.target_type] ?? entry.target_type),
        entry.target_id,
        entry.created_at,
        JSON.stringify(entry.details),
      ]),
    );
  };

  if (checkingSession) {
    return (
      <main className={`${styles.page} ${styles.loadingPage}`}>
        <div className={styles.loadingCard} role="status">
          <LoaderCircle className={styles.spinner} size={20} />
          <span>{translateDashboard("جارٍ التحقق من صلاحيات الدخول…")}</span>
        </div>
      </main>
    );
  }

  if (!admin) {
    return (
      <main
        className={`${styles.page} ${styles.loginPage}`}
        dir={getDirection(locale)}
      >
        <div className={styles.loginBackdrop} aria-hidden="true" />
        <div className={styles.loginShell}>
          <section
            className={styles.loginCard}
            aria-labelledby="dashboard-login-title"
          >
            <div className={styles.loginThemeControls}>
              <ThemeToggle showLabel />
            </div>
            <div className={styles.loginFormBrand} aria-label={translateDashboard("وَنَس الإدارة")}>
              <span className={styles.loginBrandMark}>
                <ShieldCheck size={23} />
              </span>
              <span className={styles.loginBrandText}>
                <strong>{translateDashboard("وَنَس")}</strong>
                <small>{translateDashboard("الإدارة")}</small>
              </span>
            </div>
            <p className={styles.eyebrow}>
              <LockKeyhole size={15} />
              {translateDashboard("منطقة إدارية محمية")}</p>
            <h1 id="dashboard-login-title">
              {translateDashboard(twoFactorChallengeId ? "تحقق بخطوتين" : "مرحبًا بعودتك")}
            </h1>
            <p className={styles.loginDescription}>
              {translateDashboard(
                twoFactorChallengeId
                  ? "أدخل رمز التحقق المكوّن من 6 أرقام الذي أرسلناه إلى بريدك الإلكتروني."
                  : "سجّل الدخول بحساب مشرف مفعّل لمتابعة مساحة وَنَس وإدارتها.",
              )}
            </p>

            {message && (
              <p
                className={
                  messageIsError
                    ? styles.loginAlert
                    : `${styles.loginAlert} ${styles.loginNotice}`
                }
                role={messageIsError ? "alert" : "status"}
              >
                {messageIsError ? (
                  <CircleAlert size={18} aria-hidden="true" />
                ) : (
                  <Check size={18} aria-hidden="true" />
                )}
                <span>
                  {translateTwoFactorMessage(
                    message,
                    locale,
                    translateDashboard,
                  )}
                </span>
              </p>
            )}

            {!configured && (
              <p className={styles.loginAlert} role="alert">
                <CircleHelp size={18} aria-hidden="true" />
                <span>{translateDashboard("إعدادات اتصال قاعدة البيانات غير مكتملة على هذا الخادم.")}</span>
              </p>
            )}

            {twoFactorChallengeId ? (
              <form
                key="otp-step"
                className={`${styles.form} ${styles.loginForm} ${styles.loginStep}`}
                onSubmit={handleOtpVerify}
              >
                <div className={styles.field}>
                  <label id="admin-otp-label" htmlFor="admin-otp-1">
                    {translateDashboard("رمز التحقق")}
                  </label>
                  <div
                    className={`${styles.otpCodePanel} ${
                      otpSentPulse ? styles.otpPulse : ""
                    }`}
                  >
                    <div
                      className={`${styles.otpInputs} ${
                        otpShake ? styles.otpShake : ""
                      }`}
                      role="group"
                      aria-labelledby="admin-otp-label"
                      dir="ltr"
                    >
                      {otpDigitValues.map((digit, index) => (
                        <input
                          key={index}
                          ref={(element) => {
                            otpInputRefs.current[index] = element;
                          }}
                          aria-label={translateDashboard(
                            "الخانة {index} من 6",
                          ).replace(
                            "{index}",
                            new Intl.NumberFormat(locale).format(index + 1),
                          )}
                          autoComplete={
                            index === 0 ? "one-time-code" : "off"
                          }
                          className={`${styles.otpInput} ${
                            digit ? styles.otpInputFilled : ""
                          }`}
                          disabled={otpBusy}
                          id={`admin-otp-${index + 1}`}
                          inputMode="numeric"
                          maxLength={1}
                          name={index === 0 ? "otp" : undefined}
                          onChange={(event) =>
                            handleOtpDigitChange(index, event.target.value)
                          }
                          onKeyDown={(event) =>
                            handleOtpKeyDown(event, index)
                          }
                          onPaste={(event) => handleOtpPaste(event, index)}
                          pattern="[0-9]"
                          required
                          type="text"
                          value={digit}
                        />
                      ))}
                    </div>
                  </div>
                </div>
                <button
                  className={`${styles.primaryButton} ${styles.loginSubmit}`}
                  type="submit"
                  disabled={otpBusy || otpCode.length !== 6}
                >
                  {otpBusy ? (
                    <LoaderCircle className={styles.spinner} size={18} aria-hidden="true" />
                  ) : (
                    <ShieldCheck size={17} aria-hidden="true" />
                  )}
                  {otpBusy ? translateDashboard("جارٍ التحقق…") : translateDashboard("تأكيد الدخول")}
                  {!otpBusy && (
                    <ArrowRight
                      className={locale === "ar" ? styles.rtlArrow : undefined}
                      size={16}
                      aria-hidden="true"
                    />
                  )}
                </button>
                <button
                  type="button"
                  className={styles.otpResendButton}
                  aria-label={
                    otpResendSeconds > 0
                      ? translateDashboard(
                          "إعادة الإرسال خلال {seconds} ثانية",
                        ).replace(
                          "{seconds}",
                          new Intl.NumberFormat(locale).format(
                            otpResendSeconds,
                          ),
                        )
                      : undefined
                  }
                  disabled={otpBusy || otpResendSeconds > 0}
                  onClick={handleOtpResend}
                >
                  {otpResendSeconds > 0
                    ? (
                        <>
                          <span>
                            {translateDashboard("إعادة الإرسال خلال")}
                          </span>
                          <span className={styles.otpCountdown}>
                            {new Intl.NumberFormat(locale).format(
                              otpResendSeconds,
                            )}
                          </span>
                          <span>{translateDashboard("ثانية")}</span>
                        </>
                      )
                    : translateDashboard("إعادة إرسال الرمز")}
                </button>
                <button
                  type="button"
                  className={styles.otpBackButton}
                  dir={getDirection(locale)}
                  disabled={otpBusy}
                  onClick={handleOtpBack}
                >
                  <ArrowRight size={15} aria-hidden="true" />
                  {translateDashboard("رجوع لتغيير البريد")}
                </button>
              </form>
            ) : (
            <form
              key="password-step"
              className={`${styles.form} ${styles.loginForm} ${styles.loginStep}`}
              onSubmit={handleLogin}
            >
              <div className={styles.field}>
                <label htmlFor="admin-login-email">{translateDashboard("البريد الإلكتروني")}</label>
                <input
                  autoComplete="email"
                  autoCapitalize="none"
                  className={styles.ltrInput}
                  disabled={loginBusy}
                  id="admin-login-email"
                  inputMode="email"
                  name="email"
                  onChange={(event) => setLoginEmail(event.target.value)}
                  required
                  spellCheck={false}
                  type="email"
                  value={loginEmail}
                />
              </div>
              <div className={styles.field}>
                <label htmlFor="admin-login-password">{translateDashboard("كلمة المرور")}</label>
                <div
                  className={styles.passwordInput}
                  dir={getDirection(locale)}
                >
                  <input
                    autoComplete="current-password"
                    className={styles.ltrInput}
                    dir="ltr"
                    disabled={loginBusy}
                    id="admin-login-password"
                    name="password"
                    onChange={(event) => setLoginPassword(event.target.value)}
                    required
                    type={showLoginPassword ? "text" : "password"}
                    value={loginPassword}
                  />
                  <button
                    aria-label={
                      showLoginPassword
                        ? translateDashboard("إخفاء كلمة المرور")
                        : translateDashboard("إظهار كلمة المرور")
                    }
                    aria-controls="admin-login-password"
                    aria-pressed={showLoginPassword}
                    className={styles.passwordToggle}
                    disabled={loginBusy}
                    onClick={() => setShowLoginPassword((visible) => !visible)}
                    type="button"
                  >
                    {showLoginPassword ? (
                      <EyeOff size={18} aria-hidden="true" />
                    ) : (
                      <Eye size={18} aria-hidden="true" />
                    )}
                  </button>
                </div>
              </div>
              <button
                className={`${styles.primaryButton} ${styles.loginSubmit}`}
                type="submit"
                disabled={!configured || loginBusy}
              >
                {loginBusy ? (
                  <LoaderCircle
                    className={styles.spinner}
                    size={18}
                    aria-hidden="true"
                  />
                ) : (
                  <Shield size={17} aria-hidden="true" />
                )}
                {loginBusy ? translateDashboard("جارٍ التحقق…") : translateDashboard("دخول آمن")}
                {!loginBusy && <ArrowRight size={16} aria-hidden="true" />}
              </button>
            </form>
            )}

            <Link className={styles.loginHomeLink} href={path("/")}>
              <Home size={16} aria-hidden="true" />
              {translateDashboard("العودة إلى الصفحة الرئيسية")}</Link>
          </section>

          <aside className={styles.loginBrandPanel} aria-label={translateDashboard("أمان لوحة وَنَس")}>
            <div className={styles.loginBrandHeader}>
              <span className={styles.brandPanelMark}>
                <MessageCircle size={21} />
                <span>✦</span>
              </span>
              <span>
                <strong>{translateDashboard("وَنَس")}</strong>
                <small>WANAS · ADMINISTRATION</small>
              </span>
            </div>

            <div className={styles.loginBrandContent}>
              <span className={styles.brandPanelEyebrow}>
                {translateDashboard("إشراف واضح. مساحة أكثر أمانًا.")}</span>
              <h2>
                {translateDashboard("كل شيء في مكانه،")}<br />
                <span>{translateDashboard("وكل صلاحية واضحة.")}</span>
              </h2>
              <p>
                {translateDashboard("لوحة تشغيل هادئة تساعد فريق وَنَس على متابعة المنصة واتخاذ القرارات بثقة.")}</p>
              <div className={styles.brandPanelVisual} aria-hidden="true">
                <span className={styles.brandPanelRing} />
                <span className={styles.brandPanelCore}>
                  <ShieldCheck size={34} />
                </span>
                <span className={styles.brandPanelSpark}>✦</span>
              </div>
            </div>

            <div className={styles.loginTrustList}>
              <div className={styles.loginTrustItem}>
                <LockKeyhole size={17} aria-hidden="true" />
                <strong>{translateDashboard("جلسات محمية")}</strong>
                <span>{translateDashboard("دخول موثّق وآمن")}</span>
              </div>
              <div className={styles.loginTrustItem}>
                <ShieldCheck size={17} aria-hidden="true" />
                <strong>{translateDashboard("صلاحيات RBAC")}</strong>
                <span>{translateDashboard("وصول حسب الدور")}</span>
              </div>
              <div className={styles.loginTrustItem}>
                <Radio size={17} aria-hidden="true" />
                <strong>{translateDashboard("مراقبة لحظية")}</strong>
                <span>{translateDashboard("تحديثات مباشرة")}</span>
              </div>
            </div>

            <div className={styles.loginBrandFooter}>
              <span>{translateDashboard("وَنَس | WANAS")}</span>
              <span>{translateDashboard("مساحة للّقاء، لا للأحكام.")}</span>
            </div>
          </aside>
        </div>
      </main>
    );
  }

  const currentTab = navItems.find((item) => item.id === activeTab) ?? navItems[0];
  const visitorPageCount = Math.max(
    1,
    Math.ceil(visitorProfilesFiltered / VISITOR_PAGE_SIZE),
  );
  const visibleStats = Object.entries(stats).filter(([, value]) => value !== null) as [
    keyof typeof STAT_LABELS,
    number | null,
  ][];
  const treeGroups = new Map<string, WanasTreeBranch[]>();
  for (const branch of wanasTree?.branches ?? []) {
    const current = treeGroups.get(branch.language_code) ?? [];
    current.push(branch);
    treeGroups.set(branch.language_code, current);
  }
  const wanasTreeGroups = Array.from(treeGroups.entries());
  const openStatSection = (key: keyof typeof STAT_LABELS) => {
    setQuickSearch("");
    if (key === "pendingReports" && canViewReports) {
      setReportFilter("pending");
      selectTab("reports");
      return;
    }
    if (key === "bannedIps" && canBanIps) {
      selectTab("bans");
      return;
    }
    if (canViewChats) {
      selectTab("chats");
      setChatStatusFilter(key === "activeRooms" ? "active" : "all");
      return;
    }
    if (canViewReports) selectTab("reports");
    else if (canBanIps) selectTab("bans");
  };

  return (
    <main className={`${styles.page} ${styles.workspace}`}>
      {welcomeToastVisible && (
        <aside
          className={`${styles.welcomeToast} ${
            locale === "ar"
              ? styles.welcomeToastArabic
              : styles.welcomeToastLtr
          } ${welcomeToastExiting ? styles.welcomeToastExiting : ""}`}
          role="status"
          aria-live="polite"
          dir={locale === "ar" ? "rtl" : "ltr"}
        >
          <span className={styles.welcomeToastIcon}>
            <BellRing size={19} aria-hidden="true" />
          </span>
          <strong className={styles.welcomeToastMessage}>
            {translateDashboard("تم تسجيل الدخول إلى لوحة إدارة وَنَس بنجاح")}
          </strong>
          {welcomeSoundBlocked && (
            <button
              className={styles.welcomeToastSoundButton}
              type="button"
              aria-label={translateDashboard("تشغيل صوت الترحيب")}
              title={translateDashboard("تشغيل صوت الترحيب")}
              onClick={() => void playWelcomeToastSound()}
            >
              <Volume2 size={16} aria-hidden="true" />
            </button>
          )}
          <button
            className={styles.welcomeToastClose}
            type="button"
            aria-label={translateDashboard("إغلاق إشعار تسجيل الدخول")}
            onClick={() => {
              setWelcomeToastVisible(false);
              setWelcomeToastExiting(false);
            }}
          >
            <X size={17} aria-hidden="true" />
          </button>
          <span
            className={`${styles.welcomeToastProgress} ${
              locale === "ar"
                ? styles.welcomeToastProgressRtl
                : styles.welcomeToastProgressLtr
            }`}
            aria-hidden="true"
          >
            <span />
          </span>
        </aside>
      )}
      <aside className={styles.sidebar}>
        <div className={styles.brand}>
          <span className={styles.brandMark}>
            <ShieldCheck size={22} />
          </span>
          <span className={styles.brandText}>
            <strong>{translateDashboard("وَنَس")}</strong>
            <span>ADMINISTRATION</span>
          </span>
        </div>

        <p className={styles.navLabel}>{translateDashboard("مساحة الإدارة")}</p>
        <nav className={styles.navList} aria-label={translateDashboard("أقسام لوحة الإدارة")}>
          {navItems.map(({ id, label, icon: Icon }) => (
            <button
              className={`${styles.navButton} ${
                activeTab === id ? styles.navButtonActive : ""
              }`}
              key={id}
              type="button"
              aria-current={activeTab === id ? "page" : undefined}
              onClick={() => selectTab(id)}
            >
              <Icon size={17} />
              <span>{label}</span>
            </button>
          ))}
        </nav>

        <div className={styles.sidebarFooter}>
          <LocaleSwitcher />
          <span className={styles.accountLabel}>
            {translateDashboard("الحساب الحالي")}<strong title={admin.email}>{admin.email}</strong>
          </span>
          <button
            className={`${styles.quietButton} ${styles.signOutButton}`}
            type="button"
            onClick={() => void handleSignOut()}
            disabled={signingOut}
          >
            <LogOut size={16} />
            {translateDashboard("تسجيل الخروج")}</button>
        </div>
      </aside>

      <section className={styles.main}>
        <header className={styles.topBar}>
          <div className={styles.topBarTitle}>
            <span>{translateDashboard("إدارة وَنَس")}</span>
            <h1>{currentTab.label}</h1>
          </div>
          <div className={styles.topBarActions}>
            <span className={styles.mobileAccount} title={admin.email}>
              {admin.email}
            </span>
            <span className={styles.roleBadge}>
              <UserRound size={13} />
              {admin.role === "super_admin" ? translateDashboard("مشرف عام") : translateDashboard("مشرف")}
            </span>
            <button
              className={`${styles.quietButton} ${styles.signOutButton}`}
              type="button"
              onClick={() => void handleSignOut()}
              disabled={signingOut}
              aria-label={translateDashboard("تسجيل الخروج")}
              title={translateDashboard("تسجيل الخروج")}
            >
              <LogOut size={16} />
              <span className={styles.desktopSignOut}>{translateDashboard("خروج")}</span>
            </button>
          </div>
        </header>

        <div className={styles.dashboardToolbar}>
          <span
            className={`${styles.realtimeBadge} ${
              realtimeStatus === "connected"
                ? styles.realtimeConnected
                : realtimeStatus === "disconnected"
                  ? styles.realtimeDisconnected
                  : styles.realtimeConnecting
            }`}
            role="status"
          >
            <Radio size={15} />
            {realtimeStatus === "connected"
              ? translateDashboard("متصل لحظيًا")
              : realtimeStatus === "connecting"
                ? translateDashboard("جارٍ الاتصال")
                : translateDashboard("تحديث يدوي")}
          </span>
          <form
            className={styles.quickSearchForm}
            role="search"
            onSubmit={submitQuickSearch}
          >
            <Search size={16} aria-hidden="true" />
            <input
              aria-label={translateDashboard("بحث سريع في قسم الإدارة")}
              value={quickSearch}
              onChange={(event) => setQuickSearch(event.target.value)}
              placeholder={translateDashboard("بحث سريع...")}
            />
            {quickSearch && (
              <button
                className={styles.clearSearchButton}
                type="button"
                aria-label={translateDashboard("مسح البحث")}
                onClick={() => setQuickSearch("")}
              >
                <X size={15} />
              </button>
            )}
            <button type="submit" aria-label={translateDashboard("تنفيذ البحث")}>
              {translateDashboard("بحث")}</button>
          </form>
          <div className={styles.refreshActions}>
            {lastRefreshedAt && (
              <span className={styles.lastRefreshed}>
                {translateDashboard("آخر تحديث")}{" "}
                {formatDate(lastRefreshedAt.toISOString(), locale)}
              </span>
            )}
            <button
              className={styles.secondaryButton}
              type="button"
              onClick={refreshDashboard}
              disabled={statsLoading}
              aria-label={translateDashboard("تحديث بيانات اللوحة")}
              title={translateDashboard("تحديث فوري")}
            >
              <RefreshCw
                className={statsLoading ? styles.spinner : undefined}
                size={15}
              />
              {translateDashboard("تحديث")}</button>
            <ThemeToggle showLabel />
            {canViewReports && (
              <button
                className={styles.secondaryButton}
                type="button"
                onClick={() => void toggleReportSound()}
                aria-label={
                  reportSoundEnabled
                    ? translateDashboard("كتم تنبيه البلاغات")
                    : translateDashboard("تشغيل تنبيه البلاغات")
                }
                aria-pressed={reportSoundEnabled}
                title={
                  reportSoundEnabled
                    ? translateDashboard("تنبيه البلاغات الصوتي مفعّل")
                    : translateDashboard("تفعيل تنبيه البلاغات الصوتي")
                }
              >
                {reportSoundEnabled ? (
                  <Volume2 size={15} />
                ) : (
                  <VolumeX size={15} />
                )}
                {translateDashboard("صوت البلاغات")}</button>
            )}
          </div>
        </div>

        {runtimeMaintenanceMode && (
          <div className={styles.maintenanceNotice} role="alert">
            <TriangleAlert size={18} />
            <div>
              <strong>{translateDashboard("وضع الصيانة مفعّل")}</strong>
              <span>{translateDashboard("تم إيقاف المطابقة الجديدة على المنصة.")}</span>
            </div>
            {canManageSettings && (
              <button type="button" onClick={() => selectTab("overview")}>
                {translateDashboard("إعدادات النظام")}</button>
            )}
          </div>
        )}

        {canViewReports &&
          stats.pendingReports !== null &&
          stats.pendingReports > 0 && (
            <button
              className={styles.pendingReportsNotice}
              type="button"
              onClick={() => {
                setQuickSearch("");
                setReportFilter("pending");
                selectTab("reports");
              }}
            >
              <Flag size={17} />
              <span>
                {translateDashboard("يوجد")}{" "}
                {stats.pendingReports.toLocaleString(locale)}{" "}
                {translateDashboard("بلاغ قيد المراجعة")}
              </span>
              <span>{translateDashboard("مراجعة البلاغات")}</span>
            </button>
          )}

        {message && (
          <p
            className={`${styles.feedback} ${
              !messageIsError ? styles.successFeedback : ""
            }`}
            role={messageIsError ? "alert" : "status"}
          >
            {translateDashboard(message)}
          </p>
        )}
        {messageCleanupToast && (
          <div className={styles.floatingToast} role="status" aria-live="polite">
            <Check size={18} aria-hidden="true" />
            <span>
              {translateDashboard(
                messageCleanupToast.mode === "expired"
                  ? "حُذفت {count} رسالة أقدم من 24 ساعة."
                  : "حُذفت {count} رسالة.",
              ).replace(
                "{count}",
                new Intl.NumberFormat(locale).format(
                  messageCleanupToast.deletedCount,
                ),
              )}
            </span>
          </div>
        )}

        {activeTab === "video" && canViewReports && (
          <VideoDashboard canManageSettings={canManageSettings} />
        )}

        {(activeTab === "overview" || activeTab === "system_settings") && (
          <>
            {activeTab === "overview" && (
              <>
                <div className={styles.sectionIntro}>
                  <h2>{translateDashboard("ملخص المنصة")}</h2>
                  <p>{translateDashboard("إحصاءات مباشرة وفق صلاحيات حسابك الإدارية.")}</p>
                </div>

                {statsLoading && (
                  <div className={styles.loadingCard} role="status">
                    <LoaderCircle className={styles.spinner} size={18} />
                    <span>{translateDashboard("جارٍ تحميل الإحصاءات…")}</span>
                  </div>
                )}

            {!statsLoading && visibleStats.length > 0 && (
              <div className={styles.statsGrid}>
                {visibleStats.map(([key, value]) => {
                  const Icon =
                    key === "queue"
                      ? Activity
                      : key === "pendingReports"
                        ? CircleHelp
                        : key === "bannedIps"
                          ? Shield
                          : Users;
                  return (
                    <button
                      className={styles.statCard}
                      key={key}
                      type="button"
                      onClick={() => openStatSection(key)}
                      aria-label={`${translateDashboard("فتح القسم المرتبط بإحصاء")} ${translateDashboard(STAT_LABELS[key])}`}
                    >
                      <span className={styles.statIcon}>
                        <Icon size={20} />
                      </span>
                      <span className={styles.statCopy}>
                        <span>{translateDashboard(STAT_LABELS[key])}</span>
                        <strong>{value?.toLocaleString(locale) ?? "—"}</strong>
                      </span>
                      <span className={styles.statArrow} aria-hidden="true">
                        ←
                      </span>
                    </button>
                  );
                })}
              </div>
            )}

            {!statsLoading && visibleStats.length === 0 && (
              <div className={styles.emptyState}>
                {translateDashboard("لا توجد إحصاءات متاحة للصلاحيات الحالية.")}</div>
            )}

            {(canViewChats || canViewReports) && (
              <section className={styles.panel} aria-labelledby="analytics-heading">
                <div className={styles.panelHeader}>
                  <div>
                    <h3 id="analytics-heading">{translateDashboard("نشاط المنصة")}</h3>
                    <p>{translateDashboard("مقارنة نشاط اليوم بإجمالي الأيام السبعة الأخيرة.")}</p>
                  </div>
                  <Activity size={19} color="#a9874e" aria-hidden="true" />
                </div>
                {analyticsLoading ? (
                  <div className={styles.loadingCard} role="status">
                    <LoaderCircle className={styles.spinner} size={18} />
                    <span>{translateDashboard("جارٍ تحميل تحليلات النشاط…")}</span>
                  </div>
                ) : (
                  <>
                    <div className={styles.analyticsSummary}>
                      {canViewChats && (
                        <article>
                          <span>{translateDashboard("محادثات اليوم")}</span>
                          <strong>{todayAnalytics?.conversations ?? 0}</strong>
                          <small>
                            {translateDashboard("آخر 7 أيام:")}{" "}
                            {weeklyConversationCount.toLocaleString(locale)}
                          </small>
                        </article>
                      )}
                      {canViewReports && (
                        <article>
                          <span>{translateDashboard("بلاغات اليوم")}</span>
                          <strong>{todayAnalytics?.reports ?? 0}</strong>
                          <small>
                            {translateDashboard("آخر 7 أيام:")}{" "}
                            {weeklyReportCount.toLocaleString(locale)}
                          </small>
                        </article>
                      )}
                    </div>
                    <div className={styles.analyticsChart} aria-label={translateDashboard("نشاط آخر سبعة أيام")}>
                      {analytics.map((entry) => (
                        <div className={styles.analyticsDay} key={entry.activity_date}>
                          <div className={styles.analyticsBars}>
                            {canViewChats && (
                              <span
                                className={styles.conversationBar}
                                style={{
                                  height:
                                    (entry.conversations ?? 0) === 0
                                      ? "0%"
                                      : `${Math.max(
                                          4,
                                          ((entry.conversations ?? 0) /
                                            maximumDailyActivity) *
                                            100,
                                        )}%`,
                                }}
                                title={
                                  locale === "ar"
                                    ? `محادثات: ${entry.conversations ?? 0}`
                                    : locale === "fr"
                                      ? `Conversations : ${entry.conversations ?? 0}`
                                      : `Conversations: ${entry.conversations ?? 0}`
                                }
                              />
                            )}
                            {canViewReports && (
                              <span
                                className={styles.reportBar}
                                style={{
                                  height:
                                    (entry.reports ?? 0) === 0
                                      ? "0%"
                                      : `${Math.max(
                                          4,
                                          ((entry.reports ?? 0) /
                                            maximumDailyActivity) *
                                            100,
                                        )}%`,
                                }}
                                title={
                                  locale === "ar"
                                    ? `بلاغات: ${entry.reports ?? 0}`
                                    : locale === "fr"
                                      ? `Signalements : ${entry.reports ?? 0}`
                                      : `Reports: ${entry.reports ?? 0}`
                                }
                              />
                            )}
                          </div>
                          <time dateTime={entry.activity_date}>
                            {new Intl.DateTimeFormat(locale, {
                              weekday: "short",
                            }).format(new Date(`${entry.activity_date}T12:00:00`))}
                          </time>
                        </div>
                      ))}
                    </div>
                    <div className={styles.analyticsLegend}>
                      {canViewChats && <span className={styles.conversationLegend}>{translateDashboard("المحادثات")}</span>}
                      {canViewReports && <span className={styles.reportLegend}>{translateDashboard("البلاغات")}</span>}
                    </div>
                  </>
                )}
              </section>
            )}

              </>
            )}

            {activeTab === "system_settings" && (
              <>
                <div className={styles.sectionIntro}>
                  <h2>{translateDashboard("إعدادات النظام")}</h2>
                  <p>{translateDashboard("تحكّم في إتاحة وَنَس والمطابقة والتنبيهات وأدوات الصيانة.")}</p>
                </div>

            {admin.role === "super_admin" || admin.can_manage_settings ? (
              <section className={styles.panel} aria-labelledby="settings-heading">
                <div className={styles.panelHeader}>
                  <div>
                    <h3 id="settings-heading">{translateDashboard("إعدادات النظام")}</h3>
                    <p>{translateDashboard("إدارة سياسات الصيانة والمطابقة والتنبيهات.")}</p>
                  </div>
                  <span
                    className={`${styles.settingsState} ${
                      runtimeMaintenanceMode || settings?.read_only_mode
                        ? styles.settingsStatePaused
                        : runtimeMaintenanceMode === false && settings
                          ? styles.settingsStateRunning
                          : styles.realtimeConnecting
                    }`}
                  >
                    {settings?.read_only_mode
                      ? translateDashboard("وضع القراءة فقط")
                      : runtimeMaintenanceMode === null
                        ? translateDashboard("جارٍ التحقق من حالة المطابقة")
                      : runtimeMaintenanceMode
                        ? translateDashboard("المطابقة متوقفة")
                        : translateDashboard("المطابقة تعمل")}
                  </span>
                </div>

                {settingsLoading ? (
                  <div className={styles.loadingCard} role="status">
                    <LoaderCircle className={styles.spinner} size={18} />
                    <span>{translateDashboard("جارٍ تحميل الإعدادات…")}</span>
                  </div>
                ) : settings ? (
                  <form className={styles.settingsForm} onSubmit={saveSettings}>
                    <section className={styles.settingsCard} aria-labelledby="maintenance-settings-heading">
                      <div className={styles.settingsCardHeading}>
                        <h4 id="maintenance-settings-heading">
                          {translateDashboard("وضع الصيانة والتحكم في الوصول")}
                        </h4>
                        <p>{translateDashboard("تحكّم في إتاحة إنشاء المحادثات ودخول الزوار.")}</p>
                      </div>
                      <div className={styles.settingsToggles}>
                        <label className={styles.settingToggle}>
                          <input
                            type="checkbox"
                            checked={pendingMaintenanceMode ?? settingsDraft.maintenance_mode}
                            onChange={(event) => {
                              const nextMode = event.target.checked;
                              setPendingMaintenanceMode(
                                nextMode === settingsDraft.maintenance_mode ? null : nextMode,
                              );
                            }}
                          />
                          <span>
                            <strong>{translateDashboard("وضع الصيانة")}</strong>
                            <small>{translateDashboard("يوقف المطابقة الجديدة ويفرغ الطابور.")}</small>
                          </span>
                        </label>
                        <label className={styles.settingToggle}>
                          <input
                            type="checkbox"
                            checked={settingsDraft.read_only_mode}
                            onChange={(event) => {
                              settingsDirtyRef.current = true;
                              setSettingsDraft((current) => ({
                                ...current,
                                read_only_mode: event.target.checked,
                              }));
                            }}
                          />
                          <span>
                            <strong>{translateDashboard("وضع القراءة فقط")}</strong>
                            <small>{translateDashboard("يمنع بدء محادثات جديدة مع السماح بتصفح الموقع.")}</small>
                          </span>
                        </label>
                        <label className={styles.settingToggle}>
                          <input
                            type="checkbox"
                            checked={settingsDraft.allow_guest_login}
                            onChange={(event) => {
                              settingsDirtyRef.current = true;
                              setSettingsDraft((current) => ({
                                ...current,
                                allow_guest_login: event.target.checked,
                              }));
                            }}
                          />
                          <span>
                            <strong>{translateDashboard("السماح بدخول الزوار الجدد")}</strong>
                            <small>{translateDashboard("عند الإيقاف، لا يمكن للزوار بدء جلسات أو محادثات جديدة.")}</small>
                          </span>
                        </label>
                      </div>
                      <div className={styles.settingsFieldGrid}>
                        <label className={styles.field}>
                          {translateDashboard("رسالة الصيانة بالعربية")}
                          <textarea
                            dir="rtl"
                            value={settingsDraft.maintenance_message_ar}
                            maxLength={1000}
                            onChange={(event) => {
                              settingsDirtyRef.current = true;
                              setSettingsDraft((current) => ({
                                ...current,
                                maintenance_message_ar: event.target.value,
                              }));
                            }}
                          />
                        </label>
                        <label className={styles.field}>
                          {translateDashboard("رسالة الصيانة بالإنجليزية")}
                          <textarea
                            dir="ltr"
                            value={settingsDraft.maintenance_message_en}
                            maxLength={1000}
                            onChange={(event) => {
                              settingsDirtyRef.current = true;
                              setSettingsDraft((current) => ({
                                ...current,
                                maintenance_message_en: event.target.value,
                              }));
                            }}
                          />
                        </label>
                        <label className={styles.field}>
                          {translateDashboard("رسالة الصيانة بالفرنسية")}
                          <textarea
                            dir="ltr"
                            value={settingsDraft.maintenance_message_fr}
                            maxLength={1000}
                            onChange={(event) => {
                              settingsDirtyRef.current = true;
                              setSettingsDraft((current) => ({
                                ...current,
                                maintenance_message_fr: event.target.value,
                              }));
                            }}
                          />
                        </label>
                        <label className={styles.field}>
                          {translateDashboard("وقت انتهاء الصيانة المتوقع")}
                          <input
                            type="datetime-local"
                            value={toDateTimeLocalValue(settingsDraft.maintenance_ends_at)}
                            onChange={(event) => {
                              settingsDirtyRef.current = true;
                              setSettingsDraft((current) => ({
                                ...current,
                                maintenance_ends_at: fromDateTimeLocalValue(event.target.value),
                              }));
                            }}
                          />
                        </label>
                      </div>
                      {pendingMaintenanceMode !== null && (
                        <div className={styles.settingsConfirmation} role="alert">
                          <TriangleAlert size={16} />
                          <span>
                            {pendingMaintenanceMode
                              ? translateDashboard("سيؤدي هذا إلى إيقاف المطابقة الجديدة وإفراغ الطابور.")
                              : translateDashboard("سيؤدي هذا إلى إعادة إتاحة المطابقة للزوار.")}
                          </span>
                          <button
                            className={styles.secondaryButton}
                            type="button"
                            onClick={() => {
                              settingsDirtyRef.current = true;
                              setSettingsDraft((current) => ({
                                ...current,
                                maintenance_mode: pendingMaintenanceMode,
                              }));
                              setPendingMaintenanceMode(null);
                            }}
                          >
                            {translateDashboard("تأكيد التغيير")}
                          </button>
                          <button
                            className={styles.quietButton}
                            type="button"
                            onClick={() => setPendingMaintenanceMode(null)}
                          >
                            {translateDashboard("إلغاء")}
                          </button>
                        </div>
                      )}
                    </section>

                    <section className={styles.settingsCard} aria-labelledby="matching-settings-heading">
                      <div className={styles.settingsCardHeading}>
                        <h4 id="matching-settings-heading">
                          {translateDashboard("التحكم في المطابقة والضغط")}
                        </h4>
                        <p>{translateDashboard("حدّد سعة الطابور والمحادثات النشطة وسلوك المطابقة.")}</p>
                      </div>
                      <div className={styles.settingsFieldGrid}>
                        <label className={styles.field}>
                          {translateDashboard("الحد الأقصى للمتصلين في الطابور والغرف النشطة")}
                          <input
                            type="number"
                            min={1}
                            max={100000}
                            step={1}
                            value={settingsDraft.max_concurrent_users}
                            onChange={(event) => {
                              settingsDirtyRef.current = true;
                              const value = Number(event.target.value);
                              setSettingsDraft((current) => ({
                                ...current,
                                max_concurrent_users: Number.isFinite(value)
                                  ? Math.min(100000, Math.max(1, Math.trunc(value)))
                                  : current.max_concurrent_users,
                              }));
                            }}
                            required
                          />
                          <small>{translateDashboard("يُحتسب كل مستخدم مرة واحدة في الطابور أو الغرف النشطة.")}</small>
                        </label>
                        <label className={styles.field}>
                          {translateDashboard("الحد الأقصى للرسائل لكل مستخدم في الدقيقة")}
                          <input
                            type="number"
                            min={1}
                            max={300}
                            step={1}
                            value={settingsDraft.max_messages_per_minute}
                            onChange={(event) => {
                              settingsDirtyRef.current = true;
                              const value = Number(event.target.value);
                              setSettingsDraft((current) => ({
                                ...current,
                                max_messages_per_minute: Number.isFinite(value)
                                  ? Math.min(300, Math.max(1, Math.trunc(value)))
                                  : current.max_messages_per_minute,
                              }));
                            }}
                            required
                          />
                          <small>{translateDashboard("القيمة المسموحة من 1 إلى 300 رسالة.")}</small>
                        </label>
                        <label className={styles.field}>
                          {translateDashboard("الانتظار بين طلبات المطابقة (ثانية)")}
                          <input
                            type="number"
                            min={0}
                            max={3600}
                            step={1}
                            value={settingsDraft.matchmaking_cooldown_seconds}
                            onChange={(event) => {
                              settingsDirtyRef.current = true;
                              const value = Number(event.target.value);
                              setSettingsDraft((current) => ({
                                ...current,
                                matchmaking_cooldown_seconds: Number.isFinite(value)
                                  ? Math.min(3600, Math.max(0, Math.trunc(value)))
                                  : current.matchmaking_cooldown_seconds,
                              }));
                            }}
                            required
                          />
                          <small>{translateDashboard("القيمة المسموحة من 0 إلى 3600 ثانية.")}</small>
                        </label>
                        <label className={styles.field}>
                          {translateDashboard("مهلة التطابق البديل مع ANY (ثانية)")}
                          <input
                            type="number"
                            min={0}
                            max={3600}
                            step={1}
                            value={settingsDraft.matchmaking_fallback_delay_seconds}
                            onChange={(event) => {
                              settingsDirtyRef.current = true;
                              const value = Number(event.target.value);
                              setSettingsDraft((current) => ({
                                ...current,
                                matchmaking_fallback_delay_seconds: Number.isFinite(value)
                                  ? Math.min(3600, Math.max(0, Math.trunc(value)))
                                  : current.matchmaking_fallback_delay_seconds,
                              }));
                            }}
                            required
                          />
                          <small>{translateDashboard("لا يبدأ التطابق البديل إلا بعد مرور المهلة على الطرفين.")}</small>
                        </label>
                      </div>
                      <label className={styles.matchingToggle}>
                        <input
                          type="checkbox"
                          checked={settingsDraft.allow_any_country_fallback}
                          onChange={(event) => {
                            settingsDirtyRef.current = true;
                            setSettingsDraft((current) => ({
                              ...current,
                              allow_any_country_fallback: event.target.checked,
                            }));
                          }}
                        />
                        <span>
                          <strong>{translateDashboard("السماح بالتطابق مع من اختار ANY")}</strong>
                          <small>{translateDashboard("لا يتجاوز هذا الخيار اللغة أو يطابق مستخدمين اختاروا دولًا مختلفة.")}</small>
                        </span>
                      </label>
                    </section>

                    <section className={styles.settingsCard} aria-labelledby="announcement-settings-heading">
                      <div className={styles.settingsCardHeading}>
                        <h4 id="announcement-settings-heading">
                          {translateDashboard("شريط التنبيهات العامة")}
                        </h4>
                        <p>{translateDashboard("انشر تنبيهًا عامًا وحدّد شكله وموعد انتهائه تلقائيًا.")}</p>
                      </div>
                      <label className={styles.field}>
                        {translateDashboard("نص التنبيه")}
                        <textarea
                          value={settingsDraft.announcement_text}
                          maxLength={1000}
                          onChange={(event) => {
                            settingsDirtyRef.current = true;
                            setSettingsDraft((current) => ({
                              ...current,
                              announcement_text: event.target.value,
                            }));
                          }}
                        />
                        <small className={styles.characterCount}>
                          {settingsDraft.announcement_text.length}/1000
                        </small>
                      </label>
                      <div className={styles.settingsFieldGrid}>
                        <label className={styles.field}>
                          {translateDashboard("نوع التنبيه")}
                          <select
                            value={settingsDraft.announcement_type}
                            onChange={(event) => {
                              const value = event.currentTarget.value;
                              if (value === "info" || value === "warning" || value === "urgent") {
                                settingsDirtyRef.current = true;
                                setSettingsDraft((current) => ({
                                  ...current,
                                  announcement_type: value,
                                }));
                              }
                            }}
                          >
                            <option value="info">{translateDashboard("معلومات")}</option>
                            <option value="warning">{translateDashboard("تحذير")}</option>
                            <option value="urgent">{translateDashboard("عاجل")}</option>
                          </select>
                        </label>
                        <label className={styles.field}>
                          {translateDashboard("وقت انتهاء التنبيه")}
                          <input
                            type="datetime-local"
                            value={toDateTimeLocalValue(settingsDraft.announcement_expires_at)}
                            onChange={(event) => {
                              settingsDirtyRef.current = true;
                              setSettingsDraft((current) => ({
                                ...current,
                                announcement_expires_at: fromDateTimeLocalValue(event.target.value),
                              }));
                            }}
                          />
                        </label>
                      </div>
                    </section>

                    <div className={styles.settingsFormActions}>
                      <button
                        className={styles.primaryButton}
                        type="submit"
                        disabled={settingsSaving || pendingMaintenanceMode !== null}
                      >
                        {settingsSaving ? (
                          <LoaderCircle className={styles.spinner} size={17} />
                        ) : (
                          <Save size={17} />
                        )}
                        {translateDashboard("حفظ الإعدادات")}
                      </button>
                    </div>
                  </form>
                ) : (
                  <div className={styles.emptyState}>{translateDashboard("تعذّر جلب إعدادات النظام.")}</div>
                )}
              </section>
            ) : null}

            <div className={styles.sectionIntro}>
              <h3>{translateDashboard("أدوات الصيانة السريعة")}</h3>
            </div>

            {canManageSettings && (
              <section className={styles.panel} aria-labelledby="message-cleanup-heading">
                <div className={styles.panelHeader}>
                  <div>
                    <h3 id="message-cleanup-heading">
                      {translateDashboard("تنظيف الرسائل")}
                    </h3>
                    <p>
                      {translateDashboard(
                        "احذف الرسائل التي تجاوز عمرها 24 ساعة لتقليل مساحة التخزين. يعمل التنظيف التلقائي كل ساعة بعد تفعيل pg_cron.",
                      )}
                    </p>
                  </div>
                  <Trash2 size={19} color="#a9874e" aria-hidden="true" />
                </div>
                <div className={styles.cleanupActions}>
                  <button
                    className={styles.secondaryButton}
                    type="button"
                    disabled={messageCleanupMode !== null}
                    onClick={() => void cleanupMessages("expired")}
                  >
                    {messageCleanupMode === "expired" ? (
                      <LoaderCircle className={styles.spinner} size={16} />
                    ) : (
                      <Trash2 size={16} aria-hidden="true" />
                    )}
                    {translateDashboard(
                      messageCleanupMode === "expired"
                        ? "جارٍ تنظيف الرسائل..."
                        : "تنظيف الرسائل الأقدم من 24 ساعة",
                    )}
                  </button>
                  {admin?.role === "super_admin" && (
                    <button
                      className={styles.dangerButton}
                      type="button"
                      disabled={messageCleanupMode !== null}
                      onClick={() => void cleanupMessages("all")}
                    >
                      {messageCleanupMode === "all" ? (
                        <LoaderCircle className={styles.spinner} size={16} />
                      ) : (
                        <Trash2 size={16} aria-hidden="true" />
                      )}
                      {translateDashboard(
                        messageCleanupMode === "all"
                          ? "جارٍ مسح الرسائل..."
                          : "مسح جميع الرسائل يدويًا",
                      )}
                    </button>
                  )}
                </div>
              </section>
            )}

            {canManageSettings && (
              <section className={styles.panel} aria-labelledby="moderation-terms-heading">
                <div className={styles.panelHeader}>
                  <div>
                    <h3 id="moderation-terms-heading">{translateDashboard("عبارات المراجعة")}</h3>
                    <p>
                      {translateDashboard("تُعلّم الغرف التي تتضمن أي عبارة أدناه للمراجعة؛ ولا تمنع إرسال الرسائل.")}</p>
                  </div>
                  <CircleAlert size={19} color="#a9874e" aria-hidden="true" />
                </div>

                <form className={styles.termForm} onSubmit={addModerationTerm}>
                  <label className={styles.field}>
                    {translateDashboard("كلمة أو عبارة")}<input
                      value={newTerm}
                      maxLength={120}
                      onChange={(event) => setNewTerm(event.target.value)}
                      required
                    />
                  </label>
                  <button
                    className={styles.primaryButton}
                    type="submit"
                    disabled={termSaving || !newTerm.trim()}
                  >
                    {termSaving ? (
                      <LoaderCircle className={styles.spinner} size={16} />
                    ) : (
                      <Plus size={16} />
                    )}
                    {translateDashboard("إضافة عبارة")}</button>
                </form>

                {termsLoading ? (
                  <div className={styles.loadingCard} role="status">
                    <LoaderCircle className={styles.spinner} size={18} />
                    <span>{translateDashboard("جارٍ تحميل عبارات المراجعة…")}</span>
                  </div>
                ) : terms.length === 0 ? (
                  <div className={styles.emptyState}>
                    {translateDashboard("لا توجد عبارات مضافة؛ لن تظهر علامة الكلمات المحظورة على الغرف.")}</div>
                ) : (
                  <div className={styles.termList}>
                    {terms.map((term) => (
                      <div className={styles.termItem} key={term.id}>
                        <bdi>{term.term}</bdi>
                        <button
                          className={styles.quietButton}
                          type="button"
                          aria-label={`${translateDashboard("حذف العبارة")} ${term.term}`}
                          title={translateDashboard("حذف العبارة")}
                          disabled={deletingTermId === term.id}
                          onClick={() => void deleteModerationTerm(term)}
                        >
                          {deletingTermId === term.id ? (
                            <LoaderCircle className={styles.spinner} size={15} />
                          ) : (
                            <Trash2 size={15} />
                          )}
                        </button>
                      </div>
                    ))}
                  </div>
                )}
              </section>
            )}

            {canManageSettings && (
              <section className={styles.panel} aria-labelledby="blocked-content-heading">
                <div className={styles.panelHeader}>
                  <div>
                    <h3 id="blocked-content-heading">{translateDashboard("الكلمات والروابط المحظورة")}</h3>
                    <p>
                      {translateDashboard("تُرفض الرسائل المطابقة من قاعدة البيانات، حتى عند تجاوز الواجهة. أضف كلمة/عبارة أو نطاقًا مثل example.com.")}</p>
                  </div>
                  <Shield size={19} color="#a9874e" aria-hidden="true" />
                </div>

                <form className={styles.blockedPatternForm} onSubmit={addBlockedPattern}>
                  <label className={styles.field}>
                    {translateDashboard("نوع القاعدة")}<select
                      value={newBlockedMatchType}
                      onChange={(event) =>
                        setNewBlockedMatchType(event.target.value as "phrase" | "link")
                      }
                    >
                      <option value="phrase">{translateDashboard("كلمة أو عبارة")}</option>
                      <option value="link">{translateDashboard("نطاق أو رابط")}</option>
                    </select>
                  </label>
                  <label className={styles.field}>
                    {newBlockedMatchType === "link" ? translateDashboard("النطاق") : translateDashboard("الكلمة أو العبارة")}
                    <input
                      value={newBlockedPattern}
                      maxLength={200}
                      onChange={(event) => setNewBlockedPattern(event.target.value)}
                      placeholder={
                        newBlockedMatchType === "link" ? "example.com" : translateDashboard("عبارة محظورة")
                      }
                      required
                    />
                  </label>
                  <button
                    className={styles.primaryButton}
                    type="submit"
                    disabled={blockedTermSaving || !newBlockedPattern.trim()}
                  >
                    {blockedTermSaving ? (
                      <LoaderCircle className={styles.spinner} size={16} />
                    ) : (
                      <Plus size={16} />
                    )}
                    {translateDashboard("إضافة قاعدة")}</button>
                </form>

                {blockedTermsLoading ? (
                  <div className={styles.loadingCard} role="status">
                    <LoaderCircle className={styles.spinner} size={18} />
                    <span>{translateDashboard("جارٍ تحميل قواعد المحتوى…")}</span>
                  </div>
                ) : blockedTermsError ? (
                  <div
                    className={`${styles.feedback} ${styles.treeErrorNotice}`}
                    role="alert"
                  >
                    <span>
                      {translateDashboard(blockedTermsError.message)}
                      {blockedTermsError.diagnostic && (
                        <code className={styles.errorDiagnostic} dir="ltr">
                          {blockedTermsError.diagnostic}
                        </code>
                      )}
                    </span>
                    <button
                      className={styles.secondaryButton}
                      type="button"
                      onClick={() => void loadBlockedTerms()}
                    >
                      <RefreshCw size={15} />
                      {translateDashboard("إعادة المحاولة")}
                    </button>
                  </div>
                ) : blockedTerms.length === 0 ? (
                  <div className={styles.emptyState}>{translateDashboard("لا توجد قواعد حظر للمحتوى.")}</div>
                ) : (
                  <div className={styles.blockedPatternList}>
                    {blockedTerms.map((entry) => (
                      <article className={styles.blockedPatternItem} key={entry.id}>
                        <div>
                          <bdi>
                            {entry.pattern}
                          </bdi>
                          <span>
                            {entry.match_type === "link" ? translateDashboard("نطاق / رابط") : translateDashboard("كلمة / عبارة")}
                          </span>
                        </div>
                        <span
                          className={`${styles.statusBadge} ${
                            entry.is_active ? styles.statusActive : styles.statusInactive
                          }`}
                        >
                          {entry.is_active ? translateDashboard("فعّالة") : translateDashboard("متوقفة")}
                        </span>
                        <button
                          className={styles.secondaryButton}
                          type="button"
                          disabled={togglingBlockedTermId === entry.id}
                          onClick={() => void toggleBlockedPattern(entry)}
                        >
                          {togglingBlockedTermId === entry.id ? (
                            <LoaderCircle className={styles.spinner} size={15} />
                          ) : entry.is_active ? (
                            <X size={15} />
                          ) : (
                            <Check size={15} />
                          )}
                          {entry.is_active ? translateDashboard("إيقاف") : translateDashboard("تفعيل")}
                        </button>
                        <button
                          className={styles.quietButton}
                          type="button"
                          aria-label={`${translateDashboard("حذف قاعدة")} ${entry.pattern}`}
                          disabled={togglingBlockedTermId === entry.id}
                          onClick={() => void deleteBlockedPattern(entry)}
                        >
                          <Trash2 size={15} />
                        </button>
                      </article>
                    ))}
                  </div>
                )}
              </section>
            )}
          </>
        )}
          </>
        )}

        {activeTab === "visitors" && canViewVisitorProfiles && (
          <section aria-labelledby="visitor-profiles-heading">
            <div className={styles.sectionIntro}>
              <div>
                <h2 id="visitor-profiles-heading">
                  {translateDashboard("ملفات الزوار")}
                </h2>
                <p>
                  {translateDashboard("عرض آمن لبيانات ملفات الزوار حسب صلاحيات المشرف.")}
                </p>
              </div>
              <button
                className={styles.secondaryButton}
                type="button"
                disabled={visitorProfilesLoading}
                onClick={() => void loadVisitorProfiles()}
              >
                {visitorProfilesLoading ? (
                  <LoaderCircle className={styles.spinner} size={16} />
                ) : (
                  <RefreshCw size={16} />
                )}
                {translateDashboard("تحديث الملفات")}
              </button>
            </div>

            <div className={styles.visitorToolbar}>
              <form
                className={styles.visitorSearchForm}
                onSubmit={(event) => {
                  event.preventDefault();
                  setVisitorPage(0);
                  setVisitorSearch(visitorSearchDraft.trim());
                }}
              >
                <label className={styles.field}>
                  {translateDashboard("البحث بالاسم أو اسم المستخدم")}
                  <input
                    type="search"
                    value={visitorSearchDraft}
                    maxLength={120}
                    onChange={(event) => setVisitorSearchDraft(event.target.value)}
                  />
                </label>
                <button className={styles.primaryButton} type="submit">
                  <Search size={16} />
                  {translateDashboard("بحث")}
                </button>
              </form>

              <div
                className={styles.visitorAccountFilters}
                role="group"
                aria-label={translateDashboard("تصفية حسب الحساب")}
              >
                {(
                  [
                    ["all", "الكل"],
                    ["username", "أصحاب يوزر"],
                    ["guest", "ضيوف"],
                  ] as const
                ).map(([filter, label]) => (
                  <button
                    className={`${styles.visitorFilterButton} ${
                      visitorAccountFilter === filter
                        ? styles.visitorFilterButtonActive
                        : ""
                    }`}
                    key={filter}
                    type="button"
                    aria-pressed={visitorAccountFilter === filter}
                    onClick={() => {
                      setVisitorAccountFilter(filter);
                      setVisitorPage(0);
                    }}
                  >
                    {translateDashboard(label)}
                  </button>
                ))}
              </div>

              <div className={styles.visitorSelects}>
                <label className={styles.field}>
                  {translateDashboard("شريحة العمر")}
                  <select
                    value={visitorAgeFilter}
                    onChange={(event) => {
                      const value = event.currentTarget.value;
                      if (isVisitorAgeFilter(value)) {
                        setVisitorAgeFilter(value);
                        setVisitorPage(0);
                      }
                    }}
                  >
                    <option value="all">{translateDashboard("كل الشرائح")}</option>
                    {VISITOR_AGE_RANGES.map((ageRange) => (
                      <option key={ageRange} value={ageRange}>
                        {ageRange.replace("-", "–")}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={styles.field}>
                  {translateDashboard("الترتيب")}
                  <select
                    value={visitorSort}
                    onChange={(event) => {
                      const value = event.currentTarget.value;
                      if (isVisitorSort(value)) {
                        setVisitorSort(value);
                        setVisitorPage(0);
                      }
                    }}
                  >
                    <option value="newest">{translateDashboard("الأحدث أولًا")}</option>
                    <option value="oldest">{translateDashboard("الأقدم أولًا")}</option>
                    <option value="recentlyUpdated">
                      {translateDashboard("الأحدث تحديثًا")}
                    </option>
                    <option value="nameAscending">
                      {translateDashboard("الاسم تصاعديًا")}
                    </option>
                  </select>
                </label>
              </div>
            </div>

            <div className={styles.visitorCount} aria-live="polite">
              <span>{translateDashboard("إجمالي الملفات")}</span>
              <strong>{visitorProfilesTotal.toLocaleString(locale)}</strong>
              <span>
                {translateDashboard("النتائج المطابقة")}{" "}
                {visitorProfilesFiltered.toLocaleString(locale)}
              </span>
            </div>

            {visitorProfilesLoading ? (
              <div className={styles.loadingCard} role="status">
                <LoaderCircle className={styles.spinner} size={18} />
                <span>{translateDashboard("جارٍ تحميل ملفات الزوار…")}</span>
              </div>
            ) : visitorProfilesError ? (
              <div
                className={`${styles.feedback} ${styles.treeErrorNotice}`}
                role="alert"
              >
                <span>
                  {translateDashboard(visitorProfilesError.message)}
                  {visitorProfilesError.diagnostic && (
                    <code className={styles.errorDiagnostic} dir="ltr">
                      {visitorProfilesError.diagnostic}
                    </code>
                  )}
                </span>
                <button
                  className={styles.secondaryButton}
                  type="button"
                  onClick={() => void loadVisitorProfiles()}
                >
                  <RefreshCw size={15} />
                  {translateDashboard("إعادة المحاولة")}
                </button>
              </div>
            ) : visitorProfiles.length === 0 ? (
              <div className={styles.emptyState}>
                {translateDashboard("لا توجد ملفات زوار مطابقة.")}
              </div>
            ) : (
              <div className={styles.visitorList}>
                {visitorProfiles.map((profile) => (
                  <article
                    className={styles.visitorCard}
                    key={profile.visitor_id}
                  >
                    <header className={styles.visitorCardHeader}>
                      <div className={styles.visitorIdentity}>
                        <span className={styles.visitorNameWithStar}>
                          <strong>
                            {profile.display_name ??
                              translateDashboard("لم يحدد اسمًا ظاهرًا")}
                          </strong>
                          {profile.is_starred && (
                            <Star
                              className={styles.visitorStarBadge}
                              size={16}
                              fill="currentColor"
                              aria-label={translateDashboard(
                                "حاصل على النجمة الذهبية",
                              )}
                            />
                          )}
                        </span>
                        {profile.username ? (
                          <bdi className={styles.visitorUsername} dir="ltr">
                            @{profile.username}
                          </bdi>
                        ) : (
                          <span className={styles.visitorUsername}>
                            {translateDashboard("بدون يوزر")}
                          </span>
                        )}
                      </div>
                      <div className={styles.visitorCardActions}>
                        <span
                          className={`${styles.visitorStarStatus} ${
                            profile.is_starred
                              ? styles.visitorStarStatusAwarded
                              : styles.visitorStarStatusUnawarded
                          }`}
                          role="status"
                          aria-live="polite"
                        >
                          <Star
                            size={13}
                            fill={profile.is_starred ? "currentColor" : "none"}
                            aria-hidden="true"
                          />
                          {translateDashboard(
                            profile.is_starred
                              ? "النجمة الذهبية ممنوحة"
                              : "النجمة الذهبية غير ممنوحة",
                          )}
                        </span>
                        <span
                          className={`${styles.statusBadge} ${
                            profile.show_name
                              ? styles.statusActive
                              : styles.statusInactive
                          }`}
                        >
                          {profile.show_name
                            ? translateDashboard("الاسم ظاهر")
                            : translateDashboard("الاسم مخفي")}
                        </span>
                        <button
                          className={`${styles.visitorStarButton} ${
                            profile.is_starred
                              ? styles.visitorStarButtonActive
                              : ""
                          }`}
                          type="button"
                          aria-pressed={profile.is_starred}
                          aria-label={translateDashboard(
                            profile.is_starred
                              ? "سحب النجمة الذهبية من المستخدم"
                              : "منح نجمة ذهبية للمستخدم",
                          )}
                          disabled={
                            savingVisitorStarId !== null ||
                            clearingVisitorUsernameId !== null
                          }
                          onClick={() => void setVisitorStar(profile)}
                        >
                          {savingVisitorStarId === profile.visitor_id ? (
                            <LoaderCircle
                              className={styles.spinner}
                              size={15}
                            />
                          ) : (
                            <Star
                              size={15}
                              fill={
                                profile.is_starred ? "currentColor" : "none"
                              }
                            />
                          )}
                          {translateDashboard(
                            profile.is_starred
                              ? "إلغاء النجمة الذهبية"
                              : "منح نجمة ذهبية",
                          )}
                        </button>
                        <button
                          className={styles.visitorClearUsernameButton}
                          type="button"
                          aria-label={translateDashboard("مسح اليوزر")}
                          title={translateDashboard("مسح اليوزر")}
                          disabled={
                            !profile.username ||
                            savingVisitorStarId !== null ||
                            clearingVisitorUsernameId !== null
                          }
                          onClick={() => {
                            setVisitorUsernameClearError("");
                            setVisitorUsernameClearTarget(profile);
                          }}
                        >
                          <UserRound size={14} aria-hidden="true" />
                          {translateDashboard("مسح اليوزر")}
                        </button>
                      </div>
                    </header>

                    <dl className={styles.visitorFacts}>
                      <div>
                        <dt>{translateDashboard("النوع")}</dt>
                        <dd>
                          {translateDashboard(
                            profile.gender === "boy" ? "ذكر" : "أنثى",
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt>{translateDashboard("شريحة العمر")}</dt>
                        <dd>{profile.age_range.replace("-", "–")}</dd>
                      </div>
                      <div>
                        <dt>{translateDashboard("تاريخ التسجيل")}</dt>
                        <dd>{formatDate(profile.created_at, locale)}</dd>
                      </div>
                      <div>
                        <dt>{translateDashboard("آخر تحديث")}</dt>
                        <dd>{formatDate(profile.updated_at, locale)}</dd>
                      </div>
                      {canBanIps && (
                        <div>
                          <dt>IP</dt>
                          <dd>
                            {profile.ip_address ? (
                              <bdi dir="ltr">{profile.ip_address}</bdi>
                            ) : (
                              translateDashboard("غير متوفر")
                            )}
                          </dd>
                        </div>
                      )}
                    </dl>
                  </article>
                ))}
              </div>
            )}

            {!visitorProfilesLoading &&
              !visitorProfilesError &&
              visitorProfilesFiltered > VISITOR_PAGE_SIZE && (
                <nav
                  className={styles.visitorPagination}
                  aria-label={translateDashboard("صفحات ملفات الزوار")}
                >
                  <button
                    className={styles.secondaryButton}
                    type="button"
                    disabled={visitorPage === 0}
                    onClick={() => setVisitorPage((page) => Math.max(0, page - 1))}
                  >
                    {translateDashboard("السابق")}
                  </button>
                  <span>
                    {visitorPage + 1} {translateDashboard("من")}{" "}
                    {visitorPageCount.toLocaleString(locale)}
                  </span>
                  <button
                    className={styles.secondaryButton}
                    type="button"
                    disabled={visitorPage + 1 >= visitorPageCount}
                    onClick={() =>
                      setVisitorPage((page) =>
                        Math.min(visitorPageCount - 1, page + 1),
                      )
                    }
                  >
                    {translateDashboard("التالي")}
                  </button>
                </nav>
              )}
          </section>
        )}

        {activeTab === "wanasTree" && canViewChats && (
          <section aria-labelledby="wanas-tree-heading">
            <div className={styles.sectionIntro}>
              <h2 id="wanas-tree-heading">{translateDashboard("شجرة وَنَس")}</h2>
              <p>
                {translateDashboard("مراقبة مجمّعة لحركة الانتظار والمحادثات حسب اللغة والدولة، دون عرض بيانات المستخدمين أو محتوى الرسائل.")}</p>
              {wanasTree && (
                <small className={styles.treeUpdated}>
                  {translateDashboard("آخر تحديث:")}{" "}
                  {formatDate(wanasTree.generated_at, locale)}
                </small>
              )}
            </div>

            {wanasTreeError && (
              <div className={`${styles.feedback} ${styles.treeErrorNotice}`} role="alert">
                <span>
                  {translateDashboard(wanasTreeError.message)}
                  {wanasTreeError.diagnostic && (
                    <code className={styles.errorDiagnostic} dir="ltr">
                      {wanasTreeError.diagnostic}
                    </code>
                  )}
                </span>
                <button
                  className={styles.secondaryButton}
                  type="button"
                  onClick={() => void loadWanasTree()}
                >
                  <RefreshCw size={15} />
                  {translateDashboard("إعادة المحاولة")}
                </button>
              </div>
            )}

            {wanasTreeLoading && !wanasTree ? (
              <div className={styles.loadingCard} role="status">
                <LoaderCircle className={styles.spinner} size={18} />
                <span>{translateDashboard("جارٍ تحميل شجرة وَنَس…")}</span>
              </div>
            ) : wanasTree ? (
              <>
                <div className={`${styles.analyticsSummary} ${styles.treeSummary}`}>
                  <article>
                    <span>{translateDashboard("الباحثون الآن")}</span>
                    <strong>{wanasTree.summary.waiting_count.toLocaleString(locale)}</strong>
                  </article>
                  <article>
                    <span>{translateDashboard("المحادثات النشطة")}</span>
                    <strong>{wanasTree.summary.active_rooms.toLocaleString(locale)}</strong>
                  </article>
                  <article>
                    <span>{translateDashboard("نسبة التطابق التام (آخر 24 ساعة)")}</span>
                    <strong>
                      {wanasTree.summary.exact_match_percentage === null
                        ? "—"
                        : `${wanasTree.summary.exact_match_percentage.toLocaleString(
                            locale,
                            { maximumFractionDigits: 1 },
                          )}%`}
                    </strong>
                  </article>
                  <article>
                    <span>{translateDashboard("متوسط الانتظار بالثواني (آخر 24 ساعة)")}</span>
                    <strong>
                      {wanasTree.summary.average_wait_seconds === null
                        ? "—"
                        : Math.round(
                            wanasTree.summary.average_wait_seconds,
                          ).toLocaleString(locale)}
                    </strong>
                  </article>
                </div>

                <section className={styles.panel} aria-labelledby="wanas-tree-branches">
                  <div className={styles.panelHeader}>
                    <div>
                      <h3 id="wanas-tree-branches">{translateDashboard("فروع المطابقة")}</h3>
                      <p>
                        {translateDashboard("تُحدّث البيانات تلقائيًا كل 15 ثانية ومع تغيّر الطابور أو الغرف.")}</p>
                    </div>
                    <button
                      className={styles.quietButton}
                      type="button"
                      onClick={() => void loadWanasTree()}
                      aria-label={translateDashboard("تحديث شجرة وَنَس")}
                      title={translateDashboard("تحديث شجرة وَنَس")}
                    >
                      <RefreshCw size={17} />
                    </button>
                  </div>

                  {wanasTreeGroups.length === 0 ? (
                    <div className={styles.emptyState}>
                      {translateDashboard("لا توجد فروع انتظار أو محادثات نشطة حاليًا.")}</div>
                  ) : (
                    <div className={styles.treeGroups}>
                      {wanasTreeGroups.map(([languageCode, branches]) => (
                        <section className={styles.treeLanguageGroup} key={languageCode}>
                          <h4 dir="ltr">{languageCode}</h4>
                          <div className={styles.treeBranches}>
                            {branches.map((branch) => (
                              <article
                                className={styles.treeBranch}
                                key={`${branch.language_code}-${branch.country_code}`}
                              >
                                <div className={styles.treeBranchHeader}>
                                  <strong dir="ltr">{branch.country_code}</strong>
                                  <span
                                    className={`${styles.treeStatus} ${
                                      branch.status === "active"
                                        ? styles.treeStatusActive
                                        : branch.status === "both"
                                          ? styles.treeStatusBoth
                                          : styles.treeStatusWaiting
                                    }`}
                                  >
                                    {translateDashboard(
                                      branch.status === "both"
                                        ? "نشط وانتظار"
                                        : branch.status === "active"
                                          ? "نشط"
                                          : "انتظار",
                                    )}
                                  </span>
                                </div>
                                <dl className={styles.treeBranchMetrics}>
                                  <div>
                                    <dt>{translateDashboard("منتظرون")}</dt>
                                    <dd>{branch.waiting_count.toLocaleString(locale)}</dd>
                                  </div>
                                  <div>
                                    <dt>{translateDashboard("محادثات نشطة")}</dt>
                                    <dd>{branch.active_rooms.toLocaleString(locale)}</dd>
                                  </div>
                                </dl>
                              </article>
                            ))}
                          </div>
                        </section>
                      ))}
                    </div>
                  )}
                </section>
              </>
            ) : (
              null
            )}
          </section>
        )}

        {activeTab === "admins" && canManageAdmins && (
          <section aria-labelledby="admins-heading">
            <div className={styles.sectionIntro}>
              <h2 id="admins-heading">{translateDashboard("إدارة المشرفين")}</h2>
              <p>
                {translateDashboard("فعّل الحسابات وحدّث الصلاحيات. تُسجّل جميع التغييرات تلقائيًا في سجل النشاط.")}</p>
            </div>

            {adminsLoading ? (
              <div className={styles.loadingCard} role="status">
                <LoaderCircle className={styles.spinner} size={18} />
                <span>{translateDashboard("جارٍ تحميل المشرفين…")}</span>
              </div>
            ) : filteredAdmins.length === 0 ? (
              <div className={styles.emptyState}>{translateDashboard("لا يوجد مشرفون لعرضهم.")}</div>
            ) : (
              <div className={styles.adminList}>
                {filteredAdmins.map((entry) => {
                  const canEditEntry =
                    entry.user_id !== admin.user_id &&
                    (entry.role !== "super_admin" || admin.role === "super_admin");
                  const isEditing = editingAdminId === entry.user_id;
                  return (
                    <article className={styles.adminCard} key={entry.user_id}>
                      <div className={styles.adminCardHeader}>
                        <div className={styles.adminIdentity}>
                          <strong className={styles.adminEmail}>{entry.email}</strong>
                          <span className={styles.adminMeta}>
                            <span className={styles.roleBadge}>
                              {entry.role === "super_admin" ? translateDashboard("مشرف عام") : translateDashboard("مشرف")}
                            </span>
                            <span
                              className={`${styles.statusBadge} ${
                                entry.is_active ? styles.statusActive : styles.statusInactive
                              }`}
                            >
                              {entry.is_active ? translateDashboard("نشط") : translateDashboard("معطّل")}
                            </span>
                            <span>
                              {translateDashboard("أُضيف")}{" "}
                              {formatDate(entry.created_at, locale)}
                            </span>
                          </span>
                        </div>
                        {canEditEntry && (
                          <div className={styles.adminActions}>
                            <button
                              className={
                                entry.is_active ? styles.dangerButton : styles.secondaryButton
                              }
                              type="button"
                              disabled={savingAdminId === entry.user_id}
                              onClick={() => void toggleAdminActive(entry)}
                            >
                              {savingAdminId === entry.user_id ? (
                                <LoaderCircle className={styles.spinner} size={15} />
                              ) : entry.is_active ? (
                                <X size={15} />
                              ) : (
                                <Check size={15} />
                              )}
                              {entry.is_active ? translateDashboard("تعطيل الحساب") : translateDashboard("تفعيل الحساب")}
                            </button>
                            <button
                              className={styles.secondaryButton}
                              type="button"
                              onClick={() => {
                                setEditingAdminId(isEditing ? null : entry.user_id);
                                setPermissionDraft(
                                  isEditing ? null : getAdminPermissions(entry),
                                );
                              }}
                            >
                              <Shield size={15} />
                              {isEditing ? translateDashboard("إلغاء") : translateDashboard("الصلاحيات")}
                            </button>
                          </div>
                        )}
                      </div>

                      <div className={styles.permissionSummary} aria-label={translateDashboard("الصلاحيات الممنوحة")}>
                        {PERMISSIONS.filter(({ key }) => entry[key]).map(({ key, label }) => (
                          <span className={styles.permissionChip} key={key}>
                            <Check size={12} />
                            {translateDashboard(label)}
                          </span>
                        ))}
                        {entry.role === "super_admin" && (
                          <span className={styles.permissionChip}>
                            <ShieldCheck size={12} />
                            {translateDashboard("جميع الصلاحيات")}</span>
                        )}
                      </div>

                      {isEditing && permissionDraft && (
                        <div className={styles.permissionGrid}>
                          {PERMISSIONS.map(({ key, label }) => (
                            <label className={styles.permissionOption} key={key}>
                              <input
                                type="checkbox"
                                checked={permissionDraft[key]}
                                disabled={admin.role !== "super_admin" && !admin[key]}
                                onChange={(event) =>
                                  setPermissionDraft((current) =>
                                    current
                                      ? { ...current, [key]: event.target.checked }
                                      : current,
                                  )
                                }
                              />
                              <span>{translateDashboard(label)}</span>
                            </label>
                          ))}
                          <button
                            className={styles.primaryButton}
                            type="button"
                            disabled={savingAdminId === entry.user_id}
                            onClick={() => void saveAdminPermissions(entry.user_id)}
                          >
                            {savingAdminId === entry.user_id ? (
                              <LoaderCircle className={styles.spinner} size={16} />
                            ) : (
                              <Save size={16} />
                            )}
                            {translateDashboard("حفظ الصلاحيات")}</button>
                        </div>
                      )}
                    </article>
                  );
                })}
              </div>
            )}
          </section>
        )}

        {activeTab === "reports" && canViewReports && (
          <section aria-labelledby="reports-heading">
            <div className={styles.sectionIntro}>
              <h2 id="reports-heading">{translateDashboard("الشكاوى والإبلاغات")}</h2>
              <p>{translateDashboard("راجع تفاصيل البلاغات وسياقها المتاح، وحدّث حالة المعالجة.")}</p>
            </div>

            <div className={styles.listToolbar}>
              <label className={styles.field}>
                {translateDashboard("حالة البلاغ")}<select
                  value={reportFilter}
                  onChange={(event) => {
                    setReportsLoading(true);
                    setReportFilter(event.target.value as ReportFilter);
                  }}
                >
                  <option value="all">{translateDashboard("الكل")}</option>
                  <option value="pending">{translateDashboard("قيد المراجعة")}</option>
                  <option value="reviewed">{translateDashboard("تمت المراجعة")}</option>
                  <option value="dismissed">{translateDashboard("مرفوض")}</option>
                </select>
              </label>
              <span className={styles.resultCount}>
                {filteredReports.length.toLocaleString(locale)}{" "}
                {translateDashboard("من")} {reports.length.toLocaleString(locale)}{" "}
                {locale === "ar"
                  ? translateDashboard("بلاغ")
                  : translateDashboard("البلاغات")}
              </span>
              <button
                className={styles.secondaryButton}
                type="button"
                onClick={exportFilteredReports}
                disabled={filteredReports.length === 0}
              >
                <Download size={15} />
                {translateDashboard("تصدير CSV")}</button>
            </div>

            {reportsLoading ? (
              <div className={styles.loadingCard} role="status">
                <LoaderCircle className={styles.spinner} size={18} />
                <span>{translateDashboard("جارٍ تحميل البلاغات…")}</span>
              </div>
            ) : filteredReports.length === 0 ? (
              <div className={styles.emptyState}>{translateDashboard("لا توجد بلاغات بهذه الحالة.")}</div>
            ) : (
              <div className={styles.reportList}>
                {filteredReports.map((report) => (
                  <article className={styles.reportCard} key={report.id}>
                    <div className={styles.reportHeader}>
                      <div className={styles.reportStatusLine}>
                        <span
                          className={`${styles.statusBadge} ${
                            report.status === "pending"
                              ? styles.statusPending
                              : report.status === "reviewed"
                                ? styles.statusActive
                                : styles.statusInactive
                          }`}
                        >
                          {translateDashboard(
                            REPORT_STATUS_LABELS[report.status] ?? report.status,
                          )}
                        </span>
                        <time dateTime={report.created_at}>
                          {formatDate(report.created_at, locale)}
                        </time>
                      </div>
                      <span className={styles.reportId}>
                        {translateDashboard("بلاغ")}{" "}
                        <bdi dir="ltr">{shortId(report.id)}</bdi>
                      </span>
                    </div>

                    <p className={styles.reportReason}>{report.reason}</p>
                    {report.report_type === "video" && (
                      <p className={styles.reportReason}>
                        {translateDashboard("لا يتم حفظ تسجيل للفيديو؛ يظهر البلاغ وسببه للمراجعة فقط.")}
                      </p>
                    )}

                    <dl className={styles.reportDetails}>
                      <div>
                        <dt>{translateDashboard("نوع البلاغ")}</dt>
                        <dd>
                          {report.report_type === "video"
                            ? translateDashboard("فيديو")
                            : translateDashboard("دردشة")}
                        </dd>
                      </div>
                      <div>
                        <dt>{translateDashboard("الغرفة")}</dt>
                        <dd>
                          <bdi dir="ltr">
                            {report.room_id ?? report.video_room_id}
                          </bdi>
                        </dd>
                      </div>
                      <div>
                        <dt>{translateDashboard("المُبلَّغ عنه")}</dt>
                        <dd>
                          <bdi dir="ltr">{report.reported_user_id}</bdi>
                        </dd>
                      </div>
                      <div>
                        <dt>{translateDashboard("عنوان IP المسجّل")}</dt>
                        <dd>
                          {report.reported_ip_address ? (
                            <bdi dir="ltr">{report.reported_ip_address}</bdi>
                          ) : (
                            translateDashboard("غير متوفر")
                          )}
                        </dd>
                      </div>
                      <div>
                        <dt>{translateDashboard("حالة الغرفة")}</dt>
                        <dd>{report.room_active ? translateDashboard("نشطة") : translateDashboard("منتهية")}</dd>
                      </div>
                    </dl>

                    <div className={styles.actionRow}>
                      {report.report_type === "chat" && (
                        <button
                          className={styles.secondaryButton}
                          type="button"
                          onClick={() => void reviewConversation(report)}
                        >
                          <MessageSquareText size={16} />
                          {translateDashboard("مراجعة المحادثة")}
                        </button>
                      )}
                      <button
                        className={styles.secondaryButton}
                        type="button"
                        disabled={
                          report.status === "reviewed" ||
                          reportStatusSavingId === report.id
                        }
                        onClick={() => void setReportStatus(report, "reviewed")}
                      >
                        {reportStatusSavingId === report.id ? (
                          <LoaderCircle className={styles.spinner} size={15} />
                        ) : (
                          <Check size={15} />
                        )}
                        {translateDashboard("تمت المراجعة")}</button>
                      <button
                        className={styles.secondaryButton}
                        type="button"
                        onClick={() => {
                          setWarningReport(report);
                          setWarningText(null);
                        }}
                      >
                        <TriangleAlert size={15} />
                        {translateDashboard("تحذير المستخدم")}</button>
                      {canViewChats &&
                        report.report_type === "chat" &&
                        report.room_active && (
                        <button
                          className={styles.dangerButton}
                          type="button"
                          disabled={endingRoom}
                          onClick={() => void endReportedRoom(report)}
                        >
                          {endingRoom ? (
                            <LoaderCircle className={styles.spinner} size={15} />
                          ) : (
                            <X size={15} />
                          )}
                          {translateDashboard("إنهاء الغرفة")}</button>
                      )}
                      <button
                        className={styles.dangerButton}
                        type="button"
                        disabled={
                          report.status === "dismissed" ||
                          reportStatusSavingId === report.id
                        }
                        onClick={() => void setReportStatus(report, "dismissed")}
                      >
                        <X size={15} />
                        {translateDashboard("إغلاق / تجاهل")}</button>
                      {canBanIps && (
                        <button
                          className={styles.dangerButton}
                          type="button"
                          disabled={
                            !report.reported_ip_address ||
                            (!report.room_id && !report.video_room_id)
                          }
                          title={
                            report.reported_ip_address
                              ? translateDashboard("حظر عنوان IP المسجّل للمستخدم")
                              : translateDashboard("لا يوجد عنوان IP مسجّل لهذا المستخدم")
                          }
                          onClick={() => {
                            if (!report.reported_ip_address) return;
                            openBanDialog({
                              ipAddress: report.reported_ip_address,
                              userId: report.reported_user_id,
                              roomId: report.room_id,
                              reportId: report.id,
                              description: `${translateDashboard("المُبلَّغ عنه في البلاغ")} ${shortId(report.id)}`,
                            });
                          }}
                        >
                          <Ban size={15} />
                          {translateDashboard("حظر IP")}</button>
                      )}
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {activeTab === "chats" && canViewChats && (
          <section aria-labelledby="chats-heading">
            <div className={styles.sectionIntro}>
              <h2 id="chats-heading">{translateDashboard("قراءة المحادثات")}</h2>
              <p>
                {translateDashboard("تُسجّل مشاهدة قائمة الغرف وفتح سجل الرسائل في سجل نشاط المشرفين.")}</p>
            </div>

            <form
              className={styles.roomSearchForm}
              onSubmit={(event) => {
                event.preventDefault();
                setChatRoomsLoading(true);
                setRoomSearchApplied(roomSearchDraft);
              }}
            >
              <label className={`${styles.field} ${styles.roomSearchField}`}>
                {translateDashboard("البحث بمعرّف الغرفة")}<input
                  className={styles.ltrInput}
                  dir="ltr"
                  value={roomSearchDraft}
                  onChange={(event) => setRoomSearchDraft(event.target.value)}
                  placeholder="UUID"
                />
              </label>
              <label className={styles.field}>
                {translateDashboard("الحالة")}<select
                  value={chatStatusFilter}
                  onChange={(event) => {
                    setChatRoomsLoading(true);
                    setChatStatusFilter(event.target.value as ChatFilter);
                  }}
                >
                  <option value="all">{translateDashboard("كل الغرف")}</option>
                  <option value="active">{translateDashboard("نشطة")}</option>
                  <option value="ended">{translateDashboard("منتهية")}</option>
                </select>
              </label>
              <button
                className={styles.primaryButton}
                type="submit"
                disabled={chatRoomsLoading}
              >
                {chatRoomsLoading ? (
                  <LoaderCircle className={styles.spinner} size={16} />
                ) : (
                  <Search size={16} />
                )}
                {translateDashboard("بحث")}</button>
            </form>

            {chatRoomsLoading ? (
              <div className={styles.loadingCard} role="status">
                <LoaderCircle className={styles.spinner} size={18} />
                <span>{translateDashboard("جارٍ تحميل الغرف…")}</span>
              </div>
            ) : (
              <div className={styles.chatLayout}>
                <div className={styles.roomList}>
                  {filteredRooms.length === 0 ? (
                    <div className={styles.emptyState}>{translateDashboard("لا توجد غرف مطابقة.")}</div>
                  ) : (
                    filteredRooms.map((room) => (
                      <button
                        className={`${styles.roomCard} ${
                          selectedRoom?.room_id === room.room_id
                            ? styles.roomCardSelected
                            : ""
                        }`}
                        key={room.room_id}
                        type="button"
                        onClick={() => void openChatRoom(room)}
                      >
                        <span className={styles.roomCardTop}>
                          <span
                            className={`${styles.statusBadge} ${
                              room.status === "active"
                                ? styles.statusActive
                                : styles.statusInactive
                            }`}
                          >
                            {room.status === "active" ? translateDashboard("نشطة") : translateDashboard("منتهية")}
                          </span>
                          <time dateTime={room.created_at}>
                            {formatDate(room.created_at, locale)}
                          </time>
                        </span>
                        <bdi className={styles.roomCardId} dir="ltr">
                          {room.room_id}
                        </bdi>
                        <span className={styles.roomFlags}>
                          {room.has_reports && (
                            <span className={styles.reportFlag}>
                              <Flag size={13} />
                              {translateDashboard("عليها بلاغ")}</span>
                          )}
                          {room.has_flagged_words && (
                            <span className={styles.wordFlag}>
                              <CircleAlert size={13} />
                              {translateDashboard("عبارة للمراجعة")}</span>
                          )}
                        </span>
                      </button>
                    ))
                  )}
                  {chatRooms.length === 500 && (
                    <p className={styles.limitNotice}>{translateDashboard("تُعرض أحدث 500 غرفة؛ استخدم البحث للتضييق.")}</p>
                  )}
                </div>

                <section className={styles.roomViewer} aria-label={translateDashboard("تفاصيل الغرفة")}>
                  {!selectedRoom ? (
                    <div className={styles.emptyState}>
                      {translateDashboard("اختر غرفة لعرض الرسائل وإجراءات الإشراف.")}</div>
                  ) : (
                    <>
                      <div className={styles.roomViewerHeader}>
                        <div>
                          <span
                            className={`${styles.statusBadge} ${
                              selectedRoom.status === "active"
                                ? styles.statusActive
                                : styles.statusInactive
                            }`}
                          >
                            {selectedRoom.status === "active" ? translateDashboard("نشطة") : translateDashboard("منتهية")}
                          </span>
                          <h3>
                            <bdi dir="ltr">{selectedRoom.room_id}</bdi>
                          </h3>
                          <p>
                            {translateDashboard("أُنشئت")}{" "}
                            {formatDate(selectedRoom.created_at, locale)}
                          </p>
                        </div>
                        {selectedRoom.status === "active" && (
                          <button
                            className={styles.dangerButton}
                            type="button"
                            onClick={() => void endSelectedRoom()}
                            disabled={endingRoom}
                          >
                            {endingRoom ? (
                              <LoaderCircle className={styles.spinner} size={15} />
                            ) : (
                              <X size={15} />
                            )}
                            {translateDashboard("إنهاء الغرفة إجباريًا")}</button>
                        )}
                      </div>

                      <div className={styles.participantList}>
                        {[
                          {
                            userId: selectedRoom.user_one_id,
                            label: translateDashboard("الطرف الأول"),
                          },
                          {
                            userId: selectedRoom.user_two_id,
                            label: translateDashboard("الطرف الثاني"),
                          },
                        ].map((participant) => {
                          const ip = selectedRoomIps.find(
                            (entry) => entry.user_id === participant.userId,
                          )?.ip_address;
                          return (
                            <div
                              className={styles.participantCard}
                              key={participant.userId}
                            >
                              <span>{participant.label}</span>
                              <bdi dir="ltr">{shortId(participant.userId)}</bdi>
                              {canBanIps && (
                                <>
                                  <bdi className={styles.participantIp} dir="ltr">
                                    {ip ?? translateDashboard("IP غير مسجّل")}
                                  </bdi>
                                  <button
                                    className={styles.dangerButton}
                                    type="button"
                                    disabled={!ip}
                                    onClick={() => {
                                      if (!ip) return;
                                      openBanDialog({
                                        ipAddress: ip,
                                        userId: participant.userId,
                                        roomId: selectedRoom.room_id,
                                        reportId: null,
                                        description: `${translateDashboard("عنوان IP لـ")} ${participant.label}`,
                                      });
                                    }}
                                  >
                                    <Ban size={14} />
                                    {translateDashboard("حظر IP")}</button>
                                </>
                              )}
                            </div>
                          );
                        })}
                      </div>

                      <div className={styles.roomMessages}>
                        <div className={styles.messagesHeading}>
                          <h4>{translateDashboard("سجل الرسائل الكامل")}</h4>
                          <span>
                            {selectedRoomMessages.length.toLocaleString(locale)}{" "}
                            {translateDashboard("رسالة")}
                          </span>
                        </div>
                        {selectedRoomLoading ? (
                          <div className={styles.loadingCard} role="status">
                            <LoaderCircle className={styles.spinner} size={18} />
                            <span>{translateDashboard("جارٍ تحميل سجل الرسائل…")}</span>
                          </div>
                        ) : (
                          <MessageTimeline
                            messages={selectedRoomMessages}
                            firstUserId={selectedRoom.user_one_id}
                            secondUserId={selectedRoom.user_two_id}
                            firstLabel={translateDashboard("الطرف الأول")}
                            secondLabel={translateDashboard("الطرف الثاني")}
                          />
                        )}
                      </div>
                    </>
                  )}
                </section>
              </div>
            )}
          </section>
        )}

        {activeTab === "bans" && canBanIps && (
          <section aria-labelledby="bans-heading">
            <div className={styles.sectionIntro}>
              <h2 id="bans-heading">{translateDashboard("إدارة حظر عناوين IP")}</h2>
              <p>{translateDashboard("تُنهى الغرفة النشطة تلقائيًا عند حظر عنوان IP من بلاغ أو محادثة.")}</p>
            </div>

            <section className={styles.panel} aria-labelledby="manual-ban-heading">
              <div className={styles.panelHeader}>
                <div>
                  <h3 id="manual-ban-heading">{translateDashboard("إضافة حظر يدوي")}</h3>
                  <p>{translateDashboard("أدخل عنوان IPv4 أو IPv6 وسببًا واضحًا للحظر.")}</p>
                </div>
                <Ban size={19} color="#a9874e" aria-hidden="true" />
              </div>

              <form className={styles.manualBanForm} onSubmit={submitManualBan}>
                <label className={styles.field}>
                  {translateDashboard("عنوان IP")}<input
                    className={styles.ltrInput}
                    dir="ltr"
                    inputMode="text"
                    value={manualIp}
                    onChange={(event) => setManualIp(event.target.value)}
                    placeholder="192.0.2.1"
                    required
                  />
                </label>
                <label className={styles.field}>
                  {translateDashboard("مدة الحظر")}<select
                    value={manualDuration}
                    onChange={(event) =>
                      setManualDuration(event.target.value as BanDuration)
                    }
                  >
                    {Object.entries(BAN_DURATION_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {translateDashboard(label)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={styles.field}>
                  {translateDashboard("سبب الحظر")}<textarea
                    value={manualReason}
                    maxLength={2000}
                    onChange={(event) => setManualReason(event.target.value)}
                    required
                  />
                </label>
                <button
                  className={styles.dangerButton}
                  type="submit"
                  disabled={banSaving || !manualIp.trim() || !manualReason.trim()}
                >
                  {banSaving ? (
                    <LoaderCircle className={styles.spinner} size={16} />
                  ) : (
                    <Ban size={16} />
                  )}
                  {translateDashboard("حظر عنوان IP")}</button>
              </form>
            </section>

            <div className={styles.panel}>
              <div className={styles.panelHeader}>
                <div>
                  <h3>{translateDashboard("العناوين المحظورة حاليًا")}</h3>
                  <p>
                    {filteredBannedIps.length.toLocaleString(locale)}{" "}
                    {translateDashboard("من")} {bannedIps.length.toLocaleString(locale)}{" "}
                    {translateDashboard("حظر نشط")}
                  </p>
                </div>
              </div>

              {bannedIpsLoading ? (
                <div className={styles.loadingCard} role="status">
                  <LoaderCircle className={styles.spinner} size={18} />
                  <span>{translateDashboard("جارٍ تحميل عناوين IP…")}</span>
                </div>
              ) : filteredBannedIps.length === 0 ? (
                <div className={styles.emptyState}>{translateDashboard("لا توجد عناوين IP محظورة حاليًا.")}</div>
              ) : (
                <div className={styles.banList}>
                  {filteredBannedIps.map((entry) => (
                    <article className={styles.banCard} key={entry.ip_address}>
                      <div className={styles.banCardHeader}>
                        <bdi className={styles.banIp} dir="ltr">
                          {entry.ip_address}
                        </bdi>
                        <button
                          className={styles.secondaryButton}
                          type="button"
                          disabled={unbanningIp === entry.ip_address}
                          onClick={() => void unbanIp(entry.ip_address)}
                        >
                          {unbanningIp === entry.ip_address ? (
                            <LoaderCircle className={styles.spinner} size={15} />
                          ) : (
                            <X size={15} />
                          )}
                          {translateDashboard("فك الحظر")}</button>
                      </div>
                      <p className={styles.banReason}>{entry.reason}</p>
                      <dl className={styles.banMeta}>
                        <div>
                          <dt>{translateDashboard("نفّذ الحظر")}</dt>
                          <dd>{entry.banned_by_email ?? shortId(entry.banned_by)}</dd>
                        </div>
                        <div>
                          <dt>{translateDashboard("تاريخ الإنشاء")}</dt>
                          <dd>{formatDate(entry.created_at, locale)}</dd>
                        </div>
                        <div>
                          <dt>{translateDashboard("الانتهاء")}</dt>
                          <dd>
                            {entry.expires_at
                              ? formatDate(entry.expires_at, locale)
                              : translateDashboard("حظر دائم")}
                          </dd>
                        </div>
                      </dl>
                    </article>
                  ))}
                </div>
              )}
            </div>
          </section>
        )}

        {activeTab === "activity" && canSeeAudit && (
          <section aria-labelledby="activity-heading">
            <div className={styles.sectionIntro}>
              <h2 id="activity-heading">{translateDashboard("سجل نشاط المشرفين")}</h2>
              <p>{translateDashboard("أحدث 100 إجراء إداري مسجّل في النظام.")}</p>
            </div>

            <div className={styles.listToolbar}>
              <label className={styles.field}>
                {translateDashboard("نوع الإجراء")}<select
                  value={auditActionFilter}
                  onChange={(event) => setAuditActionFilter(event.target.value)}
                >
                  <option value="all">{translateDashboard("كل الإجراءات")}</option>
                  {[...new Set(auditEntries.map((entry) => entry.action))]
                    .sort()
                    .map((action) => (
                      <option key={action} value={action}>
                        {translateDashboard(ACTION_LABELS[action] ?? action)}
                      </option>
                    ))}
                </select>
              </label>
              <span className={styles.resultCount}>
                {filteredAuditEntries.length.toLocaleString(locale)}{" "}
                {translateDashboard("إجراء")}
              </span>
              <button
                className={styles.secondaryButton}
                type="button"
                onClick={exportFilteredAudit}
                disabled={filteredAuditEntries.length === 0}
              >
                <Download size={15} />
                {translateDashboard("تصدير CSV")}</button>
            </div>

            {auditLoading ? (
              <div className={styles.loadingCard} role="status">
                <LoaderCircle className={styles.spinner} size={18} />
                <span>{translateDashboard("جارٍ تحميل سجل النشاط…")}</span>
              </div>
            ) : filteredAuditEntries.length === 0 ? (
              <div className={styles.emptyState}>{translateDashboard("لا توجد إجراءات مسجّلة بعد.")}</div>
            ) : (
              <div className={styles.auditList}>
                {filteredAuditEntries.map((entry) => (
                  <article className={styles.auditCard} key={entry.id}>
                    <div className={styles.auditHeader}>
                      <strong className={styles.auditTitle}>
                        {translateDashboard(
                          ACTION_LABELS[entry.action] ?? entry.action,
                        )}{" "}
                        {translateDashboard(
                          TARGET_LABELS[entry.target_type] ?? entry.target_type,
                        )}
                      </strong>
                      <span className={styles.auditMeta}>
                        <span>{auditEmails[entry.admin_id] ?? shortId(entry.admin_id)}</span>
                        <time dateTime={entry.created_at}>
                          {formatDate(entry.created_at, locale)}
                        </time>
                      </span>
                    </div>
                    <div className={styles.auditMeta}>
                      {translateDashboard("العنصر:")}{" "}
                      <bdi dir="ltr">{entry.target_id}</bdi>
                    </div>
                    <details className={styles.auditDetails}>
                      <summary>{translateDashboard("تفاصيل التغيير")}</summary>
                      <pre>{JSON.stringify(entry.details, null, 2)}</pre>
                    </details>
                  </article>
                ))}
              </div>
            )}
          </section>
        )}

        {visitorUsernameClearTarget && (
          <div
            className={styles.dialogBackdrop}
            onMouseDown={(event) => {
              if (
                event.target === event.currentTarget &&
                clearingVisitorUsernameId === null
              ) {
                setVisitorUsernameClearTarget(null);
              }
            }}
          >
            <section
              className={styles.banDialog}
              role="dialog"
              aria-modal="true"
              aria-labelledby="visitor-username-clear-title"
              aria-describedby="visitor-username-clear-description"
            >
              <header className={styles.dialogHeader}>
                <div>
                  <h2 id="visitor-username-clear-title">
                    {translateDashboard("مسح اسم المستخدم؟")}
                  </h2>
                  <bdi dir="ltr">
                    @{visitorUsernameClearTarget.username}
                  </bdi>
                </div>
              </header>
              <p
                id="visitor-username-clear-description"
                className={styles.banTargetDescription}
              >
                {translateDashboard(
                  "سيصبح اسم المستخدم متاحًا فورًا للآخرين. لن يُحظر الحساب أو تُنهى محادثته، وسيُطلب من المستخدم تعيين يوزر جديد.",
                )}
              </p>
              {visitorUsernameClearError && (
                <p className={styles.visitorUsernameClearError} role="alert">
                  {translateDashboard(visitorUsernameClearError)}
                </p>
              )}
              <div className={styles.dialogActions}>
                <button
                  className={styles.secondaryButton}
                  type="button"
                  autoFocus
                  disabled={clearingVisitorUsernameId !== null}
                  onClick={() => setVisitorUsernameClearTarget(null)}
                >
                  {translateDashboard("إلغاء")}
                </button>
                <button
                  className={styles.dangerButton}
                  type="button"
                  disabled={clearingVisitorUsernameId !== null}
                  onClick={() => void clearVisitorUsername()}
                >
                  {clearingVisitorUsernameId ===
                  visitorUsernameClearTarget.visitor_id ? (
                    <LoaderCircle
                      className={styles.spinner}
                      size={15}
                      aria-hidden="true"
                    />
                  ) : (
                    <UserRound size={15} aria-hidden="true" />
                  )}
                  {translateDashboard("مسح اليوزر")}
                </button>
              </div>
            </section>
          </div>
        )}

        {reviewRoom && (
          <div className={styles.dialogBackdrop}>
            <section
              className={styles.conversationDialog}
              role="dialog"
              aria-modal="true"
              aria-labelledby="report-chat-title"
            >
              <header className={styles.dialogHeader}>
                <div>
                  <span className={styles.eyebrow}>{translateDashboard("مراجعة مرتبطة ببلاغ")}</span>
                  <h2 id="report-chat-title">{translateDashboard("محادثة الغرفة")}</h2>
                  <bdi dir="ltr">{reviewRoom.room_id}</bdi>
                </div>
                <button
                  className={styles.quietButton}
                  type="button"
                  aria-label={translateDashboard("إغلاق المحادثة")}
                  onClick={closeReviewConversation}
                >
                  <X size={19} />
                </button>
              </header>
              <div className={styles.reportDialogContext}>
                <strong>{translateDashboard("سبب البلاغ")}</strong>
                <p>{reviewRoom.reason}</p>
                <span>
                  {translateDashboard("المُبلِّغ:")}{" "}
                  <bdi dir="ltr">{shortId(reviewRoom.reporter_id)}</bdi>
                </span>
                <span>
                  {translateDashboard("المُبلَّغ عنه:")}{" "}
                  <bdi dir="ltr">{shortId(reviewRoom.reported_user_id)}</bdi>
                </span>
              </div>
              <div className={styles.dialogMessages}>
                {reviewLoading ? (
                  <div className={styles.loadingCard} role="status">
                    <LoaderCircle className={styles.spinner} size={18} />
                    <span>{translateDashboard("جارٍ تحميل المحادثة…")}</span>
                  </div>
                ) : (
                  <MessageTimeline
                    messages={reviewMessages}
                    firstUserId={reviewRoom.reporter_id}
                    secondUserId={reviewRoom.reported_user_id}
                    firstLabel={translateDashboard("المُبلِّغ")}
                    secondLabel={translateDashboard("المُبلَّغ عنه")}
                  />
                )}
              </div>
            </section>
          </div>
        )}

        {warningReport && (
          <div className={styles.dialogBackdrop}>
            <section
              className={styles.banDialog}
              role="dialog"
              aria-modal="true"
              aria-labelledby="warning-dialog-title"
            >
              <header className={styles.dialogHeader}>
                <div>
                  <span className={styles.eyebrow}>{translateDashboard("إجراء يصل مباشرة للمستخدم")}</span>
                  <h2 id="warning-dialog-title">{translateDashboard("إرسال تحذير")}</h2>
                </div>
                <button
                  className={styles.quietButton}
                  type="button"
                  aria-label={translateDashboard("إغلاق نافذة التحذير")}
                  disabled={warningSaving}
                  onClick={() => setWarningReport(null)}
                >
                  <X size={19} />
                </button>
              </header>
              <p className={styles.banTargetDescription}>
                {translateDashboard("سيظهر هذا التنبيه للمستخدم المرتبط بالبلاغ")}{" "}
                <bdi dir="ltr">{shortId(warningReport.id)}</bdi>.
              </p>
              <form
                className={styles.form}
                onSubmit={(event) => {
                  event.preventDefault();
                  void sendReportWarning();
                }}
              >
                <label className={styles.field}>
                  {translateDashboard("نص التحذير")}<textarea
                    value={warningText}
                    maxLength={1000}
                    onChange={(event) => setWarningText(event.target.value)}
                    required
                  />
                </label>
                <div className={styles.dialogActions}>
                  <button
                    className={styles.primaryButton}
                    type="submit"
                    disabled={warningSaving || !warningText.trim()}
                  >
                    {warningSaving ? (
                      <LoaderCircle className={styles.spinner} size={16} />
                    ) : (
                      <TriangleAlert size={16} />
                    )}
                    {translateDashboard("إرسال التحذير")}</button>
                  <button
                    className={styles.secondaryButton}
                    type="button"
                    disabled={warningSaving}
                    onClick={() => setWarningReport(null)}
                  >
                    {translateDashboard("إلغاء")}</button>
                </div>
              </form>
            </section>
          </div>
        )}

        {banTarget && (
          <div className={styles.dialogBackdrop}>
            <section
              className={styles.banDialog}
              role="dialog"
              aria-modal="true"
              aria-labelledby="ban-dialog-title"
            >
              <header className={styles.dialogHeader}>
                <div>
                  <span className={styles.eyebrow}>{translateDashboard("إجراء إشرافي مسجّل")}</span>
                  <h2 id="ban-dialog-title">{translateDashboard("حظر عنوان IP")}</h2>
                </div>
                <button
                  className={styles.quietButton}
                  type="button"
                  aria-label={translateDashboard("إلغاء الحظر")}
                  disabled={banSaving}
                  onClick={() => setBanTarget(null)}
                >
                  <X size={19} />
                </button>
              </header>
              <p className={styles.banTargetDescription}>{banTarget.description}</p>
              <bdi className={styles.banIp} dir="ltr">
                {banTarget.ipAddress}
              </bdi>
              <form
                className={styles.form}
                onSubmit={(event) => {
                  event.preventDefault();
                  void submitIpBan(banTarget, banReason, banDuration);
                }}
              >
                <label className={styles.field}>
                  {translateDashboard("مدة الحظر")}<select
                    value={banDuration}
                    onChange={(event) =>
                      setBanDuration(event.target.value as BanDuration)
                    }
                  >
                    {Object.entries(BAN_DURATION_LABELS).map(([value, label]) => (
                      <option key={value} value={value}>
                        {translateDashboard(label)}
                      </option>
                    ))}
                  </select>
                </label>
                <label className={styles.field}>
                  {translateDashboard("سبب الحظر")}<textarea
                    value={banReason}
                    maxLength={2000}
                    onChange={(event) => setBanReason(event.target.value)}
                    required
                  />
                </label>
                {banTarget.roomId && (
                  <p className={styles.banRoomNotice}>
                    {translateDashboard("إذا كانت الغرفة نشطة، ستنتهي تلقائيًا عند تنفيذ الحظر.")}</p>
                )}
                <div className={styles.dialogActions}>
                  <button
                    className={styles.dangerButton}
                    type="submit"
                    disabled={banSaving || !banReason.trim()}
                  >
                    {banSaving ? (
                      <LoaderCircle className={styles.spinner} size={16} />
                    ) : (
                      <Ban size={16} />
                    )}
                    {translateDashboard("تأكيد الحظر")}</button>
                  <button
                    className={styles.secondaryButton}
                    type="button"
                    disabled={banSaving}
                    onClick={() => setBanTarget(null)}
                  >
                    {translateDashboard("إلغاء")}</button>
                </div>
              </form>
            </section>
          </div>
        )}

        <nav className={styles.mobileNav} aria-label={translateDashboard("أقسام لوحة الإدارة")}>
          {navItems.map(({ id, label, icon: Icon }) => (
            <button
              className={`${styles.mobileNavButton} ${
                activeTab === id ? styles.mobileNavButtonActive : ""
              }`}
              key={id}
              type="button"
              aria-current={activeTab === id ? "page" : undefined}
              onClick={() => selectTab(id)}
            >
              <Icon size={17} />
              <span>{label}</span>
            </button>
          ))}
        </nav>
      </section>
    </main>
  );
}
