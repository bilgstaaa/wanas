export const ONBOARDING_STORAGE_KEY = "wanas.onboarding.v1";
export const ONBOARDING_DRAFT_STORAGE_KEY = "wanas.onboarding-draft.v1";
export const VISITOR_ID_STORAGE_KEY = "wanas.visitor-id.v1";
export const VISITOR_ID_COOKIE = "wanas-visitor-id";
export const ONBOARDING_COOKIE = "wanas-onboarding-complete";
export const ONBOARDING_MINIMUM_AGE = 16;
export const LEGACY_ONBOARDING_MAXIMUM_AGE = 120;
export const ONBOARDING_USERNAME_PATTERN =
  /^(?=.{3,20}$)(?=.*[a-z])[a-z0-9]+(?:_{1,2}[a-z0-9]+)*$/;
const LEGACY_ONBOARDING_USERNAME_PATTERN = /^[a-zA-Z0-9_]{3,24}$/;
const RESERVED_ONBOARDING_USERNAMES = new Set([
  "admin",
  "wanas",
  "support",
  "mod",
  "moderator",
  "official",
  "system",
]);
const OBVIOUS_USERNAME_PATTERNS = [
  /(.)\1{4,}/,
  /(?:01234|12345|23456|34567|45678|56789|67890|98765|87654|76543|65432|54321|43210)/,
  /(?:abcde|bcdef|cdefg|defgh|efghi|fghij|ghijk|hijkl|ijklm|jklmn|klmno|lmnop|mnopq|nopqr|opqrs|pqrst|qrstu|rstuv|stuvw|tuvwx|uvwxy|vwxyz|zyxwv|yxwvu|xwvut|wvuts|vutsr|utsrq|tsrqp|srqpo|rqpon|qponm|ponml|onmlk|nmlkj|mlkji|lkjih|kjihg|jihgf|ihgfe|hgfed|gfedc|fedcb|edcba|qwerty|asdfgh|zxcvbn|poiuyt|lkjhgf|mnbvcx)/,
];

export type OnboardingUsernameError =
  | "استخدم حروفًا إنجليزية صغيرة وأرقامًا وشرطة سفلية فقط."
  | "يجب أن يتكوّن اسم المستخدم من 3 إلى 20 حرفًا."
  | "يجب أن يحتوي اسم المستخدم على حرف إنجليزي واحد على الأقل."
  | "لا يمكن أن يبدأ أو ينتهي اسم المستخدم بشرطة سفلية، ولا يسمح بثلاث شرطات متتالية."
  | "لا تكرر الحرف أو الرقم نفسه خمس مرات متتالية."
  | "تجنب الأنماط المتسلسلة أو العشوائية الواضحة في اسم المستخدم."
  | "هذا الاسم محجوز. اختر اسمًا آخر."
  | "استخدم حروفًا أو أرقامًا بين الشرطات السفلية.";

export function getOnboardingUsernameError(
  username: string,
): OnboardingUsernameError | null {
  if (!/^[a-z0-9_]*$/.test(username)) {
    return "استخدم حروفًا إنجليزية صغيرة وأرقامًا وشرطة سفلية فقط.";
  }
  if (username.length < 3 || username.length > 20) {
    return "يجب أن يتكوّن اسم المستخدم من 3 إلى 20 حرفًا.";
  }
  if (!/[a-z]/.test(username)) {
    return "يجب أن يحتوي اسم المستخدم على حرف إنجليزي واحد على الأقل.";
  }
  if (username.startsWith("_") || username.endsWith("_") || username.includes("___")) {
    return "لا يمكن أن يبدأ أو ينتهي اسم المستخدم بشرطة سفلية، ولا يسمح بثلاث شرطات متتالية.";
  }
  if (RESERVED_ONBOARDING_USERNAMES.has(username)) {
    return "هذا الاسم محجوز. اختر اسمًا آخر.";
  }
  if (OBVIOUS_USERNAME_PATTERNS.some((pattern) => pattern.test(username))) {
    return OBVIOUS_USERNAME_PATTERNS[0].test(username)
      ? "لا تكرر الحرف أو الرقم نفسه خمس مرات متتالية."
      : "تجنب الأنماط المتسلسلة أو العشوائية الواضحة في اسم المستخدم.";
  }
  if (!ONBOARDING_USERNAME_PATTERN.test(username)) {
    return "استخدم حروفًا أو أرقامًا بين الشرطات السفلية.";
  }
  return null;
}

