import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

const MAX_REQUEST_BYTES = 512;

function errorResponse(message: string, status: number) {
  return Response.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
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
  const authorization = request.headers.get("authorization");
  const accessToken = authorization?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!accessToken) {
    return errorResponse("يلزم تسجيل الدخول لتنظيف الرسائل.", 401);
  }

  const contentType = request.headers
    .get("content-type")
    ?.split(";")[0]
    ?.trim()
    .toLowerCase();
  if (contentType !== "application/json") {
    return errorResponse("نوع محتوى طلب تنظيف الرسائل غير صالح.", 415);
  }

  const contentLengthHeader = request.headers.get("content-length");
  if (contentLengthHeader !== null) {
    const contentLength = Number(contentLengthHeader);
    if (!Number.isSafeInteger(contentLength) || contentLength < 0) {
      return errorResponse("حجم طلب تنظيف الرسائل غير صالح.", 400);
    }
    if (contentLength > MAX_REQUEST_BYTES) {
      return errorResponse("حجم طلب تنظيف الرسائل أكبر من المسموح.", 413);
    }
  }

  let requestBody: string | null;
  try {
    requestBody = await readRequestBody(request);
  } catch {
    return errorResponse("تعذّرت قراءة طلب تنظيف الرسائل.", 400);
  }
  if (requestBody === null) {
    return errorResponse("حجم طلب تنظيف الرسائل أكبر من المسموح.", 413);
  }

  let body: unknown;
  try {
    body = JSON.parse(requestBody);
  } catch {
    return errorResponse("بيانات طلب تنظيف الرسائل غير صالحة.", 400);
  }

  if (!isRecord(body) || !("mode" in body)) {
    return errorResponse("بيانات طلب تنظيف الرسائل غير صالحة.", 400);
  }
  if (Object.keys(body).some((key) => key !== "mode" && key !== "confirm")) {
    return errorResponse("بيانات طلب تنظيف الرسائل غير صالحة.", 400);
  }

  const mode = body.mode;
  if (mode !== "expired" && mode !== "all") {
    return errorResponse("نوع تنظيف الرسائل غير صالح.", 400);
  }
  if (mode === "all" && (!("confirm" in body) || body.confirm !== true)) {
    return errorResponse("يلزم تأكيد مسح جميع الرسائل.", 400);
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("Message cleanup requires Supabase URL and service role key.");
    return errorResponse("خدمة تنظيف الرسائل غير مهيأة على الخادم.", 503);
  }

  try {
    const supabase = createClient<Database>(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        detectSessionInUrl: false,
        persistSession: false,
      },
    });

    const {
      data: { user },
      error: authenticationError,
    } = await supabase.auth.getUser(accessToken);

    if (authenticationError || !user) {
      return errorResponse("جلسة المستخدم غير صالحة؛ سجّل الدخول مجددًا.", 401);
    }

    const { data: admin, error: adminError } = await supabase
      .from("admin_users")
      .select("role,can_manage_settings,is_active")
      .eq("user_id", user.id)
      .maybeSingle();

    if (adminError) {
      console.error("Could not verify admin permissions for message cleanup", adminError);
      return errorResponse("تعذّر التحقق من صلاحيات الأدمن.", 500);
    }
    if (
      !admin?.is_active ||
      (admin.role !== "super_admin" && !admin.can_manage_settings)
    ) {
      return errorResponse("غير مصرح لك بتنظيف الرسائل.", 403);
    }
    if (mode === "all" && admin.role !== "super_admin") {
      return errorResponse("مسح جميع الرسائل متاح للمشرف الأعلى فقط.", 403);
    }

    const functionName =
      mode === "expired"
        ? "cleanup_expired_messages"
        : "admin_purge_all_messages";
    const { data: deletedCount, error: cleanupError } = await supabase.rpc(
      functionName,
      {},
    );

    if (cleanupError) {
      console.error("Supabase message cleanup failed", cleanupError);
      return errorResponse(
        "تعذّر تنفيذ تنظيف الرسائل. تحقق من جاهزية خدمة قاعدة البيانات على الخادم.",
        500,
      );
    }
    if (
      typeof deletedCount !== "number" ||
      !Number.isSafeInteger(deletedCount) ||
      deletedCount < 0
    ) {
      console.error("Supabase returned an invalid message cleanup count.");
      return errorResponse("أعاد تنظيف الرسائل عددًا غير صالح.", 500);
    }

    return Response.json(
      { deletedCount, mode },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Message cleanup request failed unexpectedly", error);
    return errorResponse("حدث خطأ أثناء تنظيف الرسائل.", 500);
  }
}
