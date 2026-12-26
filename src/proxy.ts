import { NextResponse, type NextRequest } from "next/server";
import {
  matchCountryFromAcceptLanguage,
  matchCountryFromCode,
} from "@/lib/match-preferences";
import {
  DEFAULT_LOCALE,
  isLocale,
  LOCALE_COOKIE,
  localeFromAcceptLanguage,
} from "@/lib/locale";

function getPreferredLocale(request: NextRequest) {
  const cookieLocale = request.cookies.get(LOCALE_COOKIE)?.value;
  if (isLocale(cookieLocale)) return cookieLocale;
  return localeFromAcceptLanguage(request.headers.get("accept-language"));
}

function localizeRedirect(
  request: NextRequest,
  locale: string,
  pathname: string,
) {
  const destination = request.nextUrl.clone();
  destination.pathname = `/${locale}${pathname === "/" ? "" : pathname}`;
  return NextResponse.redirect(destination);
}

export function proxy(request: NextRequest) {
  const { pathname } = request.nextUrl;
  const segments = pathname.split("/").filter(Boolean);
  const firstSegment = segments[0];

  if (isLocale(firstSegment)) {
    if (segments[1] === "dashbord") {
      return localizeRedirect(
        request,
        firstSegment,
        `/${["dashboard", ...segments.slice(2)].join("/")}`,
      );
    }

    const requestHeaders = new Headers(request.headers);
    requestHeaders.delete("x-wanas-country");
    requestHeaders.set("x-wanas-locale", firstSegment);
    requestHeaders.set(
      "x-wanas-dashboard",
      segments[1] === "dashboard" ? "1" : "0",
    );
    const detectedCountry =
      matchCountryFromCode(request.headers.get("x-vercel-ip-country")) ??
      matchCountryFromCode(request.headers.get("cf-ipcountry")) ??
      matchCountryFromAcceptLanguage(
        request.headers.get("accept-language"),
      );
    if (detectedCountry) {
      requestHeaders.set("x-wanas-country", detectedCountry);
    }

    const response = NextResponse.next({
      request: { headers: requestHeaders },
    });
    return response;
  }

  const locale = getPreferredLocale(request) ?? DEFAULT_LOCALE;
  const unsupportedLocalePrefix = /^[a-z]{2}$/i.test(firstSegment ?? "");
  const routeSegments = unsupportedLocalePrefix ? segments.slice(1) : segments;
  const routePath =
    routeSegments[0] === "dashbord"
      ? `/${["dashboard", ...routeSegments.slice(1)].join("/")}`
      : routeSegments.length
        ? `/${routeSegments.join("/")}`
        : "/";

  return localizeRedirect(request, locale, routePath);
}

export const config = {
  matcher: ["/((?!api(?:/|$)|_next(?:/|$)|.*\\..*).*)"],
};
