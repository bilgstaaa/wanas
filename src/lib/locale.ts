export const SUPPORTED_LOCALES = ["ar", "en", "fr"] as const;

export type Locale = (typeof SUPPORTED_LOCALES)[number];

export const DEFAULT_LOCALE: Locale = "ar";
export const LOCALE_COOKIE = "wanas-locale";
export const LOCALE_STORAGE_KEY = "wanas-locale";

export function isLocale(value: unknown): value is Locale {
  return (
    typeof value === "string" &&
    SUPPORTED_LOCALES.includes(value as Locale)
  );
}

export function getDirection(locale: Locale): "rtl" | "ltr" {
  return locale === "ar" ? "rtl" : "ltr";
}

export function localeFromAcceptLanguage(
  acceptLanguage: string | null,
): Locale {
  if (!acceptLanguage) return DEFAULT_LOCALE;

  const candidates = acceptLanguage
    .split(",")
    .map((entry, order) => {
      const [tag, ...parameters] = entry.trim().split(";");
      const quality = parameters
        .map((parameter) => parameter.trim())
        .find((parameter) => parameter.startsWith("q="));

      return {
        language: tag.toLowerCase().split("-")[0],
        quality: quality ? Number(quality.slice(2)) : 1,
        order,
      };
    })
    .filter(
      (candidate) =>
        isLocale(candidate.language) &&
        Number.isFinite(candidate.quality) &&
        candidate.quality > 0,
    )
    .sort(
      (first, second) =>
        second.quality - first.quality || first.order - second.order,
    );

  return isLocale(candidates[0]?.language)
    ? candidates[0].language
    : DEFAULT_LOCALE;
}

export function localizedPath(locale: Locale, pathname: string): string {
  const suffixIndex = pathname.search(/[?#]/);
  const path = suffixIndex < 0 ? pathname : pathname.slice(0, suffixIndex);
  const suffix = suffixIndex < 0 ? "" : pathname.slice(suffixIndex);
  const segments = path.split("/").filter(Boolean);

  if (isLocale(segments[0])) segments.shift();

  const localized = `/${locale}${segments.length ? `/${segments.join("/")}` : ""}`;
  return `${localized}${suffix}`;
}
