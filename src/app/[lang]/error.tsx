"use client";

import { useEffect } from "react";
import { Home, RefreshCw, ShieldAlert } from "lucide-react";
import Link from "next/link";
import { useLocale } from "@/components/locale-provider";

type AppErrorProps = {
  error: Error & { digest?: string };
  retry: () => void;
};

export default function AppError({ error, retry }: AppErrorProps) {
  const { t, path } = useLocale();

  useEffect(() => {
    console.error("Unexpected application error", error.digest ?? "unknown");
  }, [error]);

  return (
    <main
      className="flex min-h-screen items-center justify-center bg-[var(--bg-main)] px-5 py-12 text-[var(--text-primary)]"
    >
      <section
        className="w-full max-w-xl rounded-[2rem] border border-[var(--border-color)] bg-[var(--bg-card)] p-8 text-center shadow-[var(--shadow-soft)] sm:p-12"
        role="alert"
      >
        <span className="mx-auto mb-6 flex size-16 items-center justify-center rounded-2xl bg-[#173D35] text-[#E2C58D]">
          <ShieldAlert aria-hidden="true" size={30} />
        </span>
        <p className="mb-3 text-sm font-semibold tracking-widest text-[var(--warning)]">
          WANAS
        </p>
        <h1 className="mb-3 text-2xl font-bold sm:text-3xl">
          {t("حدث خطأ غير متوقع")}
        </h1>
        <p className="mx-auto mb-8 max-w-md leading-8 text-[var(--text-secondary)]">
          {t("لم نتمكن من إكمال طلبك الآن. يمكنك إعادة المحاولة أو العودة إلى الصفحة الرئيسية.")}
        </p>
        <div className="flex flex-col justify-center gap-3 sm:flex-row">
          <button
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#173D35] px-6 font-semibold text-white transition hover:bg-[#24594d] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A9874E]"
            onClick={retry}
            type="button"
          >
            <RefreshCw aria-hidden="true" size={18} />
            {t("إعادة المحاولة")}
          </button>
          <Link
            className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl border border-[var(--border-color)] px-6 font-semibold text-[var(--text-primary)] transition hover:bg-[var(--bg-surface)] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A9874E]"
            href={path("/")}
          >
            <Home aria-hidden="true" size={18} />
            {t("العودة للرئيسية")}
          </Link>
        </div>
      </section>
    </main>
  );
}
