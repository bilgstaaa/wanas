import { createClient } from "@supabase/supabase-js";
import { randomUUID } from "node:crypto";
import nodemailer from "nodemailer";
import {
  encryptPendingSession,
  generateOtp,
  hashOtp,
} from "@/lib/admin-two-factor";

const MAX_REQUEST_BYTES = 4096;

type SmtpFailureDiagnostic = {
  stage: "smtp";
  operation: string;
  name: string;
  code: string;
  responseCode: number | null;
  command: string | null;
  host: string;
  port: number;
  secure: boolean;
  message: string;
};

type RequestFailureDiagnostic = {
  stage: string;
  operation: string;
  name: string;
  code: string | null;
  message: string;
};

function errorResponse(
  message: string,
  status = 400,
  diagnostic?: SmtpFailureDiagnostic | RequestFailureDiagnostic,
) {
  const responseBody: {
    error: string;
    diagnostic?: SmtpFailureDiagnostic | RequestFailureDiagnostic;
  } = { error: message };
  if (process.env.NODE_ENV === "development" && diagnostic) {
    responseBody.diagnostic = diagnostic;
  }
  return Response.json(
    responseBody,
    { status, headers: { "Cache-Control": "no-store" } },
  );
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function logRequestFailure(message: string, details?: unknown) {
  if (process.env.NODE_ENV === "development") {
    console.error(message, details);
  } else {
    console.error(message);
  }
}

function redactSensitiveValues(message: string, sensitiveValues: string[]) {
  return sensitiveValues.reduce(
    (safeMessage, value) =>
      value ? safeMessage.split(value).join("[redacted]") : safeMessage,
    message,
  );
}

function getRequestFailureDiagnostic(
  stage: string,
  operation: string,
  error: unknown,
  sensitiveValues: string[],
): RequestFailureDiagnostic {
  const errorRecord = isRecord(error) ? error : {};
  const message =
    error instanceof Error
      ? error.message
      : typeof errorRecord.message === "string"
        ? errorRecord.message
        : String(error);

  return {
    stage,
    operation,
    name:
      error instanceof Error
        ? error.name
        : typeof errorRecord.name === "string"
          ? errorRecord.name
          : "UnknownError",
    code: typeof errorRecord.code === "string" ? errorRecord.code : null,
    message: redactSensitiveValues(message, sensitiveValues),
  };
}

function getSmtpFailureDetails(
  error: unknown,
  smtpHost: string,
  smtpPort: number,
  secure: boolean,
  operation: string,
  sensitiveValues: string[],
) {
  const errorRecord = isRecord(error) ? error : {};
  const rawMessage =
    error instanceof Error
      ? error.message
      : typeof errorRecord.message === "string"
        ? errorRecord.message
        : String(error);

  return {
    stage: "smtp" as const,
    operation,
    name:
      error instanceof Error
        ? error.name
        : typeof errorRecord.name === "string"
          ? errorRecord.name
          : "UnknownError",
    code:
      typeof errorRecord.code === "string"
        ? errorRecord.code
        : error instanceof Error
          ? error.name
          : "UNKNOWN",
    responseCode:
      typeof errorRecord.responseCode === "number"
        ? errorRecord.responseCode
        : null,
    command:
      typeof errorRecord.command === "string"
        ? errorRecord.command
        : null,
    host: smtpHost,
    port: smtpPort,
    secure,
    message: redactSensitiveValues(rawMessage, sensitiveValues),
  };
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
    return errorResponse("بيانات تسجيل الدخول غير صالحة.");
  }
  if (
    !isRecord(body) ||
    typeof body.email !== "string" ||
    typeof body.password !== "string"
  ) {
    return errorResponse("بيانات تسجيل الدخول غير صالحة.");
  }

  const email = body.email.trim().toLowerCase();
  const password = body.password;
  if (
    email.length > 254 ||
    password.length < 1 ||
    password.length > 1024 ||
    !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)
  ) {
    return errorResponse("بيانات تسجيل الدخول غير صالحة.");
  }

  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const anonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();
  const serviceRoleKey = process.env.SUPABASE_SERVICE_ROLE_KEY?.trim();
  if (!supabaseUrl || !anonKey || !serviceRoleKey) {
    const missingVariables = [
      !supabaseUrl && "NEXT_PUBLIC_SUPABASE_URL",
      !anonKey && "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      !serviceRoleKey && "SUPABASE_SERVICE_ROLE_KEY",
    ].filter(Boolean);
    logRequestFailure(
      "Admin 2FA request is missing Supabase configuration.",
      { missingVariables },
    );
    return errorResponse("خدمة التحقق غير مهيأة حاليًا.", 503);
  }

  let stage = "supabase_auth";
  let operation = "create_credential_client";
  const sensitiveValues = [email, password, anonKey, serviceRoleKey];
  const failUnexpectedly = (message: string, error: unknown) => {
    const diagnostic = getRequestFailureDiagnostic(
      stage,
      operation,
      error,
      sensitiveValues,
    );
    logRequestFailure("Admin 2FA request failed.", diagnostic);
    return errorResponse(message, 500, diagnostic);
  };

  try {
    stage = "supabase_auth";
    operation = "create_credential_client";
    const credentialClient = createClient(supabaseUrl, anonKey, {
      auth: {
        autoRefreshToken: false,
        detectSessionInUrl: false,
        persistSession: false,
      },
    });
    operation = "sign_in_with_password";
    const { data: authData, error: authError } =
      await credentialClient.auth.signInWithPassword({ email, password });
    if (authError || !authData.session || !authData.user) {
      if (authError) {
        logRequestFailure("Supabase rejected admin 2FA credentials.", {
          ...getRequestFailureDiagnostic(
            stage,
            operation,
            authError,
            sensitiveValues,
          ),
          status: authError.status,
        });
      }
      return errorResponse(
        "تعذّر تسجيل الدخول. تحقق من البريد الإلكتروني وكلمة المرور.",
        401,
      );
    }
    sensitiveValues.push(
      authData.session.access_token,
      authData.session.refresh_token,
    );

    stage = "admin_authorization";
    operation = "create_service_client";
    const serviceClient = createClient(supabaseUrl, serviceRoleKey, {
      auth: {
        autoRefreshToken: false,
        detectSessionInUrl: false,
        persistSession: false,
      },
    });
    operation = "lookup_admin_user";
    const { data: admin, error: adminError } = await serviceClient
      .from("admin_users")
      .select("email,role,is_active")
      .eq("user_id", authData.user.id)
      .maybeSingle();

    if (adminError) {
      return failUnexpectedly("تعذّر التحقق من حساب المشرف.", adminError);
    }
    const validAdminRole =
      admin?.role === "super_admin" || admin?.role === "moderator";
    if (
      !admin ||
      !admin.is_active ||
      !validAdminRole ||
      admin.email.trim().toLowerCase() !== email
    ) {
      logRequestFailure("Admin account is not authorized for 2FA.", {
        found: Boolean(admin),
        active: admin?.is_active ?? false,
        validRole: validAdminRole,
        emailMatches: admin?.email.trim().toLowerCase() === email,
      });
      return errorResponse("هذا الحساب ليس مشرفًا مفعّلًا.", 403);
    }

    const now = new Date();
    const expiresAt = new Date(now.getTime() + 5 * 60 * 1000);
    const resendAvailableAt = new Date(now.getTime() + 60 * 1000);
    const otp = generateOtp();
    sensitiveValues.push(otp);
    const challengeId = randomUUID();
    stage = "challenge_setup";
    operation = "encrypt_pending_session";
    const pendingSessionCiphertext = encryptPendingSession({
      accessToken: authData.session.access_token,
      refreshToken: authData.session.refresh_token,
    });

    stage = "challenge_cleanup";
    operation = "delete_previous_challenges";
    const { error: deleteError } = await serviceClient
      .from("admin_2fa_challenges")
      .delete()
      .eq("user_id", authData.user.id)
      .is("consumed_at", null);
    if (deleteError) {
      return failUnexpectedly(
        "تعذّر إنشاء طلب التحقق بخطوتين.",
        deleteError,
      );
    }

    stage = "challenge_creation";
    operation = "insert_otp_challenge";
    const { error: challengeError } = await serviceClient
      .from("admin_2fa_challenges")
      .insert({
        id: challengeId,
        user_id: authData.user.id,
        email,
        otp_hash: hashOtp(otp),
        pending_session_ciphertext: pendingSessionCiphertext,
        expires_at: expiresAt.toISOString(),
        resend_available_at: resendAvailableAt.toISOString(),
        attempts_remaining: 5,
      });
    if (challengeError) {
      return failUnexpectedly(
        "تعذّر إنشاء طلب التحقق بخطوتين.",
        challengeError,
      );
    }

    stage = "smtp_configuration";
    operation = "read_smtp_environment";
    const smtpHost = process.env.SMTP_HOST?.trim();
    const smtpPortValue = process.env.SMTP_PORT?.trim();
    const smtpPort = Number(smtpPortValue);
    const smtpUser = process.env.SMTP_USER?.trim();
    const smtpPass = process.env.SMTP_PASS;
    const smtpSecure = smtpPort === 465;
    if (
      !smtpHost ||
      !smtpPortValue ||
      !/^\d+$/.test(smtpPortValue) ||
      (smtpPort !== 465 && smtpPort !== 587) ||
      !smtpUser ||
      !smtpPass?.trim()
    ) {
      const missingVariables = [
        !smtpHost && "SMTP_HOST",
        (!smtpPortValue ||
          !/^\d+$/.test(smtpPortValue) ||
          (smtpPort !== 465 && smtpPort !== 587)) &&
          "SMTP_PORT (expected 465 or 587)",
        !smtpUser && "SMTP_USER",
        !smtpPass?.trim() && "SMTP_PASS",
      ].filter(Boolean);
      const diagnostic: SmtpFailureDiagnostic = {
        stage: "smtp",
        operation: "validateConfiguration",
        name: "SMTPConfigurationError",
        code: "SMTP_CONFIG",
        responseCode: null,
        command: null,
        host: smtpHost ?? "",
        port: Number.isFinite(smtpPort) ? smtpPort : 0,
        secure: smtpSecure,
        message: `Missing or invalid SMTP setting(s): ${missingVariables.join(", ")}`,
      };
      logRequestFailure(
        "Zoho SMTP configuration is incomplete.",
        diagnostic,
      );
      return errorResponse("خدمة البريد غير مهيأة حاليًا.", 503, diagnostic);
    }

    sensitiveValues.push(smtpPass);
    stage = "smtp";
    operation = "createTransport";
    try {
      const transporter = nodemailer.createTransport({
        host: smtpHost,
        port: smtpPort,
        secure: smtpSecure,
        requireTLS: smtpPort === 587,
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 20_000,
        tls: { minVersion: "TLSv1.2" },
        auth: { user: smtpUser, pass: smtpPass },
      });
      operation = "sendMail";
      await transporter.sendMail({
        from: `"WANAS Support" <${smtpUser}>`,
        to: email,
        subject: "رمز التحقق من تسجيل دخول لوحة إدارة WANAS",
        text: `رمز التحقق الخاص بك هو ${otp}. صالح لمدة 5 دقائق ولا تشاركه مع أحد.`,
        html: `
          <div style="margin:0;padding:32px 16px;background:#eef3f0;font-family:Tahoma,Arial,sans-serif" dir="rtl">
            <div style="max-width:520px;margin:auto;border-radius:20px;overflow:hidden;background:#fff;border:1px solid #dde7e1">
              <div style="padding:26px 28px;background:#173d35;color:#f5f0e6">
                <div style="color:#e2c58d;font-size:13px;font-weight:700">وَنَس | WANAS</div>
                <h1 style="margin:10px 0 0;font-size:22px">رمز التحقق للدخول إلى لوحة الإدارة</h1>
              </div>
              <div style="padding:28px;text-align:center">
                <p style="margin:0 0 18px;color:#59665e;font-size:15px;line-height:1.8">استخدم رمز التحقق التالي لإكمال تسجيل دخول المشرف.</p>
                <div style="direction:ltr;letter-spacing:10px;font-size:32px;font-weight:700;color:#173d35;background:#f5f0e6;border:1px solid #e2c58d;border-radius:14px;padding:18px 10px">${otp}</div>
                <p style="margin:18px 0 0;color:#748078;font-size:13px">صالح لمدة 5 دقائق ولا تشاركه مع أحد.</p>
              </div>
            </div>
          </div>
        `,
      });
    } catch (error) {
      const smtpFailure = getSmtpFailureDetails(
        error,
        smtpHost,
        smtpPort,
        smtpSecure,
        operation,
        sensitiveValues,
      );
      logRequestFailure("Zoho SMTP failed to send the admin 2FA email.", {
        ...smtpFailure,
        connectionTimeout: 10_000,
        greetingTimeout: 10_000,
        socketTimeout: 20_000,
      });
      const message =
        process.env.NODE_ENV === "development"
          ? `فشل إرسال OTP عبر SMTP (${smtpFailure.code}) إلى ${smtpHost}:${smtpPort}: ${smtpFailure.message}`
          : "تعذّر إرسال رمز التحقق حاليًا.";
      return errorResponse(message, 502, smtpFailure);
    }

    return Response.json(
      { challengeId, resendAvailableIn: 60 },
      { headers: { "Cache-Control": "no-store" } },
    );
  } catch (error) {
    return failUnexpectedly("تعذّر إرسال رمز التحقق حاليًا.", error);
  }
}