export function getOnboardingUsernameSuggestions(username: string): string[] {
  const candidates = new Set<string>();
  const addCandidate = (candidate: string) => {
    if (
      candidate !== username &&
      getOnboardingUsernameError(candidate) === null
    ) {
      candidates.add(candidate);
    }
  };
  const appendSuffix = (suffix: string) => {
    const prefix = username
      .slice(0, 20 - suffix.length)
      .replace(/_+$/, "");
    addCandidate(`${prefix}${suffix}`);
  };

  for (let number = 1; number <= 9; number += 1) {
    appendSuffix(`_${number}`);
  }
  appendSuffix("_26");
  appendSuffix("_chat");
  appendSuffix("_wanas");
  if (username.length <= 16) addCandidate(`hey_${username}`);
  if (username.length <= 16) addCandidate(`the_${username}`);

  return [...candidates].slice(0, 10);
}

export const ONBOARDING_AGE_RANGES = [
  { value: "16-21", minimum: 16, maximum: 21 },
  { value: "22-28", minimum: 22, maximum: 28 },
  { value: "29-39", minimum: 29, maximum: 39 },
  { value: "40-49", minimum: 40, maximum: 49 },
  { value: "50-60", minimum: 50, maximum: 60 },
] as const;

export type OnboardingAgeRange =
  (typeof ONBOARDING_AGE_RANGES)[number]["value"];

export type OnboardingProfile = {
  version: 1;
  completed: true;
  visitorId?: string;
  gender: "boy" | "girl";
  age: number | OnboardingAgeRange;
  showName: boolean;
  displayName: string | null;
  username: string | null;
  usernameCleared?: boolean;
  termsAcceptedAt: string;
  completedAt: string;
};

export type OnboardingDraft = {
  version: 1;
  step: number;
  accountChoiceCompleted?: boolean;
  accountChoicePending?: boolean;
  gender: OnboardingProfile["gender"] | null;
  age: OnboardingProfile["age"] | null;
  showName: boolean | null;
  nameDetails: boolean;
  displayName: string;
  username: string;
  termsAccepted: boolean;
};

export type OnboardingSaveResult = {
  profileSaved: boolean;
  completionSaved: boolean;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isOnboardingAgeRange(value: unknown): value is OnboardingAgeRange {
  return ONBOARDING_AGE_RANGES.some((range) => range.value === value);
}

function isOnboardingProfile(value: unknown): value is OnboardingProfile {
  if (!isRecord(value)) return false;

  const hasValidName =
    value.showName === false ||
    (typeof value.displayName === "string" &&
      value.displayName.trim().length >= 2 &&
      value.displayName.trim().length <= 40 &&
      (value.username === null ||
        (typeof value.username === "string" &&
          LEGACY_ONBOARDING_USERNAME_PATTERN.test(value.username))));
  const hasValidAge =
    isOnboardingAgeRange(value.age) ||
    (typeof value.age === "number" &&
      Number.isInteger(value.age) &&
      value.age >= ONBOARDING_MINIMUM_AGE &&
      value.age <= LEGACY_ONBOARDING_MAXIMUM_AGE);

  return (
    value.version === 1 &&
    value.completed === true &&
    (value.visitorId === undefined ||
      (typeof value.visitorId === "string" &&
        /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
          value.visitorId,
        ))) &&
    (value.gender === "boy" || value.gender === "girl") &&
    hasValidAge &&
    typeof value.showName === "boolean" &&
    hasValidName &&
    (value.usernameCleared === undefined ||
      typeof value.usernameCleared === "boolean") &&
    !(value.usernameCleared === true && value.username !== null) &&
    typeof value.termsAcceptedAt === "string" &&
    typeof value.completedAt === "string"
  );
}

function isOnboardingDraft(value: unknown): value is OnboardingDraft {
  if (!isRecord(value)) return false;

  const validGender =
    value.gender === null || value.gender === "boy" || value.gender === "girl";
  const validAge =
    value.age === null ||
    isOnboardingAgeRange(value.age) ||
    (typeof value.age === "number" &&
      Number.isInteger(value.age) &&
      value.age >= ONBOARDING_MINIMUM_AGE &&
      value.age <= LEGACY_ONBOARDING_MAXIMUM_AGE);

  return (
    value.version === 1 &&
    typeof value.step === "number" &&
    Number.isInteger(value.step) &&
    value.step >= 0 &&
    value.step <= 4 &&
    (value.accountChoiceCompleted === undefined ||
      typeof value.accountChoiceCompleted === "boolean") &&
    (value.accountChoicePending === undefined ||
      typeof value.accountChoicePending === "boolean") &&
    validGender &&
    validAge &&
    (value.showName === null || typeof value.showName === "boolean") &&
    typeof value.nameDetails === "boolean" &&
    typeof value.displayName === "string" &&
    value.displayName.length <= 40 &&
    typeof value.username === "string" &&
    /^[a-zA-Z0-9_]{0,24}$/.test(value.username) &&
    typeof value.termsAccepted === "boolean"
  );
}

