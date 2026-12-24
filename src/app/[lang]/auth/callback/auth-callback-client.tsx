"use client";

import { useEffect, useRef, useState } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { LoaderCircle, ShieldCheck } from "lucide-react";
import type { Session } from "@supabase/supabase-js";
import { useLocale } from "@/components/locale-provider";
import { getSupabaseClient } from "@/lib/supabase";
import styles from "./auth-callback.module.css";

type AuthenticationResult = {
  session: Session | null;
  authError: unknown;
};

type AuthenticationAttempt = {
  key: string;
  promise: Promise<AuthenticationResult>;
};

function getSafeReturnPath(
  value: string | null,
  fallback: string,
): string {
  if (
    !value ||
    !value.startsWith("/") ||
    value.startsWith("//") ||
    value.includes("\\")
  ) {
    return fallback;
  }

  const destination = new URL(value, window.location.origin);
  const destinationPath = destination.pathname.replace(/\/+$/, "");
  if (
    destination.origin !== window.location.origin ||
    destinationPath.endsWith("/auth/callback")
  ) {
    return fallback;
  }

  return `${destination.pathname}${destination.search}${destination.hash}`;
}

function getHashTokens() {
  const fragment = new URLSearchParams(window.location.hash.slice(1));
  return {
    accessToken: fragment.get("access_token"),
    refreshToken: fragment.get("refresh_token"),
  };
}

export default function AuthCallbackClient() {
  const { path, t } = useLocale();
  const router = useRouter();
  const searchParams = useSearchParams();
  const code = searchParams.get("code");
  const next = searchParams.get("next");
  const callbackError =
    searchParams.get("error") ?? searchParams.get("error_description");
  const [message, setMessage] = useState<string | null>(null);
  const authenticationAttempt = useRef<AuthenticationAttempt | null>(null);
  const callbackErrorMessage = callbackError
    ? callbackError === "access_denied"
      ? "أُلغيت عملية تسجيل الدخول. يمكنك المحاولة مجددًا."
      : "تعذّر إكمال تسجيل الدخول. حاول مجددًا أو ارجع إلى وَنَس."
    : null;
  const displayedMessage = callbackErrorMessage ?? message;

  useEffect(() => {
    if (callbackError) return;

    let active = true;
    const nextPath = getSafeReturnPath(next, path("/"));
    const attemptKey = JSON.stringify([code, window.location.hash]);
    if (
      !authenticationAttempt.current ||
      authenticationAttempt.current.key !== attemptKey
    ) {
      authenticationAttempt.current = {
        key: attemptKey,
        promise: (async () => {
          const client = getSupabaseClient();
          let session: Session | null = null;
          let authError: unknown = null;

          if (code) {
            const { data, error } =
              await client.auth.exchangeCodeForSession(code);
            if (error) {
              authError = error;
            } else {
              session = data.session;
            }
          } else {
            const { accessToken, refreshToken } = getHashTokens();
            if (accessToken && refreshToken) {
              const { data, error } = await client.auth.setSession({
                access_token: accessToken,
                refresh_token: refreshToken,
              });
              if (error) {
                authError = error;
              } else {
                session = data.session;
              }
            }
          }

          if (!session) {
            const { data, error } = await client.auth.getSession();
            if (error) {
              authError ??= error;
            } else {
              session = data.session;
            }
          }

          return { session, authError };
        })(),
      };
    }

    const attempt = authenticationAttempt.current;
    if (!attempt) return;

    void attempt.promise
      .then(({ session, authError }) => {
        if (!active) return;
        if (session && !authError) {
          router.replace(nextPath);
        } else {
          setMessage(
            "تعذّر إكمال تسجيل الدخول. حاول مجددًا أو ارجع إلى وَنَس.",
          );
        }
      })
      .catch(() => {
        if (active) {
          setMessage(
            "تعذّر إكمال تسجيل الدخول. حاول مجددًا أو ارجع إلى وَنَس.",
          );
        }
      });

    return () => {
      active = false;
    };
  }, [callbackError, code, next, path, router]);

  return (
    <main className={styles.page} aria-live="polite">
      <section className={styles.card}>
        {displayedMessage ? (
          <>
            <span className={styles.errorIcon}>
              <ShieldCheck size={24} aria-hidden="true" />
            </span>
            <h1>{t("تعذّر إكمال تسجيل الدخول.")}</h1>
            <p>{t(displayedMessage)}</p>
            <button type="button" onClick={() => router.replace(path("/"))}>
              {t("العودة إلى وَنَس")}
            </button>
          </>
        ) : (
          <>
            <LoaderCircle
              className={styles.spinner}
              size={28}
              aria-hidden="true"
            />
            <h1>{t("جارٍ إكمال تسجيل الدخول بأمان...")}</h1>
          </>
        )}
      </section>
    </main>
  );
}
