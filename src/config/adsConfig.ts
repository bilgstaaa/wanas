export const adsConfig = {
  adsEnabled: false,
  slotIds: {
    headerBanner: "",
    inArticle: "",
    sidebarDesktop: "",
    footerBanner: "",
  },
  excludedRoutes: ["/auth", "/dashboard", "/settings", "/chat"],
} as const;

export type AdPlacement = keyof typeof adsConfig.slotIds;

export function isAdExcludedPath(pathname: string): boolean {
  const normalizedPath = pathname.replace(/^\/(ar|en|fr)(?=\/|$)/, "") || "/";
  return adsConfig.excludedRoutes.some(
    (route) =>
      normalizedPath === route || normalizedPath.startsWith(`${route}/`),
  );
}
