import { isIP } from "node:net";
import { createClient } from "@supabase/supabase-js";
import { ONBOARDING_AGE_RANGES, ONBOARDING_USERNAME_PATTERN } from "@/lib/onboarding";
import type { Database } from "@/lib/database.types";

const VISITOR_ID_PATTERN =
  /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;
const MAX_REQUEST_BYTES = 8_192;

function errorResponse(message: string, status: number) {
  return Response.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

function getClientIp(request: Request): string | null {
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp && isIP(realIp)) return realIp;

  const firstForwardedIp = request.headers
    .get("x-forwarded-for")
    ?.split(",")[0]
    ?.trim();
  return firstForwardedIp && isIP(firstForwardedIp) ? firstForwardedIp : null;
}

function getEdgeCountryCode(request: Request): string | null {
  for (const headerName of ["x-vercel-ip-country", "cf-ipcountry"]) {
    const countryCode = request.headers.get(headerName)?.trim().toUpperCase();
    if (
      countryCode &&
      /^[A-Z]{2}$/.test(countryCode) &&
      countryCode !== "XX" &&
      countryCode !== "T1"
    ) {
      return countryCode;
    }
  }
  return null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isSameOrigin(request: Request): boolean {
  const origin = request.headers.get("origin");
  if (!origin) return true;

  try {
    return new URL(origin).origin === new URL(request.url).origin;
  } catch {
    return false;
  }
}

async function readRequestBody(request: Request): Promise<string | null> {
  const reader = request.body?.getReader();
  if (!reader) return "";

  const chunks: Uint8Array[] = [];
  let totalBytes = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) break;
    totalBytes += value.byteLength;
    if (totalBytes > MAX_REQUEST_BYTES) {
      await reader.cancel();
      return null;
    }
    chunks.push(value);
  }

  const body = new Uint8Array(totalBytes);
  let offset = 0;
  for (const chunk of chunks) {
    body.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return new TextDecoder().decode(body);
}

export async function POST(request: Request) {
  if (!isSameOrigin(request)) return errorResponse("الطلب غير صالح.", 403);

  const contentType = request.headers
    .get("content-type")
    ?.split(";")[0]
    ?.trim()
    .toLowerCase();
  if (contentType !== "application/json") {
    return errorResponse("نوع محتوى الطلب غير صالح.", 415);
  }

  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
    return errorResponse("حجم الطلب أكبر من المسموح.", 413);
  }

  let requestBody: string | null;
  try {
    requestBody = await readRequestBody(request);
  } catch {
    return errorResponse("تعذّرت قراءة بيانات التهيئة.", 400);
  }
  if (requestBody === null) {
    return errorResponse("حجم الطلب أكبر من المسموح أو محتواه فارغ.", 413);
  }

  let payload: unknown;
  try {
    payload = JSON.parse(requestBody);
  } catch {
    return errorResponse("تعذّرت قراءة بيانات التهيئة.", 400);
  }
  if (!isRecord(payload)) {
    return errorResponse("بيانات التهيئة غير صالحة.", 400);
  }

  const {
    visitorId,
    gender,
    ageRange,
    showName,
    displayName,
    username,
    termsAccepted,
  } = payload;
  const normalizedDisplayName =
    typeof displayName === "string" ? displayName.trim() : null;
  const normalizedUsername =
    typeof username === "string"
      ? username.trim().replace(/^@+/, "").toLowerCase()
      : null;
  const validOptionalName =
    showName === true &&
    normalizedDisplayName !== null &&
    normalizedDisplayName.length >= 2 &&
    normalizedDisplayName.length <= 40 &&
    (normalizedUsername === null ||
      ONBOARDING_USERNAME_PATTERN.test(normalizedUsername));
  const validHiddenName =
    showName === false && displayName === null && username === null;

  if (
    typeof visitorId !== "string" ||
    !VISITOR_ID_PATTERN.test(visitorId) ||
    (gender !== "boy" && gender !== "girl") ||
    typeof ageRange !== "string" ||
    !ONBOARDING_AGE_RANGES.some((range) => range.value === ageRange) ||
    typeof showName !== "boolean" ||
    !(validOptionalName || validHiddenName) ||
    termsAccepted !== true
  ) {
    return errorResponse("بيانات التهيئة أو الموافقة على الشروط غير صالحة.", 400);
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("Visitor profile registration requires server-side Supabase credentials.");
    return errorResponse("تسجيل ملف الزائر غير مهيأ على الخادم.", 503);
  }

  try {
    const supabase = createClient<Database>(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        detectSessionInUrl: false,
        persistSession: false,
      },
    });
    const { data: saved, error } = await supabase.rpc(
      "upsert_visitor_profile",
      {
        p_visitor_id: visitorId,
        p_gender: gender,
        p_age_range: ageRange,
        p_show_name: showName,
        p_display_name: normalizedDisplayName,
        p_username: normalizedUsername,
        p_ip_address: getClientIp(request),
        p_user_agent: request.headers.get("user-agent")?.slice(0, 1000) ?? null,
      },
    );

    if (error) {
      if (error.code === "23505") {
        return errorResponse("اسم المستخدم مستخدم بالفعل.", 409);
      }
      console.error("Could not save visitor profile", error.code);
      return errorResponse("تعذّر حفظ ملف الزائر على الخادم.", 500);
    }
    if (saved !== true) {
      console.error("Visitor profile registration RPC did not confirm a save.");
      return errorResponse("تعذّر تأكيد حفظ ملف الزائر على الخادم.", 500);
    }

    const countryCode = getEdgeCountryCode(request);
    if (countryCode) {
      const { error: countryError } = await supabase
        .from("visitor_profiles")
        .update({ country_code: countryCode })
        .eq("visitor_id", visitorId);
      if (countryError) {
        console.error("Could not save visitor country", countryError.code);
      }
    }

    return Response.json(
      { saved: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error: unknown) {
    console.error(
      "Visitor profile registration failed unexpectedly.",
      error instanceof Error ? error.message : error,
    );
    return errorResponse("حدث خطأ أثناء حفظ ملف الزائر.", 500);
  }
}

