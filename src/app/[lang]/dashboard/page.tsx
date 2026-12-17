import type { Metadata } from "next";
import DashboardClient from "@/app/dashboard/dashboard-client";
import { isLocale, type Locale } from "@/lib/i18n";

const titles: Record<Locale, string> = {
  ar: "لوحة الإدارة | وَنَس",
  en: "Admin Dashboard | WANAS",
  fr: "Tableau de bord | WANAS",
};

export async function generateMetadata({
  params,
}: {
  params: Promise<{ lang: string }>;
}): Promise<Metadata> {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : "ar";
  return {
    title: titles[locale],
    robots: { index: false, follow: false },
  };
}

export default function DashboardPage() {
  return <DashboardClient />;
}
