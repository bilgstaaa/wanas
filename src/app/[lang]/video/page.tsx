import { isLocale } from "@/lib/locale";
import VideoRoom from "@/components/video-room";

export default async function VideoPage({
  params,
}: {
  params: Promise<{ lang: string }>;
}) {
  const { lang } = await params;
  const locale = isLocale(lang) ? lang : "ar";

  return <VideoRoom locale={locale} />;
}
