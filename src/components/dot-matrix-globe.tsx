"use client";

import { memo, useEffect, useRef, useState } from "react";
import { Plane } from "lucide-react";
import { useLocale } from "@/components/locale-provider";
import countries from "./arab-world-data.json";
import styles from "./dot-matrix-globe.module.css";

type GlobeVariant = "hero" | "search";

type DotMatrixGlobeProps = {
  variant?: GlobeVariant;
  className?: string;
  paused?: boolean;
  matchPhase?: "idle" | "searching" | "matched";
  matchedCountry?: string | null;
};

type CountryMark = {
  code: string;
  label: string;
  longitude: number;
  latitude: number;
  offsetX?: number;
  offsetY?: number;
};

const COUNTRY_LABELS: Record<string, string> = {
  MA: "المغرب",
  DZ: "الجزائر",
  TN: "تونس",
  LY: "ليبيا",
  EG: "مصر",
  SD: "السودان",
  MR: "موريتانيا",
  SO: "الصومال",
  DJ: "جيبوتي",
  JO: "الأردن",
  PS: "فلسطين",
  LB: "لبنان",
  SY: "سوريا",
  IQ: "العراق",
  SA: "السعودية",
  YE: "اليمن",
  OM: "عُمان",
  AE: "الإمارات",
  QA: "قطر",
  BH: "البحرين",
  KW: "الكويت",
};

const COUNTRY_MARKS: CountryMark[] = [
  { code: "MA", label: "المغرب", longitude: -7, latitude: 32 },
  { code: "DZ", label: "الجزائر", longitude: 2.8, latitude: 27 },
  { code: "TN", label: "تونس", longitude: 9.5, latitude: 34 },
  { code: "LY", label: "ليبيا", longitude: 17.5, latitude: 26 },
  { code: "EG", label: "مصر", longitude: 30.8, latitude: 26.8 },
  { code: "SD", label: "السودان", longitude: 30.5, latitude: 15.5 },
  { code: "MR", label: "موريتانيا", longitude: -12, latitude: 18.5 },
  { code: "SO", label: "الصومال", longitude: 45.5, latitude: 5.5 },
  { code: "DJ", label: "جيبوتي", longitude: 43, latitude: 11.8 },
  { code: "JO", label: "الأردن", longitude: 36.5, latitude: 31, offsetX: 35, offsetY: -24 },
  { code: "PS", label: "فلسطين", longitude: 35.2, latitude: 31.8, offsetX: -26, offsetY: 15 },
  { code: "LB", label: "لبنان", longitude: 35.8, latitude: 33.8, offsetX: -30, offsetY: -25 },
  { code: "SY", label: "سوريا", longitude: 38.4, latitude: 34, offsetX: 14, offsetY: -34 },
  { code: "IQ", label: "العراق", longitude: 43.8, latitude: 32, offsetX: 45, offsetY: -4 },
  { code: "SA", label: "السعودية", longitude: 44.5, latitude: 23.8 },
  { code: "YE", label: "اليمن", longitude: 47.5, latitude: 15.5 },
  { code: "OM", label: "عُمان", longitude: 56.5, latitude: 20.5 },
  { code: "AE", label: "الإمارات", longitude: 54.2, latitude: 24 },
  { code: "QA", label: "قطر", longitude: 51.3, latitude: 25.3, offsetX: 34, offsetY: 31 },
  { code: "BH", label: "البحرين", longitude: 50.5, latitude: 26, offsetX: 57, offsetY: -17 },
  { code: "KW", label: "الكويت", longitude: 47.7, latitude: 29.3, offsetX: 34, offsetY: -35 },
];

const project = (longitude: number, latitude: number) => ({
  x: 500 + (longitude - 21) * 10.7,
  y: 309 - (latitude - 14) * 10.7,
});

const COUNTRY_ZOOMS: Record<string, number> = {
  MA: 2.4,
  DZ: 1.9,
  TN: 3,
  LY: 2,
  EG: 2.3,
  SD: 1.9,
  MR: 1.9,
  SO: 2.1,
  DJ: 3,
  JO: 2.8,
  PS: 3,
  LB: 3,
  SY: 2.4,
  IQ: 2.2,
  SA: 1.8,
  YE: 2.2,
  OM: 2.5,
  AE: 2.8,
  QA: 3,
  BH: 3,
  KW: 2.8,
};

