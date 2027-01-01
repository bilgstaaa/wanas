import { isLocale } from "@/lib/locale";
import VideoPageClient from "@/components/video-page-client";

export default async function VideoPage({
  params,
}: {
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : "ar";

  return <VideoPageClient locale={locale} />;
}
