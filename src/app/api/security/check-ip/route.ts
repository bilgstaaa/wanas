import { isIP } from "node:net";
import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

function getClientIp(request: Request) {
  const realIp = request.headers.get("x-real-ip")?.trim();
  if (realIp && isIP(realIp)) return realIp;

  const forwardedFor = request.headers.get("x-forwarded-for");
  const firstForwardedIp = forwardedFor?.split(",")[0]?.trim();
  if (firstForwardedIp && isIP(firstForwardedIp)) return firstForwardedIp;

  return null;
}

function errorResponse(message: string, status: number) {
  return Response.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

export async function POST(request: Request) {
  const authorization = request.headers.get("authorization");
  const accessToken = authorization?.match(/^Bearer\s+(\S+)$/i)?.[1];
  if (!accessToken) {
    return errorResponse("يلزم تسجيل الدخول للتحقق من عنوان IP.", 401);
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceRoleKey) {
    console.error("IP security check requires Supabase URL and service role key.");
    return errorResponse("خدمة التحقق من عنوان IP غير مهيأة على الخادم.", 503);
  }

  const ipAddress = getClientIp(request);
  if (!ipAddress) {
    return errorResponse("تعذّر تحديد عنوان IP موثوق لهذا الاتصال.", 400);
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

    const { error: sessionError } = await supabase
      .from("user_sessions_ip")
      .upsert(
        {
          user_id: user.id,
          ip_address: ipAddress,
          user_agent: request.headers.get("user-agent")?.slice(0, 1000) ?? null,
          last_activity_at: new Date().toISOString(),
        },
        { onConflict: "user_id" },
      );

    if (sessionError) {
      console.error("Could not save the user's IP session", sessionError);
      return errorResponse("تعذّر تسجيل جلسة الاتصال للتحقق من الحظر.", 500);
    }

    const { data: ban, error: banLookupError } = await supabase
      .from("banned_ips")
      .select("reason, expires_at")
      .eq("ip_address", ipAddress)
      .maybeSingle();

    if (banLookupError) {
      console.error("Could not check the IP ban list", banLookupError);
      return errorResponse("تعذّر التحقق من قائمة عناوين IP المحظورة.", 500);
    }

    if (ban && (!ban.expires_at || Date.parse(ban.expires_at) > Date.now())) {
      return Response.json(
        {
          banned: true,
          reason: ban.reason,
          expiresAt: ban.expires_at,
        },
        { status: 403, headers: { "Cache-Control": "no-store" } },
      );
    }

    return Response.json(
      { banned: false },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("IP security check failed unexpectedly", error);
    return errorResponse("حدث خطأ أثناء التحقق من عنوان IP.", 500);
  }
}