function FlagArtwork({ code }: { code: string }) {
  switch (code) {
    case "MA":
      return (
        <>
          <rect width="36" height="24" fill="#c1272d" />
          <path d="m18 5 1.4 4.1h4.3l-3.5 2.5 1.3 4.1-3.5-2.5-3.5 2.5 1.3-4.1-3.5-2.5h4.3z" fill="none" stroke="#006233" strokeWidth="1.1" />
        </>
      );
    case "DZ":
      return (
        <>
          <rect width="18" height="24" fill="#006233" />
          <rect x="18" width="18" height="24" fill="#fff" />
          <circle cx="18" cy="12" r="6" fill="#d21034" />
          <circle cx="20" cy="10" r="5" fill="#fff" />
          <path d="m22 7 .9 2.5h2.7l-2.2 1.6.8 2.5-2.2-1.6-2.2 1.6.8-2.5-2.2-1.6h2.7z" fill="#d21034" />
        </>
      );
    case "TN":
      return (
        <>
          <rect width="36" height="24" fill="#e70013" />
          <circle cx="18" cy="12" r="7" fill="#fff" />
          <circle cx="19" cy="12" r="3.7" fill="#e70013" />
          <circle cx="20.2" cy="11.1" r="3.1" fill="#fff" />
          <path d="m21 8.3.8 2.1H24l-1.8 1.3.7 2.1-1.9-1.3-1.8 1.3.7-2.1-1.8-1.3h2.2z" fill="#e70013" />
        </>
      );
    case "LY":
      return (
        <>
          <rect width="36" height="8" fill="#e70013" />
          <rect y="8" width="36" height="8" fill="#111" />
          <rect y="16" width="36" height="8" fill="#239e46" />
          <circle cx="17" cy="12" r="3.8" fill="#fff" />
          <circle cx="18.8" cy="11" r="3.2" fill="#111" />
          <path d="m22 8.3.6 1.7h1.8l-1.5 1.1.6 1.7-1.5-1.1-1.5 1.1.6-1.7-1.5-1.1h1.8z" fill="#fff" />
        </>
      );
    case "EG":
      return (
        <>
          <rect width="36" height="8" fill="#ce1126" />
          <rect y="8" width="36" height="8" fill="#fff" />
          <rect y="16" width="36" height="8" fill="#111" />
          <path d="M17 9h2v6h-2zm-2 2h6v2h-6z" fill="#c09300" />
        </>
      );
    case "SD":
      return (
        <>
          <rect width="36" height="8" fill="#d21034" />
          <rect y="8" width="36" height="8" fill="#fff" />
          <rect y="16" width="36" height="8" fill="#111" />
          <path d="M0 0 12 12 0 24z" fill="#007229" />
        </>
      );
    case "MR":
      return (
        <>
          <rect width="36" height="24" fill="#006233" />
          <rect width="36" height="3" fill="#d01c1f" />
          <rect y="21" width="36" height="3" fill="#d01c1f" />
          <path d="m18 7 .9 2.8h3l-2.4 1.7.9 2.8-2.4-1.7-2.4 1.7.9-2.8-2.4-1.7h3z" fill="#ffd700" />
          <path d="M13.5 14a5 5 0 0 0 9-2.8 4 4 0 1 1-7.7-1.5 5 5 0 0 0-1.3 4.3" fill="#ffd700" />
        </>
      );
    case "SO":
      return (
        <>
          <rect width="36" height="24" fill="#4189dd" />
          <path d="m18 5 1.6 4.7h5l-4 2.9 1.5 4.7-4.1-2.9-4.1 2.9 1.5-4.7-4-2.9h5z" fill="#fff" />
        </>
      );
    case "DJ":
      return (
        <>
          <rect width="36" height="12" fill="#6ab2e7" />
          <rect y="12" width="36" height="12" fill="#12ad2b" />
          <path d="M0 0 15 12 0 24z" fill="#fff" />
          <path d="m7 9 .8 2.1H10l-1.8 1.3.7 2.1L7 13.2l-1.9 1.3.7-2.1L4 11.1h2.2z" fill="#d7141a" />
        </>
      );
    case "JO":
    case "PS":
      return (
        <>
          <rect width="36" height="8" fill="#111" />
          <rect y="8" width="36" height="8" fill="#fff" />
          <rect y="16" width="36" height="8" fill="#007a3d" />
          <path d="M0 0 13 12 0 24z" fill="#ce1126" />
          {code === "JO" && <path d="m5 9 .6 1.6h1.7l-1.4 1 .5 1.6L5 12.2l-1.4 1 .5-1.6-1.4-1h1.7z" fill="#fff" />}
        </>
      );
    case "LB":
      return (
        <>
          <rect width="36" height="5" fill="#ed1c24" />
          <rect y="5" width="36" height="14" fill="#fff" />
          <rect y="19" width="36" height="5" fill="#ed1c24" />
          <path d="m18 7-2.5 5h1.6l-2 4h6l-2-4h1.6z" fill="#007a3d" />
        </>
      );
    case "SY":
      return (
        <>
          <rect width="36" height="8" fill="#007a3d" />
          <rect y="8" width="36" height="8" fill="#fff" />
          <rect y="16" width="36" height="8" fill="#111" />
          <path d="m10 10 .8 2.2H13l-1.8 1.3.7 2.2-1.9-1.4-1.8 1.4.7-2.2-1.8-1.3h2.2zM26 10l.8 2.2H29l-1.8 1.3.7 2.2-1.9-1.4-1.8 1.4.7-2.2-1.8-1.3h2.2z" fill="#ce1126" />
        </>
      );
    case "IQ":
      return (
        <>
          <rect width="36" height="8" fill="#ce1126" />
          <rect y="8" width="36" height="8" fill="#fff" />
          <rect y="16" width="36" height="8" fill="#111" />
          <path d="M12 11h3M17 11h3M22 11h3" stroke="#007a3d" strokeWidth="1.2" />
        </>
      );
    case "SA":
      return (
        <>
          <rect width="36" height="24" fill="#006c35" />
          <path d="M6 9h24M8 11h20M10 15h17" stroke="#fff" strokeWidth="1" strokeLinecap="round" />
        </>
      );
    case "YE":
      return (
        <>
          <rect width="36" height="8" fill="#ce1126" />
          <rect y="8" width="36" height="8" fill="#fff" />
          <rect y="16" width="36" height="8" fill="#111" />
        </>
      );
    case "OM":
      return (
        <>
          <rect width="36" height="8" fill="#fff" />
          <rect y="8" width="36" height="8" fill="#d21034" />
          <rect y="16" width="36" height="8" fill="#008000" />
          <rect width="8" height="24" fill="#d21034" />
        </>
      );
    case "AE":
      return (
        <>
          <rect width="36" height="8" fill="#00732f" />
          <rect y="8" width="36" height="8" fill="#fff" />
          <rect y="16" width="36" height="8" fill="#111" />
          <rect width="8" height="24" fill="#ff0000" />
        </>
      );
    case "QA":
      return (
        <>
          <rect width="36" height="24" fill="#8a1538" />
          <path d="M0 0h11l2 2-2 2 2 2-2 2 2 2-2 2 2 2-2 2 2 2-2 2 2 2H0z" fill="#fff" />
        </>
      );
    case "BH":
      return (
        <>
          <rect width="36" height="24" fill="#ce1126" />
          <path d="M0 0h12l-2 2 2 2-2 2 2 2-2 2 2 2-2 2 2 2-2 2 2 2H0z" fill="#fff" />
        </>
      );
    case "KW":
      return (
        <>
          <rect width="36" height="8" fill="#007a3d" />
          <rect y="8" width="36" height="8" fill="#fff" />
          <rect y="16" width="36" height="8" fill="#ce1126" />
          <path d="M0 0 10 5v14L0 24z" fill="#111" />
        </>
      );
    default:
      return <rect width="36" height="24" fill="#173d35" />;
  }
}

