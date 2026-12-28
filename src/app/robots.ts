import type { MetadataRoute } from "next";

export default function robots(): MetadataRoute.Robots {
  const configured = process.env.NEXT_PUBLIC_SITE_URL?.trim();
  const productionDomain =
    process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim() ||
    process.env.VERCEL_URL?.trim();
  const baseUrl =
    configured?.replace(/\/+$/, "") ||
    (productionDomain
      ? `https://${productionDomain.replace(/^https?:\/\//, "").replace(/\/+$/, "")}`
      : "http://localhost:3000");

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
    sitemap: `${baseUrl}/sitemap.xml`,
  };
}
