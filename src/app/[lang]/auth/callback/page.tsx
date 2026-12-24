import { Suspense } from "react";
import { LoaderCircle } from "lucide-react";
import AuthCallbackClient from "./auth-callback-client";
import styles from "./auth-callback.module.css";

function AuthCallbackFallback() {
  return (
    <main className={styles.page} aria-live="polite">
      <section className={styles.card}>
        <LoaderCircle
          className={styles.spinner}
          size={28}
          aria-hidden="true"
        />
        <h1>جارٍ إكمال تسجيل الدخول بأمان...</h1>
      </section>
    </main>
  );
}

export default function AuthCallbackPage() {
  return (
    <Suspense fallback={<AuthCallbackFallback />}>
      <AuthCallbackClient />
    </Suspense>
  );
}
