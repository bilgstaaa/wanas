export const LANGUAGES = [
  { value: "ar", label: "العربية" },
  { value: "en", label: "English" },
  { value: "fr", label: "Français" },
  { value: "tr", label: "Türkçe" },
] as const;

const COUNTRY_DATA = [
  { value: "EG", label: "مصر", flag: "🇪🇬" },
  { value: "SA", label: "السعودية", flag: "🇸🇦" },
  { value: "AE", label: "الإمارات", flag: "🇦🇪" },
  { value: "KW", label: "الكويت", flag: "🇰🇼" },
  { value: "QA", label: "قطر", flag: "🇶🇦" },
  { value: "BH", label: "البحرين", flag: "🇧🇭" },
  { value: "OM", label: "عُمان", flag: "🇴🇲" },
  { value: "JO", label: "الأردن", flag: "🇯🇴" },
  { value: "LB", label: "لبنان", flag: "🇱🇧" },
  { value: "SY", label: "سوريا", flag: "🇸🇾" },
  { value: "IQ", label: "العراق", flag: "🇮🇶" },
  { value: "PS", label: "فلسطين", flag: "🇵🇸" },
  { value: "YE", label: "اليمن", flag: "🇾🇪" },
  { value: "MA", label: "المغرب", flag: "🇲🇦" },
  { value: "DZ", label: "الجزائر", flag: "🇩🇿" },
  { value: "TN", label: "تونس", flag: "🇹🇳" },
  { value: "LY", label: "ليبيا", flag: "🇱🇾" },
  { value: "SD", label: "السودان", flag: "🇸🇩" },
  { value: "MR", label: "موريتانيا", flag: "🇲🇷" },
  { value: "DJ", label: "جيبوتي", flag: "🇩🇯" },
  { value: "SO", label: "الصومال", flag: "🇸🇴" },
  { value: "KM", label: "جزر القمر", flag: "🇰🇲" },
] as const;

export type CountryCode = (typeof COUNTRY_DATA)[number]["value"];
export type MatchCountry = CountryCode | "";
export type CountryOption = {
  value: MatchCountry;
  label: string;
  flag: string | null;
};

export const COUNTRIES: readonly CountryOption[] = COUNTRY_DATA;
export const ANY_COUNTRY_OPTION: CountryOption = {
  value: "",
  label: "الكل — بدون تفضيل",
  flag: null,
};
export const COUNTRY_OPTIONS: readonly CountryOption[] = [
  ANY_COUNTRY_OPTION,
  ...COUNTRIES,
];

export const MATCH_COUNTRY_STORAGE_KEY = "wanas.match-country.v1";

const COUNTRY_BY_TIME_ZONE: Record<string, CountryCode> = {
  "Africa/Cairo": "EG",
  "Asia/Riyadh": "SA",
  "Asia/Jeddah": "SA",
  "Asia/Dubai": "AE",
  "Asia/Kuwait": "KW",
  "Asia/Qatar": "QA",
  "Asia/Bahrain": "BH",
  "Asia/Muscat": "OM",
  "Asia/Amman": "JO",
  "Asia/Beirut": "LB",
  "Asia/Damascus": "SY",
  "Asia/Baghdad": "IQ",
  "Asia/Gaza": "PS",
  "Asia/Hebron": "PS",
  "Asia/Aden": "YE",
  "Africa/Casablanca": "MA",
  "Africa/El_Aaiun": "MA",
  "Africa/Algiers": "DZ",
  "Africa/Tunis": "TN",
  "Africa/Tripoli": "LY",
  "Africa/Khartoum": "SD",
  "Africa/Nouakchott": "MR",
  "Africa/Djibouti": "DJ",
  "Africa/Mogadishu": "SO",
  "Indian/Comoro": "KM",
};

export function getCountryByCode(value: unknown): CountryOption | undefined {
  if (typeof value !== "string") return undefined;
  return COUNTRIES.find((country) => country.value === value.toUpperCase());
}

export function getCountryLabel(value: unknown): string | undefined {
  return getCountryByCode(value)?.label;
}

export function isMatchCountry(value: unknown): value is MatchCountry {
  return (
    value === "" ||
    (typeof value === "string" &&
      COUNTRIES.some((country) => country.value === value))
  );
}

export function matchCountryFromCode(value: string | null): MatchCountry | null {
  if (!value) return null;
  return getCountryByCode(value.trim())?.value ?? null;
}

export function matchCountryFromAcceptLanguage(
  acceptLanguage: string | null,
): MatchCountry | null {
  if (!acceptLanguage) return null;

  const candidates = acceptLanguage
    .split(",")
    .map((entry, order) => {
      const [tag, ...parameters] = entry.trim().split(";");
      const qualityValue = parameters
        .map((parameter) => parameter.trim())
        .find((parameter) => parameter.startsWith("q="))
        ?.slice(2);
      const quality = qualityValue === undefined ? 1 : Number(qualityValue);
      const region = tag
        .trim()
        .split("-")
        .slice(1)
        .reverse()
        .find((part) => /^[a-z]{2}$/i.test(part));

      return { country: matchCountryFromCode(region ?? null), quality, order };
    })
    .filter(
      (candidate) =>
        candidate.country !== null &&
        Number.isFinite(candidate.quality) &&
        candidate.quality > 0,
    )
    .sort(
      (first, second) =>
        second.quality - first.quality || first.order - second.order,
    );

  return candidates[0]?.country ?? null;
}

export function matchCountryFromTimeZone(
  timeZone: string | null | undefined,
): MatchCountry | null {
  if (!timeZone) return null;
  return COUNTRY_BY_TIME_ZONE[timeZone] ?? null;
}

export function getBrowserMatchCountry(): MatchCountry | null {
  if (typeof window === "undefined") return null;

  try {
    const browserLanguages = navigator.languages.length
      ? navigator.languages
      : [navigator.language];
    for (const language of browserLanguages) {
      const country = matchCountryFromAcceptLanguage(language);
      if (country) return country;
    }

    const timeZone = Intl.DateTimeFormat().resolvedOptions().timeZone;
    return matchCountryFromTimeZone(timeZone);
  } catch (error) {
    console.error("Could not detect a country from the browser time zone", error);
    return null;
  }
}

export function readMatchCountry(): MatchCountry | null {
  if (typeof window === "undefined") return null;

  try {
    const savedCountry = window.localStorage.getItem(MATCH_COUNTRY_STORAGE_KEY);
    if (savedCountry === null) return null;
    return isMatchCountry(savedCountry) ? savedCountry : null;
  } catch (error) {
    console.error("Could not read the preferred country", error);
    return null;
  }
}

export function saveMatchCountry(country: MatchCountry): void {
  if (!isMatchCountry(country)) {
    console.error("Could not save an unsupported country preference");
    return;
  }

  try {
    window.localStorage.setItem(MATCH_COUNTRY_STORAGE_KEY, country);
  } catch (error) {
    console.error("Could not save the preferred country", error);
  }
}