export async function PATCH(request: Request) {
  if (!isSameOrigin(request)) return errorResponse("الطلب غير صالح.", 403);

  const contentType = request.headers
    .get("content-type")
    ?.split(";")[0]
    ?.trim()
    .toLowerCase();
  if (contentType !== "application/json") {
    return errorResponse("نوع محتوى الطلب غير صالح.", 415);
  }

  const contentLength = Number(request.headers.get("content-length"));
  if (Number.isFinite(contentLength) && contentLength > MAX_REQUEST_BYTES) {
    return errorResponse("حجم الطلب أكبر من المسموح.", 413);
  }

  let payload: unknown;
  try {
    const body = await readRequestBody(request);
    if (body === null) return errorResponse("حجم الطلب أكبر من المسموح.", 413);
    payload = JSON.parse(body);
  } catch {
    return errorResponse("تعذّرت قراءة بيانات البروفايل.", 400);
  }

  if (!isRecord(payload)) {
    return errorResponse("بيانات البروفايل غير صالحة.", 400);
  }

  const { visitorId, displayName, username, showName } = payload;
  const normalizedDisplayName =
    typeof displayName === "string" ? displayName.trim() : "";
  const normalizedUsername =
    typeof username === "string"
      ? username.trim().replace(/^@+/, "").toLowerCase()
      : "";

  if (
    typeof visitorId !== "string" ||
    !VISITOR_ID_PATTERN.test(visitorId) ||
    normalizedDisplayName.length < 2 ||
    normalizedDisplayName.length > 40 ||
    !ONBOARDING_USERNAME_PATTERN.test(normalizedUsername) ||
    typeof showName !== "boolean"
  ) {
    return errorResponse("اسم العرض أو اسم المستخدم غير صالح.", 400);
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("Visitor profile update requires server-side Supabase credentials.");
    return errorResponse("تحديث ملف الزائر غير مهيأ على الخادم.", 503);
  }

  try {
    const supabase = createClient<Database>(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        detectSessionInUrl: false,
        persistSession: false,
      },
    });
    const { data: updated, error } = await supabase.rpc(
      "update_visitor_profile_display",
      {
        p_visitor_id: visitorId,
        p_display_name: normalizedDisplayName,
        p_username: normalizedUsername,
        p_show_name: showName,
      },
    );

    if (error) {
      if (error.code === "23505") {
        return errorResponse("اسم المستخدم مستخدم بالفعل.", 409);
      }
      console.error("Could not update visitor profile", error.code);
      return errorResponse("تعذّر تحديث ملف الزائر على الخادم.", 500);
    }
    if (!updated) return errorResponse("ملف الزائر غير موجود.", 404);

    const countryCode = getEdgeCountryCode(request);
    if (countryCode) {
      const { error: countryError } = await supabase
        .from("visitor_profiles")
        .update({ country_code: countryCode })
        .eq("visitor_id", visitorId);
      if (countryError) {
        console.error("Could not update visitor country", countryError.code);
        return errorResponse("تعذّر تحديث بلد ملف الزائر على الخادم.", 500);
      }
    }

    return Response.json(
      { saved: true },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch {
    console.error("Visitor profile update failed unexpectedly.");
    return errorResponse("حدث خطأ أثناء تحديث ملف الزائر.", 500);
  }
}
