"use client";

import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type KeyboardEvent,
} from "react";
import { createPortal } from "react-dom";
import { Check, ChevronDown, Globe, Search } from "lucide-react";
import Image from "next/image";
import { useLocale } from "@/components/locale-provider";
import {
  COUNTRY_OPTIONS,
  type MatchCountry,
} from "@/lib/match-preferences";
import styles from "./country-picker.module.css";

type CountryPickerProps = {
  id: string;
  labelledBy: string;
  value: MatchCountry;
  onChange: (value: MatchCountry) => void;
  disabled?: boolean;
};

function normalizeSearch(value: string, locale: string) {
  return value
    .trim()
    .toLocaleLowerCase(locale)
    .normalize("NFD")
    .replace(/[\u0300-\u036f]/g, "");
}

function CountryFlag({ country }: { country: MatchCountry }) {
  const [failedToLoad, setFailedToLoad] = useState(false);

  if (!country || failedToLoad) {
    return <Globe size={17} aria-hidden="true" />;
  }

  return (
    <Image
      className={styles.flagImage}
      src={`/flags/${country.toLowerCase()}.svg`}
      width={20}
      height={14}
      alt=""
      aria-hidden="true"
      unoptimized
      onError={() => setFailedToLoad(true)}
    />
  );
}

export default function CountryPicker({
  id,
  labelledBy,
  value,
  onChange,
  disabled = false,
}: CountryPickerProps) {
  const { locale, t } = useLocale();
  const [open, setOpen] = useState(false);
  const [closing, setClosing] = useState(false);
  const [query, setQuery] = useState("");
  const [activeIndex, setActiveIndex] = useState(0);
  const [position, setPosition] = useState<CSSProperties | null>(null);
  const triggerRef = useRef<HTMLButtonElement | null>(null);
  const popoverRef = useRef<HTMLDivElement | null>(null);
  const searchRef = useRef<HTMLInputElement | null>(null);
  const optionRefs = useRef<Array<HTMLLIElement | null>>([]);
  const closeTimerRef = useRef<number | null>(null);
  const listboxId = `${id}-listbox`;
  const searchLabel = t("ابحث عن دولة");
  const normalizedQuery = normalizeSearch(query, locale);
  const filteredOptions = useMemo(
    () =>
      COUNTRY_OPTIONS.filter((option) => {
        if (!normalizedQuery) return true;
        return [t(option.label), option.value]
          .map((item) => normalizeSearch(item, locale))
          .some((item) => item.includes(normalizedQuery));
      }),
    [locale, normalizedQuery, t],
  );
  const selectedIndex = Math.max(
    0,
    filteredOptions.findIndex((option) => option.value === value),
  );
  const selectedOption =
    COUNTRY_OPTIONS.find((option) => option.value === value) ??
    COUNTRY_OPTIONS[0];

  const closeMenu = useCallback((restoreFocus = false) => {
    if (!open || closing) return;
    setClosing(true);
    if (restoreFocus) triggerRef.current?.focus();
    closeTimerRef.current = window.setTimeout(() => {
      setOpen(false);
      setClosing(false);
      setQuery("");
      setPosition(null);
      closeTimerRef.current = null;
    }, 140);
  }, [closing, open]);

  const openMenu = (index = selectedIndex) => {
    if (disabled) return;
    if (closeTimerRef.current !== null) {
      window.clearTimeout(closeTimerRef.current);
      closeTimerRef.current = null;
    }
    setClosing(false);
    setQuery("");
    setActiveIndex(Math.max(0, index));
    setOpen(true);
  };

  const selectOption = (index: number) => {
    const option = filteredOptions[index];
    if (!option) return;
    onChange(option.value);
    closeMenu(true);
  };

  useLayoutEffect(() => {
    if (!open || closing) return;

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
      const opensAbove = spaceBelow < Math.min(260, spaceAbove);
      const maxHeight = Math.max(
        80,
        Math.min(320, opensAbove ? spaceAbove : spaceBelow),
      );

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
        !popoverRef.current?.contains(target)
      ) {
        closeMenu();
      }
    };

    updatePosition();
    document.addEventListener("pointerdown", closeOnOutsidePointer);
    window.addEventListener("resize", updatePosition);
    window.addEventListener("scroll", updatePosition, true);

    return () => {
      document.removeEventListener("pointerdown", closeOnOutsidePointer);
      window.removeEventListener("resize", updatePosition);
      window.removeEventListener("scroll", updatePosition, true);
    };
  }, [closeMenu, closing, open]);

  useEffect(() => {
    if (open && !closing) searchRef.current?.focus();
  }, [closing, open]);

  useEffect(() => {
    if (open && !closing) {
      optionRefs.current[activeIndex]?.scrollIntoView({ block: "nearest" });
    }
  }, [activeIndex, closing, open]);

  useEffect(
    () => () => {
      if (closeTimerRef.current !== null) {
        window.clearTimeout(closeTimerRef.current);
      }
    },
    [],
  );

  const handleTriggerKeyDown = (
    event: KeyboardEvent<HTMLButtonElement>,
  ) => {
    if (["ArrowDown", "ArrowUp", "Enter", " "].includes(event.key)) {
      event.preventDefault();
      openMenu(selectedIndex);
    } else if (event.key === "Escape" && open) {
      event.preventDefault();
      closeMenu(true);
    }
  };

  const handleSearchKeyDown = (
    event: KeyboardEvent<HTMLInputElement>,
  ) => {
    if (event.key === "Escape") {
      event.preventDefault();
      event.stopPropagation();
      closeMenu(true);
      return;
    }
    if (event.key === "Tab") {
      closeMenu();
      return;
    }
    if (!filteredOptions.length) return;

    if (event.key === "ArrowDown") {
      event.preventDefault();
      setActiveIndex((index) => (index + 1) % filteredOptions.length);
    } else if (event.key === "ArrowUp") {
      event.preventDefault();
      setActiveIndex(
        (index) => (index - 1 + filteredOptions.length) % filteredOptions.length,
      );
    } else if (event.key === "Home") {
      event.preventDefault();
      setActiveIndex(0);
    } else if (event.key === "End") {
      event.preventDefault();
      setActiveIndex(filteredOptions.length - 1);
    } else if (event.key === "Enter") {
      event.preventDefault();
      selectOption(activeIndex);
    }
  };

  return (
    <div className={styles.wrapper} dir={locale === "ar" ? "rtl" : "ltr"}>
      <button
        ref={triggerRef}
        id={id}
        type="button"
        className={styles.trigger}
        aria-haspopup="listbox"
        aria-expanded={open && !closing}
        aria-controls={open ? listboxId : undefined}
        aria-labelledby={labelledBy}
        disabled={disabled}
        onClick={() => (open ? closeMenu() : openMenu())}
        onKeyDown={handleTriggerKeyDown}
      >
        <span className={styles.selectedValue}>
          <span className={styles.flag} aria-hidden="true">
            <CountryFlag
              key={selectedOption.value || "any"}
              country={selectedOption.value}
            />
          </span>
          <span className={styles.selectedLabel}>{t(selectedOption.label)}</span>
        </span>
        <ChevronDown
          className={`${styles.chevron} ${open ? styles.chevronOpen : ""}`}
          size={17}
          aria-hidden="true"
        />
      </button>

      {open &&
        position &&
        createPortal(
          <div
            ref={popoverRef}
            className={styles.popover}
            data-closing={closing}
            aria-hidden={closing || undefined}
            style={position}
          >
            <label className={styles.searchWrap}>
              <Search size={16} aria-hidden="true" />
              <input
                ref={searchRef}
                type="search"
                role="combobox"
                aria-label={searchLabel}
                aria-autocomplete="list"
                aria-expanded={!closing}
                aria-haspopup="listbox"
                aria-controls={listboxId}
                aria-activedescendant={
                  filteredOptions[activeIndex]
                    ? `${listboxId}-option-${activeIndex}`
                    : undefined
                }
                autoComplete="off"
                className={styles.searchInput}
                placeholder={searchLabel}
                value={query}
                onChange={(event) => {
                  setQuery(event.target.value);
                  setActiveIndex(0);
                }}
                onKeyDown={handleSearchKeyDown}
              />
            </label>
            <ul
              id={listboxId}
              className={styles.options}
              role="listbox"
              aria-labelledby={labelledBy}
            >
              {filteredOptions.map((option, index) => (
                <li
                  key={option.value || "any"}
                  id={`${listboxId}-option-${index}`}
                  ref={(element) => {
                    optionRefs.current[index] = element;
                  }}
                  role="option"
                  aria-selected={option.value === value}
                  data-active={index === activeIndex}
                  className={styles.option}
                  onMouseEnter={() => setActiveIndex(index)}
                  onClick={() => selectOption(index)}
                >
                  <span className={styles.optionContent}>
                    <span className={styles.flag} aria-hidden="true">
                      <CountryFlag country={option.value} />
                    </span>
                    <span className={styles.optionLabel}>
                      {t(option.label)}
                    </span>
                  </span>
                  {option.value === value && (
                    <Check size={16} aria-hidden="true" />
                  )}
                </li>
              ))}
            </ul>
            {!filteredOptions.length && (
              <p className={styles.noResults} role="status">
                {t("لا توجد دول مطابقة")}
              </p>
            )}
          </div>,
          document.body,
        )}
    </div>
  );
}