function FlagIcon({ code }: { code: string }) {
  return (
    <svg
      x="-14"
      y="-9"
      width="28"
      height="18"
      viewBox="0 0 36 24"
      aria-hidden="true"
    >
      <defs>
        <clipPath id={`flagClip-${code}`}>
          <rect width="36" height="24" rx="3" />
        </clipPath>
      </defs>
      <g clipPath={`url(#flagClip-${code})`}>
        <FlagArtwork code={code} />
      </g>
    </svg>
  );
}

const DotMatrixGlobe = memo(function DotMatrixGlobe({
  variant = "hero",
  className = "",
  paused = false,
  matchPhase = "idle",
  matchedCountry = null,
}: DotMatrixGlobeProps) {
  const { t } = useLocale();
  const [hoveredCountry, setHoveredCountry] = useState<string | null>(null);
  const [isInView, setIsInView] = useState(true);
  const stageRef = useRef<HTMLDivElement | null>(null);
  const targetMark =
    matchPhase === "matched"
      ? COUNTRY_MARKS.find((country) => country.code === matchedCountry)
      : undefined;
  const target = targetMark
    ? project(targetMark.longitude, targetMark.latitude)
    : { x: 500, y: 309 };
  const scale =
    matchPhase === "matched" && targetMark
      ? (COUNTRY_ZOOMS[targetMark.code] ?? 2.2)
      : matchPhase === "matched"
        ? 1.35
        : 1;
  const cameraTransform =
    matchPhase === "matched"
      ? `translate(${500 - target.x * scale}px, ${309 - target.y * scale}px) scale(${scale})`
      : "translate(0px, 0px) scale(1)";

  useEffect(() => {
    if (variant !== "hero") return;

    const stage = stageRef.current;
    if (!stage) return;

    if (typeof IntersectionObserver === "undefined") return;

    const observer = new IntersectionObserver(([entry]) => {
      setIsInView(entry.isIntersecting);
    });
    observer.observe(stage);
    return () => observer.disconnect();
  }, [variant]);

  return (
    <div
      ref={stageRef}
      className={`${styles.stage} ${styles[variant]} ${
        paused || !isInView ? styles.animationPaused : ""
      } ${matchPhase === "searching" ? styles.stageSearching : ""} ${
        matchPhase === "matched" ? styles.stageMatched : ""
      } ${className}`}
      role="group"
      aria-label={t("خريطة تفاعلية للوطن العربي")}
    >
      <div className={styles.arabMap}>
        <svg
          viewBox="75 20 850 580"
          role="group"
          aria-label={t("حدود دول الوطن العربي")}
          preserveAspectRatio="xMidYMid meet"
        >
          <defs>
            <linearGradient id="arabLand" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#3c8059" />
              <stop offset=".52" stopColor="#286648" />
              <stop offset="1" stopColor="#347652" />
            </linearGradient>
            <linearGradient id="arabLandGlow" x1="0" y1="0" x2="1" y2="1">
              <stop offset="0" stopColor="#f2d89e" />
              <stop offset="1" stopColor="#d2ad68" />
            </linearGradient>
          </defs>

          <g className={styles.cameraMap} style={{ transform: cameraTransform }}>
            <g className={styles.mapCountries}>
              {countries.map((country) => (
                <path
                  key={country.code}
                  d={country.path}
                  fillRule="evenodd"
                  className={`${styles.countryShape} ${
                    hoveredCountry === country.code
                      ? styles.countryShapeActive
                      : ""
                  } ${
                    matchPhase === "matched" &&
                    matchedCountry === country.code
                      ? styles.countryShapeMatched
                      : ""
                  }`}
                  onPointerEnter={() => setHoveredCountry(country.code)}
                  onPointerLeave={() =>
                    setHoveredCountry((current) =>
                      current === country.code ? null : current,
                    )
                  }
                  role="img"
                  aria-label={t(COUNTRY_LABELS[country.code] ?? country.code)}
                />
              ))}
            </g>

            {matchPhase === "searching" && (
              <g className={styles.scanCountries} aria-hidden="true">
                {countries.map((country, index) => (
                  <path
                    key={country.code}
                    d={country.path}
                    fillRule="evenodd"
                    className={styles.scanCountry}
                    style={{ animationDelay: `${index * 110}ms` }}
                  />
                ))}
              </g>
            )}

            <g className={styles.countryMarks}>
              {COUNTRY_MARKS.map((country) => {
                const point = project(country.longitude, country.latitude);
                const offsetX = country.offsetX ?? 0;
                const offsetY = country.offsetY ?? 0;
                const x = point.x + offsetX;
                const y = point.y + offsetY;

                return (
                  <g
                    key={country.code}
                    className={styles.countryMark}
                    transform={`translate(${x} ${y})`}
                    onPointerEnter={() => setHoveredCountry(country.code)}
                    onPointerLeave={() =>
                      setHoveredCountry((current) =>
                        current === country.code ? null : current,
                      )
                    }
                    role="img"
                    aria-label={t("علم {country}").replace(
                      "{country}",
                      t(COUNTRY_LABELS[country.code] ?? country.label),
                    )}
                  >
                    {(country.offsetX || country.offsetY) && (
                      <line
                        className={styles.markConnector}
                        x1={-offsetX}
                        y1={-offsetY}
                        x2="0"
                        y2="0"
                      />
                    )}
                    <FlagIcon code={country.code} />
                  </g>
                );
              })}
            </g>

            {matchPhase === "matched" && (
              <g
                className={styles.matchedMarker}
                transform={`translate(${target.x} ${target.y})`}
                aria-hidden="true"
              >
                <circle
                  className={styles.matchedPulse}
                  r={8 / scale}
                />
                <circle className={styles.matchedDot} r={3.5 / scale} />
              </g>
            )}
          </g>
        </svg>
      </div>
      {variant === "hero" && (
        <div className={styles.skyEffects} aria-hidden="true">
          <span className={styles.shootingStar} />
          <span className={styles.shootingStarSecondary} />
          <Plane className={styles.skyPlane} size={17} strokeWidth={1.6} />
        </div>
      )}
    </div>
  );
});

export default DotMatrixGlobe;
