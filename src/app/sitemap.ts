import type { MetadataRoute } from "next";
import { SEO_PATHS, getSiteUrl, localizedUrl } from "@/lib/seo";
import { SUPPORTED_LOCALES } from "@/lib/locale";

export default function sitemap(): MetadataRoute.Sitemap {
  const baseUrl = getSiteUrl();

  return SEO_PATHS.flatMap((pathname) =>
    SUPPORTED_LOCALES.map((locale) => ({
      url: localizedUrl(locale, pathname),
      lastModified: new Date("2026-12-17T00:00:00.000Z"),
      changeFrequency:
        pathname === "/" ? ("daily" as const) : ("monthly" as const),
      priority: pathname === "/" ? 1 : pathname.includes("/articles/") ? 0.8 : 0.6,
      alternates: {
        languages: Object.fromEntries(
          SUPPORTED_LOCALES.map((alternate) => [
            alternate,
            `${baseUrl}/${alternate}${pathname === "/" ? "" : pathname}`,
          ]),
        ),
      },
    })),
  );
}
