export type PassportConversation = {
  roomId: string;
  firstMessageAt: string;
};

export type PassportData = {
  version: 1;
  conversations: PassportConversation[];
  activityDays: string[];
};

export const EMPTY_PASSPORT_DATA: PassportData = {
  version: 1,
  conversations: [],
  activityDays: [],
};

export const PASSPORT_STORAGE_KEY = "wanas.passport.v1";

type UnknownRecord = Record<string, unknown>;

function isRecord(value: unknown): value is UnknownRecord {
  return typeof value === "object" && value !== null;
}

function localDayKey(date: Date): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, "0");
  const day = String(date.getDate()).padStart(2, "0");
  return `${year}-${month}-${day}`;
}

function isValidDayKey(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) {
    return false;
  }

  const date = new Date(`${value}T00:00:00`);
  return !Number.isNaN(date.getTime()) && localDayKey(date) === value;
}

export function parsePassportData(raw: string | null): PassportData {
  if (raw === null) return EMPTY_PASSPORT_DATA;

  let parsed: unknown;
  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error("بيانات الجواز المحلية ليست بصيغة JSON صالحة.");
  }

  if (
    !isRecord(parsed) ||
    parsed.version !== 1 ||
    !Array.isArray(parsed.conversations) ||
    !Array.isArray(parsed.activityDays)
  ) {
    throw new Error("صيغة بيانات جواز وَنَس المحلية غير معروفة.");
  }

  const conversations: PassportConversation[] = [];
  for (const item of parsed.conversations) {
    if (
      !isRecord(item) ||
      typeof item.roomId !== "string" ||
      item.roomId.length === 0 ||
      typeof item.firstMessageAt !== "string" ||
      Number.isNaN(Date.parse(item.firstMessageAt))
    ) {
      throw new Error("تحتوي بيانات الأختام المحلية على سجل غير صالح.");
    }

    conversations.push({
      roomId: item.roomId,
      firstMessageAt: item.firstMessageAt,
    });
  }

  const activityDays: string[] = [];
  for (const day of parsed.activityDays) {
    if (!isValidDayKey(day)) {
      throw new Error("تحتوي بيانات النشاط المحلية على تاريخ غير صالح.");
    }
    activityDays.push(day);
  }

  return {
    version: 1,
    conversations: [
      ...new Map(conversations.map((item) => [item.roomId, item])).values(),
    ].sort((first, second) =>
      first.firstMessageAt.localeCompare(second.firstMessageAt),
    ),
    activityDays: [...new Set(activityDays)].sort(),
  };
}

export function recordPassportActivity(
  current: PassportData,
  roomId: string,
  createdAt: string,
): PassportData {
  if (!roomId.trim()) return current;

  const messageDate = new Date(createdAt);
  if (Number.isNaN(messageDate.getTime())) return current;

  const hasConversation = current.conversations.some(
    (conversation) => conversation.roomId === roomId,
  );
  const dayKey = localDayKey(messageDate);
  const hasActivityDay = current.activityDays.includes(dayKey);

  if (hasConversation && hasActivityDay) return current;

  const conversations = hasConversation
    ? current.conversations
    : [
        ...current.conversations,
        { roomId, firstMessageAt: messageDate.toISOString() },
      ].sort((first, second) =>
        first.firstMessageAt.localeCompare(second.firstMessageAt),
      );

  const activityDays = hasActivityDay
    ? current.activityDays
    : [...current.activityDays, dayKey].sort();

  return { version: 1, conversations, activityDays };
}

export function getCurrentActivityStreak(
  activityDays: string[],
  referenceDate = new Date(),
): number {
  const recordedDays = new Set(activityDays);
  const day = new Date(
    referenceDate.getFullYear(),
    referenceDate.getMonth(),
    referenceDate.getDate(),
  );

  if (!recordedDays.has(localDayKey(day))) {
    day.setDate(day.getDate() - 1);
  }
  if (!recordedDays.has(localDayKey(day))) return 0;

  let streak = 0;
  while (recordedDays.has(localDayKey(day))) {
    streak += 1;
    day.setDate(day.getDate() - 1);
  }

  return streak;
}
