"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type PropsWithChildren,
} from "react";
import {
  isTheme,
  LEGACY_THEME_STORAGE_KEY,
  THEME_COOKIE_NAME,
  THEME_STORAGE_KEY,
  type Theme,
} from "@/lib/theme";

type ThemeContextValue = {
  theme: Theme;
  setTheme: (theme: Theme) => void;
};

const ThemeContext = createContext<ThemeContextValue | null>(null);

type ThemeProviderProps = PropsWithChildren<{
  initialTheme: Theme | null;
}>;

function readThemeCookie(): Theme | null {
  try {
    const cookie = document.cookie
      .split(";")
      .map((part) => part.trim())
      .find((part) => part.startsWith(`${THEME_COOKIE_NAME}=`));
    const value = cookie?.slice(THEME_COOKIE_NAME.length + 1) ?? null;
    return isTheme(value) ? value : null;
  } catch (error) {
    console.error("Could not read the color theme cookie", error);
    return null;
  }
}

function writeThemeCookie(theme: Theme) {
  const secureAttribute =
    window.location.protocol === "https:" ? "; Secure" : "";
  document.cookie = `${THEME_COOKIE_NAME}=${theme}; Path=/; Max-Age=31536000; SameSite=Lax${secureAttribute}`;
}

export function ThemeProvider({
  children,
  initialTheme,
}: ThemeProviderProps) {
  const [theme, setThemeState] = useState<Theme>(initialTheme ?? "light");

  const setTheme = useCallback((nextTheme: Theme) => {
    document.documentElement.dataset.theme = nextTheme;
    setThemeState(nextTheme);

    try {
      window.localStorage.setItem(THEME_STORAGE_KEY, nextTheme);
      window.localStorage.removeItem(LEGACY_THEME_STORAGE_KEY);
    } catch (error) {
      console.error("Could not save the color theme preference", error);
    }

    try {
      writeThemeCookie(nextTheme);
    } catch (error) {
      console.error("Could not save the color theme cookie", error);
    }
  }, []);

  useEffect(() => {
    let savedTheme: string | null = null;
    try {
      const currentTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
      const legacyTheme = window.localStorage.getItem(LEGACY_THEME_STORAGE_KEY);
      savedTheme = isTheme(currentTheme) ? currentTheme : legacyTheme;
    } catch (error) {
      console.error("Could not read the color theme preference", error);
    }

    const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
    const cookieTheme = initialTheme ?? readThemeCookie();
    const resolvedTheme = cookieTheme ?? (
      isTheme(savedTheme)
        ? savedTheme
        : mediaQuery.matches
          ? "dark"
          : "light"
    );

    document.documentElement.dataset.theme = resolvedTheme;
    if (cookieTheme || isTheme(savedTheme)) {
      try {
        window.localStorage.setItem(THEME_STORAGE_KEY, resolvedTheme);
        window.localStorage.removeItem(LEGACY_THEME_STORAGE_KEY);
      } catch (error) {
        console.error("Could not migrate the color theme preference", error);
      }

      try {
        writeThemeCookie(resolvedTheme);
      } catch (error) {
        console.error("Could not synchronize the color theme cookie", error);
      }
    }

    const stateTimer = window.setTimeout(
      () => setThemeState(resolvedTheme),
      0,
    );
    const syncSystemTheme = (event: MediaQueryListEvent) => {
      let explicitTheme: string | null = null;
      try {
        const currentTheme = window.localStorage.getItem(THEME_STORAGE_KEY);
        const legacyTheme = window.localStorage.getItem(LEGACY_THEME_STORAGE_KEY);
        explicitTheme = isTheme(currentTheme) ? currentTheme : legacyTheme;
      } catch (error) {
        console.error("Could not check the saved color theme", error);
        return;
      }
      if (readThemeCookie() || isTheme(explicitTheme)) return;

      const nextTheme = event.matches ? "dark" : "light";
      document.documentElement.dataset.theme = nextTheme;
      window.setTimeout(() => setThemeState(nextTheme), 0);
    };

    mediaQuery.addEventListener("change", syncSystemTheme);
    return () => {
      window.clearTimeout(stateTimer);
      mediaQuery.removeEventListener("change", syncSystemTheme);
    };
  }, [initialTheme]);

  const value = useMemo(() => ({ theme, setTheme }), [setTheme, theme]);
  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error("useTheme must be used within a ThemeProvider.");
  }
  return context;
}
