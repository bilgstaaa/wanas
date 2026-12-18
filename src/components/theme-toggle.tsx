"use client";

import { Moon, Sun } from "lucide-react";
import type { Theme } from "@/lib/theme";
import { useTheme } from "./theme-provider";
import { useLocale } from "@/components/locale-provider";

type ThemeToggleProps = {
  className?: string;
  onToggle?: () => void;
  showLabel?: boolean;
};

export default function ThemeToggle({
  className = "",
  onToggle,
  showLabel = false,
}: ThemeToggleProps) {
  const { theme, setTheme } = useTheme();
  const { t } = useLocale();
  const nextTheme: Theme = theme === "light" ? "dark" : "light";
  const label =
    nextTheme === "dark"
      ? t("التبديل إلى الوضع الليلي")
      : t("التبديل إلى الوضع النهاري");

  return (
    <button
      aria-label={label}
      aria-pressed={theme === "dark"}
      className={`wanas-theme-toggle ${className}`.trim()}
      onClick={() => {
        setTheme(nextTheme);
        onToggle?.();
      }}
      title={label}
      type="button"
    >
      {theme === "dark" ? (
        <Sun size={16} aria-hidden="true" />
      ) : (
        <Moon size={16} aria-hidden="true" />
      )}
      {showLabel && <span>{theme === "dark" ? t("نهاري") : t("ليلي")}</span>}
    </button>
  );
}
