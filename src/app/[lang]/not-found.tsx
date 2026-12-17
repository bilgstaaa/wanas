"use client";

import { ArrowRight, SearchX } from "lucide-react";
import Link from "next/link";
import { useLocale } from "@/components/locale-provider";

export default function NotFound() {
  const { t, path } = useLocale();

  return (
    <main
      className="flex min-h-screen items-center justify-center bg-[var(--bg-main)] px-5 py-12 text-[var(--text-primary)]"
    >
      <section className="w-full max-w-xl rounded-[2rem] border border-[var(--border-color)] bg-[var(--bg-card)] p-8 text-center shadow-[var(--shadow-soft)] sm:p-12">
        <span className="mx-auto mb-6 flex size-16 items-center justify-center rounded-2xl bg-[#173D35] text-[#E2C58D]">
          <SearchX aria-hidden="true" size={30} />
        </span>
        <p className="mb-3 text-sm font-semibold tracking-widest text-[var(--warning)]">
          404 | WANAS
        </p>
        <h1 className="mb-3 text-2xl font-bold sm:text-3xl">
          {t("الصفحة غير موجودة")}
        </h1>
        <p className="mx-auto mb-8 max-w-md leading-8 text-[var(--text-secondary)]">
          {t("يبدو أن الرابط غير صحيح أو أن الصفحة لم تعد متاحة.")}
        </p>
        <Link
          className="inline-flex min-h-12 items-center justify-center gap-2 rounded-xl bg-[#173D35] px-6 font-semibold text-white transition hover:bg-[#24594d] focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[#A9874E]"
          href={path("/")}
        >
          <ArrowRight aria-hidden="true" size={18} />
          {t("العودة إلى وَنَس")}
        </Link>
      </section>
    </main>
  );
}
