import type { MetadataRoute } from "next";
import { getSiteUrl } from "@/lib/seo";

export default function robots(): MetadataRoute.Robots {
  return {
    rules: {
      userAgent: "*",
      allow: ["/", "/ads.txt", "/ar/", "/en/", "/fr/"],
      disallow: [
        "/dashboard",
        "/dashbord",
        "/ar/dashboard",
        "/en/dashboard",
        "/fr/dashboard",
        "/api",
      ],
    },
    sitemap: `${getSiteUrl()}/sitemap.xml`,
  };
}
