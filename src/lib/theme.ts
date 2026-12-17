export type Theme = "light" | "dark";

export const THEME_STORAGE_KEY = "wanas-theme";
export const LEGACY_THEME_STORAGE_KEY = "wanas-admin-theme";
export const THEME_COOKIE_NAME = "wanas-theme-preference";

export function isTheme(value: string | null | undefined): value is Theme {
  return value === "light" || value === "dark";
}
