import { createClient } from "@supabase/supabase-js";
import nodemailer from "nodemailer";
import { generateOtp, hashOtp } from "@/lib/admin-two-factor";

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
    return errorResponse("بيانات طلب إعادة الإرسال غير صالحة.");
  }
  if (!isRecord(body) || typeof body.challengeId !== "string") {
    return errorResponse("بيانات طلب إعادة الإرسال غير صالحة.");
  }

  const challengeId = body.challengeId.trim();
  if (
    !/^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i.test(
      challengeId,
    )
  ) {
    return errorResponse("طلب التحقق غير صالح.");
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
      .select("id,email,resend_available_at,expires_at,consumed_at")
      .eq("id", challengeId)
      .is("consumed_at", null)
      .maybeSingle();
    if (lookupError) {
      console.error("Could not look up admin 2FA resend", lookupError);
      return errorResponse("تعذّر إعادة إرسال رمز التحقق.", 500);
    }
    if (!challenge) {
      return errorResponse("انتهت جلسة التحقق. ارجع وعدّل بيانات الدخول.", 410);
    }

    const now = Date.now();
    const resendAvailableAt = Date.parse(challenge.resend_available_at);
    if (Number.isFinite(resendAvailableAt) && resendAvailableAt > now) {
      return errorResponse(
        "انتظر قبل طلب رمز جديد.",
        429,
      );
    }

    const otp = generateOtp();
    const expiresAt = new Date(now + 5 * 60 * 1000);
    const nextResendAt = new Date(now + 60 * 1000);
    const { error: updateError } = await serviceClient
      .from("admin_2fa_challenges")
      .update({
        otp_hash: hashOtp(otp),
        expires_at: expiresAt.toISOString(),
        resend_available_at: nextResendAt.toISOString(),
        attempts_remaining: 5,
        updated_at: new Date().toISOString(),
      })
      .eq("id", challengeId);
    if (updateError) {
      console.error("Could not update admin 2FA resend", updateError);
      return errorResponse("تعذّر إنشاء رمز جديد.", 500);
    }

    const smtpHost = process.env.SMTP_HOST?.trim();
    const smtpPort = Number(process.env.SMTP_PORT);
    const smtpUser = process.env.SMTP_USER?.trim();
    const smtpPass = process.env.SMTP_PASS;
    if (!smtpHost || !Number.isInteger(smtpPort) || !smtpUser || !smtpPass) {
      return errorResponse("خدمة البريد غير مهيأة حاليًا.", 503);
    }

    const transporter = nodemailer.createTransport({
      host: smtpHost,
      port: smtpPort,
      secure: smtpPort === 465,
      auth: { user: smtpUser, pass: smtpPass },
    });
    await transporter.sendMail({
      from: `"WANAS Support" <${smtpUser}>`,
      to: challenge.email,
      subject: "رمز تحقق جديد للدخول إلى لوحة إدارة WANAS",
      text: `رمز التحقق الجديد هو ${otp}. صالح لمدة 5 دقائق ولا تشاركه مع أحد.`,
      html: `
        <div style="margin:0;padding:32px 16px;background:#eef3f0;font-family:Tahoma,Arial,sans-serif" dir="rtl">
          <div style="max-width:520px;margin:auto;border-radius:20px;overflow:hidden;background:#fff;border:1px solid #dde7e1">
            <div style="padding:26px 28px;background:#173d35;color:#f5f0e6">
              <div style="color:#e2c58d;font-size:13px;font-weight:700">وَنَس | WANAS</div>
              <h1 style="margin:10px 0 0;font-size:22px">رمز تحقق جديد للدخول إلى لوحة الإدارة</h1>
            </div>
            <div style="padding:28px;text-align:center">
              <p style="margin:0 0 18px;color:#59665e;font-size:15px;line-height:1.8">تم إنشاء رمز تحقق جديد لحساب المشرف.</p>
              <div style="direction:ltr;letter-spacing:10px;font-size:32px;font-weight:700;color:#173d35;background:#f5f0e6;border:1px solid #e2c58d;border-radius:14px;padding:18px 10px">${otp}</div>
              <p style="margin:18px 0 0;color:#748078;font-size:13px">صالح لمدة 5 دقائق ولا تشاركه مع أحد.</p>
            </div>
          </div>
        </div>
      `,
    });

    return Response.json(
      { resendAvailableIn: 60 },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    console.error("Admin 2FA resend failed unexpectedly", error);
    return errorResponse("تعذّر إعادة إرسال رمز التحقق حاليًا.", 500);
  }
}
