"use client";

import { useEffect, useRef } from "react";
import { usePathname } from "next/navigation";
import {
  adsConfig,
  isAdExcludedPath,
  type AdPlacement,
} from "@/config/adsConfig";
import styles from "./ad-unit.module.css";

declare global {
  interface Window {
    adsbygoogle?: Array<Record<string, never>>;
  }
}

type AdUnitProps = {
  placement: AdPlacement;
};

export default function AdUnit({ placement }: AdUnitProps) {
  const pathname = usePathname();
  const initialized = useRef(false);
  const slotId = adsConfig.slotIds[placement];
  const excluded = isAdExcludedPath(pathname);

  useEffect(() => {
    if (!adsConfig.adsEnabled || !slotId || excluded) return;

    const initialize = () => {
      if (
        initialized.current ||
        (placement === "sidebarDesktop" &&
          !window.matchMedia("(min-width: 1024px)").matches)
      ) {
        return;
      }

      initialized.current = true;
      window.adsbygoogle = window.adsbygoogle || [];
      window.adsbygoogle.push({});
    };

    if (placement === "sidebarDesktop") {
      const desktopQuery = window.matchMedia("(min-width: 1024px)");
      initialize();
      desktopQuery.addEventListener("change", initialize);
      return () => desktopQuery.removeEventListener("change", initialize);
    }

    initialize();
  }, [excluded, placement, slotId]);

  if (!adsConfig.adsEnabled || !slotId || excluded) return null;

  const label = pathname.startsWith("/en")
    ? "Ad"
    : pathname.startsWith("/fr")
      ? "Annonce"
      : "إعلان";

  return (
    <div
      className={`${styles.adUnit} ${styles[placement]}`}
      role="region"
      aria-label={label}
    >
      <span className={styles.label}>{label}</span>
      <ins
        className={`adsbygoogle ${styles.adContent}`}
        style={{ display: "block" }}
        data-ad-client="ca-pub-2292927724011854"
        data-ad-slot={slotId}
        data-ad-format="auto"
        data-full-width-responsive="true"
      />
    </div>
  );
}
