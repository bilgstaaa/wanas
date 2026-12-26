import { createClient } from "@supabase/supabase-js";
import {
  decryptPendingSession,
  hashOtp,
} from "@/lib/admin-two-factor";

const MAX_REQUEST_BYTES = 2048;

function errorResponse(message: string, status = 400) {
  return Response.json(
    { error: message },
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

export async function POST(request: Request) {
  if (
    request.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() !==
    "application/json"
  ) {
    return errorResponse("نوع البيانات غير صالح.", 415);
  }

  const contentLength = request.headers.get("content-length");
  if (contentLength !== null) {
    const length = Number(contentLength);
    if (!Number.isSafeInteger(length) || length > MAX_REQUEST_BYTES) {
      return errorResponse("حجم البيانات أكبر من المسموح.", 413);
    }
  }

  let body: unknown;
  try {
    body = await request.json();
  } catch {
    return errorResponse("بيانات التحقق غير صالحة.");
  }
  if (
    !isRecord(body) ||
    typeof body.challengeId !== "string" ||
    typeof body.otp !== "string"
  ) {
    return errorResponse("بيانات التحقق غير صالحة.");
  }

  const challengeId = body.challengeId.trim();
  const otp = body.otp.trim();
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      challengeId,
    ) ||
    !/^\d{6}$/.test(otp)
  ) {
    return errorResponse("رمز التحقق يجب أن يتكون من 6 أرقام.");
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !serviceRoleKey) {
    return errorResponse("خدمة التحقق غير مهيأة حاليًا.", 503);
  }

  try {
    const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        detectSessionInUrl: false,
        persistSession: false,
      },
    });
    const { data: challenge, error: lookupError } = await serviceClient
      .from("admin_2fa_challenges")
      .select(
        "id,user_id,email,otp_hash,pending_session_ciphertext,expires_at,attempts_remaining,consumed_at",
      )
      .eq("id", challengeId)
      .is("consumed_at", null)
      .maybeSingle();

    if (lookupError) {
      console.error("Could not look up admin 2FA challenge", lookupError);
      return errorResponse("تعذّر التحقق من رمز الدخول.", 500);
    }
    if (!challenge) {
      return errorResponse("رمز التحقق غير صالح أو تم استخدامه بالفعل.", 410);
    }
    if (Date.parse(challenge.expires_at) <= Date.now()) {
      await serviceClient
        .from("admin_2fa_challenges")
        .update({ consumed_at: new Date().toISOString() })
        .eq("id", challengeId);
      return errorResponse("انتهت صلاحية رمز التحقق. اطلب رمزًا جديدًا.", 410);
    }
    if (challenge.attempts_remaining <= 0) {
      await serviceClient
        .from("admin_2fa_challenges")
        .update({ consumed_at: new Date().toISOString() })
        .eq("id", challengeId);
      return errorResponse("تجاوزت عدد المحاولات المسموح. اطلب رمزًا جديدًا.", 429);
    }

    if (challenge.otp_hash !== hashOtp(otp)) {
      const nextAttempts = challenge.attempts_remaining - 1;
      await serviceClient
        .from("admin_2fa_challenges")
        .update({
          attempts_remaining: nextAttempts,
          consumed_at:
            nextAttempts === 0 ? new Date().toISOString() : null,
        })
        .eq("id", challengeId);
      return errorResponse(
        nextAttempts === 0
          ? "تجاوزت عدد المحاولات المسموح. اطلب رمزًا جديدًا."
          : `رمز التحقق غير صحيح. تبقى ${nextAttempts} محاولات.`,
        nextAttempts === 0 ? 429 : 401,
      );
    }

    await serviceClient
      .from("admin_2fa_challenges")
      .update({ consumed_at: new Date().toISOString() })
      .eq("id", challengeId);

    const pendingSession = decryptPendingSession(
      challenge.pending_session_ciphertext,
    );
    const {
      data: { user },
      error: authenticationError,
    } = await serviceClient.auth.getUser(pendingSession.accessToken);
    if (authenticationError || !user || user.id !== challenge.user_id) {
      return errorResponse("انتهت جلسة التحقق. سجّل الدخول مجددًا.", 401);
    }

    const { data: admin, error: adminError } = await serviceClient
      .from("admin_users")
      .select("email,is_active")
      .eq("user_id", user.id)
      .maybeSingle();
    if (
      adminError ||
      !admin?.is_active ||
      admin.email.trim().toLowerCase() !== challenge.email.trim().toLowerCase()
    ) {
      return errorResponse("الحساب غير مصرح له بالدخول إلى لوحة الإدارة.", 403);
    }

    return Response.json(
      {
        accessToken: pendingSession.accessToken,
        refreshToken: pendingSession.refreshToken,
      },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Admin 2FA verification failed unexpectedly", error);
    return errorResponse("تعذّر التحقق من رمز الدخول حاليًا.", 500);
  }
}