export function readOnboardingDraft(): OnboardingDraft | null {
  if (typeof window === "undefined") return null;

  try {
    const savedDraft = window.localStorage.getItem(
      ONBOARDING_DRAFT_STORAGE_KEY,
    );
    if (!savedDraft) return null;

    const parsed: unknown = JSON.parse(savedDraft);
    return isOnboardingDraft(parsed) ? parsed : null;
  } catch (error) {
    console.error("Could not read the onboarding draft", error);
    return null;
  }
}

export function saveOnboardingDraft(draft: OnboardingDraft): void {
  try {
    window.localStorage.setItem(
      ONBOARDING_DRAFT_STORAGE_KEY,
      JSON.stringify(draft),
    );
  } catch (error) {
    console.error("Could not save the onboarding draft", error);
  }
}

export function clearOnboardingDraft(): void {
  try {
    window.localStorage.removeItem(ONBOARDING_DRAFT_STORAGE_KEY);
  } catch (error) {
    console.error("Could not clear the onboarding draft", error);
  }
}

export function getOrCreateVisitorId(): string {
  const visitorIdPattern =
    /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
  let storedCookie: string | undefined;
  try {
    storedCookie = document.cookie
      .split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${VISITOR_ID_COOKIE}=`))
      ?.slice(VISITOR_ID_COOKIE.length + 1);
  } catch (error) {
    console.error("Could not read the visitor identifier", error);
  }
  if (storedCookie && visitorIdPattern.test(storedCookie)) {
    try {
      window.localStorage.setItem(VISITOR_ID_STORAGE_KEY, storedCookie);
    } catch (error) {
      console.error("Could not save the visitor identifier", error);
    }
    return storedCookie;
  }

  let storedId: string | null = null;
  try {
    storedId = window.localStorage.getItem(VISITOR_ID_STORAGE_KEY);
  } catch (error) {
    console.error("Could not read the visitor identifier", error);
  }
  if (storedId && visitorIdPattern.test(storedId)) {
    writeVisitorIdCookie(storedId);
    return storedId;
  }

  let visitorId: string;
  if (typeof window.crypto.randomUUID === "function") {
    visitorId = window.crypto.randomUUID();
  } else {
    const bytes = window.crypto.getRandomValues(new Uint8Array(16));
    bytes[6] = (bytes[6] & 0x0f) | 0x40;
    bytes[8] = (bytes[8] & 0x3f) | 0x80;
    const hex = Array.from(bytes, (byte) =>
      byte.toString(16).padStart(2, "0"),
    ).join("");
    visitorId = `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
  }
  try {
    window.localStorage.setItem(VISITOR_ID_STORAGE_KEY, visitorId);
  } catch (error) {
    console.error("Could not save the visitor identifier", error);
  }
  writeVisitorIdCookie(visitorId);
  return visitorId;
}

function writeVisitorIdCookie(visitorId: string): void {
  const secureAttribute =
    window.location.protocol === "https:" ? "; Secure" : "";
  try {
    document.cookie = `${VISITOR_ID_COOKIE}=${visitorId}; Path=/; Max-Age=31536000; SameSite=Lax${secureAttribute}`;
  } catch (error) {
    console.error("Could not save the visitor identifier", error);
  }
}

export function readOnboardingProfile(): OnboardingProfile | null {
  try {
    const storedProfile = window.localStorage.getItem(ONBOARDING_STORAGE_KEY);
    if (!storedProfile) return null;

    const parsed: unknown = JSON.parse(storedProfile);
    return isOnboardingProfile(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export function hasCompletedOnboarding(): boolean {
  if (readOnboardingProfile()) return true;

  try {
    return document.cookie
      .split(";")
      .some((cookie) => cookie.trim() === `${ONBOARDING_COOKIE}=1`);
  } catch {
    return false;
  }
}

export function saveOnboardingProfile(
  profile: OnboardingProfile,
): OnboardingSaveResult {
  let profileSaved = false;
  let cookieSaved = false;

  try {
    window.localStorage.setItem(
      ONBOARDING_STORAGE_KEY,
      JSON.stringify(profile),
    );
    profileSaved = true;
  } catch {
    profileSaved = false;
  }

  if (profileSaved || !profile.showName) {
    try {
      const secureAttribute =
        window.location.protocol === "https:" ? "; Secure" : "";
      document.cookie = `${ONBOARDING_COOKIE}=1; Path=/; Max-Age=31536000; SameSite=Lax${secureAttribute}`;
      cookieSaved = document.cookie
        .split(";")
        .some((cookie) => cookie.trim() === `${ONBOARDING_COOKIE}=1`);
    } catch {
      cookieSaved = false;
    }
  }

  return {
    profileSaved,
    completionSaved: profileSaved || cookieSaved,
  };
}
