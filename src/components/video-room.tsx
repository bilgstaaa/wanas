"use client";

import {
  ArrowLeft,
  ArrowRight,
  Camera,
  CameraOff,
  Flag,
  Globe,
  Globe2,
  LoaderCircle,
  MessageCircle,
  Mic,
  MicOff,
  PhoneOff,
  Play,
  SkipForward,
  Video,
  Volume2,
  VolumeX,
  X,
  Users,
} from "lucide-react";
import Image from "next/image";
import { useRouter } from "next/navigation";
import type { RealtimeChannel } from "@supabase/supabase-js";
import {
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type AnimationEvent,
  type FormEvent,
} from "react";
import ThemeToggle from "@/components/theme-toggle";
import { localizedPath, type Locale } from "@/lib/locale";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";
import useVideoCall from "./use-video-call";
import styles from "./video-room.module.css";

const MOBILE_LAYOUT_QUERY = "(max-width: 700px)";
const REPORT_SCREENSHOT_COUNT = 3;
const REPORT_SCREENSHOT_INTERVAL_MS = 450;
const REPORT_SCREENSHOT_MAX_WIDTH = 720;
const REPORT_SCREENSHOT_QUALITY = 0.72;

function subscribeToMobileLayout(onChange: () => void) {
  const mediaQuery = window.matchMedia(MOBILE_LAYOUT_QUERY);
  mediaQuery.addEventListener("change", onChange);
  return () => mediaQuery.removeEventListener("change", onChange);
}

function getMobileLayoutSnapshot() {
  return window.matchMedia(MOBILE_LAYOUT_QUERY).matches;
}

function getServerMobileLayoutSnapshot() {
  return false;
}

type MatchOption = {
  value: string;
  labels: Record<Locale, string>;
};

const LANGUAGE_OPTIONS: MatchOption[] = [
  { value: "ar", labels: { ar: "العربية", en: "Arabic", fr: "Arabe" } },
  { value: "en", labels: { ar: "الإنجليزية", en: "English", fr: "Anglais" } },
  { value: "fr", labels: { ar: "الفرنسية", en: "French", fr: "Français" } },
  { value: "es", labels: { ar: "الإسبانية", en: "Spanish", fr: "Espagnol" } },
  { value: "de", labels: { ar: "الألمانية", en: "German", fr: "Allemand" } },
  { value: "it", labels: { ar: "الإيطالية", en: "Italian", fr: "Italien" } },
  { value: "tr", labels: { ar: "التركية", en: "Turkish", fr: "Turc" } },
  { value: "pt", labels: { ar: "البرتغالية", en: "Portuguese", fr: "Portugais" } },
  { value: "ru", labels: { ar: "الروسية", en: "Russian", fr: "Russe" } },
  { value: "id", labels: { ar: "الإندونيسية", en: "Indonesian", fr: "Indonésien" } },
  { value: "nl", labels: { ar: "الهولندية", en: "Dutch", fr: "Néerlandais" } },
];

const COUNTRY_OPTIONS: MatchOption[] = [
  { value: "EG", labels: { ar: "مصر", en: "Egypt", fr: "Égypte" } },
  { value: "SA", labels: { ar: "السعودية", en: "Saudi Arabia", fr: "Arabie saoudite" } },
  { value: "AE", labels: { ar: "الإمارات", en: "United Arab Emirates", fr: "Émirats arabes unis" } },
  { value: "MA", labels: { ar: "المغرب", en: "Morocco", fr: "Maroc" } },
  { value: "DZ", labels: { ar: "الجزائر", en: "Algeria", fr: "Algérie" } },
  { value: "TN", labels: { ar: "تونس", en: "Tunisia", fr: "Tunisie" } },
  { value: "JO", labels: { ar: "الأردن", en: "Jordan", fr: "Jordanie" } },
  { value: "LB", labels: { ar: "لبنان", en: "Lebanon", fr: "Liban" } },
  { value: "IQ", labels: { ar: "العراق", en: "Iraq", fr: "Irak" } },
  { value: "KW", labels: { ar: "الكويت", en: "Kuwait", fr: "Koweït" } },
  { value: "QA", labels: { ar: "قطر", en: "Qatar", fr: "Qatar" } },
  { value: "BH", labels: { ar: "البحرين", en: "Bahrain", fr: "Bahreïn" } },
  { value: "OM", labels: { ar: "عُمان", en: "Oman", fr: "Oman" } },
  { value: "PS", labels: { ar: "فلسطين", en: "Palestine", fr: "Palestine" } },
  { value: "SD", labels: { ar: "السودان", en: "Sudan", fr: "Soudan" } },
  { value: "LY", labels: { ar: "ليبيا", en: "Libya", fr: "Libye" } },
  { value: "YE", labels: { ar: "اليمن", en: "Yemen", fr: "Yémen" } },
  { value: "SY", labels: { ar: "سوريا", en: "Syria", fr: "Syrie" } },
  { value: "MR", labels: { ar: "موريتانيا", en: "Mauritania", fr: "Mauritanie" } },
  { value: "SO", labels: { ar: "الصومال", en: "Somalia", fr: "Somalie" } },
  { value: "DJ", labels: { ar: "جيبوتي", en: "Djibouti", fr: "Djibouti" } },
  { value: "KM", labels: { ar: "جزر القمر", en: "Comoros", fr: "Comores" } },
];

function getCountryName(countryCode: string | undefined, locale: Locale) {
  const normalizedCode = countryCode?.toUpperCase();
  if (!normalizedCode || !/^[A-Z]{2}$/.test(normalizedCode)) return null;

  const localCountry = COUNTRY_OPTIONS.find(
    (country) => country.value === normalizedCode,
  );
  if (localCountry) return localCountry.labels[locale];

  const countryName = new Intl.DisplayNames([locale], { type: "region" }).of(
    normalizedCode,
  );
  return countryName && countryName !== normalizedCode ? countryName : null;
}

function CountryFlagIcon({
  countryCode,
  className,
  label,
}: {
  countryCode?: string;
  className: string;
  label?: string;
}) {
  const normalizedCode = countryCode?.toUpperCase();
  const [hasLoadError, setHasLoadError] = useState(false);
  const hasLocalFlag =
    !!normalizedCode &&
    /^[A-Z]{2}$/.test(normalizedCode) &&
    COUNTRY_OPTIONS.some((country) => country.value === normalizedCode);

  return (
    <span
      aria-hidden={label ? undefined : true}
      aria-label={label}
      className={className}
      role={label ? "img" : undefined}
    >
      {hasLocalFlag && !hasLoadError ? (
        <Image
          alt=""
          className={styles.flagImage}
          height={16}
          onError={() => {
            console.warn(`Could not load local country flag: ${normalizedCode}`);
            setHasLoadError(true);
          }}
          src={`/flags/${normalizedCode.toLowerCase()}.svg`}
          unoptimized
          width={24}
        />
      ) : (
        <Globe2 aria-hidden="true" className={styles.flagFallback} />
      )}
    </span>
  );
}

const copy = {
  ar: {
    title: "وَنَس فيديو",
    subtitle: "لقاءات عفوية، بأمان واحترام",
    onlineNow: "المتصلون الآن",
    otherPerson: "الطرف الآخر",
    anonymous: "مجهول",
    unknownCountry: "بلد غير محدد",
    waiting: "اضغط ابدأ للبحث عن طرف آخر",
    instructionsTitle: "قبل بدء اللقاء",
    instructionAge: "مخصص للبالغين بعمر 18 عامًا فأكثر.",
    instructionRespect: "يُمنع المحتوى المسيء والتحرش تمامًا.",
    instructionCamera: "أبقِ الكاميرا ظاهرة منذ بداية اللقاء.",
    instructionBlock: "المخالفة قد تؤدي إلى حظرك.",
    backHome: "العودة للرئيسية",
    leavingCall: "جاري إنهاء المكالمة والعودة...",
    leavingSearch: "تم إلغاء البحث، جارٍ العودة...",
    leavingHome: "جاري العودة للرئيسية...",
    report: "إبلاغ",
    reportDisabled: "يمكنك الإبلاغ أثناء وجود لقاء نشط فقط.",
    reportDialogTitle: "إبلاغ عن الطرف الآخر",
    reportDialogDescription: "اختر سبب الإبلاغ وحدد ما إذا كنت تريد حظر هذا الطرف.",
    reportPeerLabel: "الطرف المُبلّغ عنه",
    reportPrevious: "السابق",
    reportNext: "التالي",
    reportNoScreenshots: "تعذر التقاط لقطات من فيديو الطرف الآخر.",
    reportPreparingScreenshots: "جارٍ التقاط اللقطات...",
    reportImageAlt: "لقطة من فيديو الطرف الآخر",
    reportBlockUser: "حظر هذا المستخدم ومنعه من مطابقتك مستقبلًا",
    reportReasonLabel: "سبب الإبلاغ",
    reportReasonHarassment: "تحرش أو سلوك مسيء",
    reportReasonSexual: "محتوى جنسي أو عري",
    reportReasonHate: "خطاب كراهية أو تهديد",
    reportReasonSpam: "احتيال أو رسائل مزعجة",
    reportReasonOther: "سبب آخر",
    reportSubmit: "إرسال البلاغ",
    reportCancel: "إلغاء",
    reportFailed: "تعذر تأكيد تسجيل البلاغ، وما تزال المكالمة مفتوحة. تحقق من اتصالك ثم أعد المحاولة.",
    you: "أنت",
    cameraPlaceholder: "ستظهر صورتك هنا بعد السماح باستخدام الكاميرا",
    microphone: "الميكروفون",
    camera: "الكاميرا",
    start: "ابدأ",
    requesting: "جارٍ طلب الإذن...",
    searching: "جارٍ البحث عن طرف...",
    connecting: "جارٍ الاتصال...",
    connected: "متصل",
    skip: "تخطي والبحث مجددًا",
    endCall: "إنهاء المكالمة",
    smartMatch: "مطابقة ذكية",
    preferencesTitle: "تفضيلات المطابقة",
    languageTab: "اللغة",
    countryTab: "الدولة",
    all: "الكل",
    languageAny: "أي لغة",
    multiSelect: "اختيار متعدد",
    preferredLanguage: "اللغة المطلوبة",
    preferredCountry: "الدولة المطلوبة",
    applyPreferences: "تطبيق",
    resetPreferences: "إعادة ضبط (الكل)",
    closePreferences: "إغلاق تفضيلات المطابقة",
    preferenceFallback: "لم نجد تطابقًا ضمن تفضيلاتك، فوسّعنا نطاق البحث.",
    retry: "إعادة المحاولة",
    microphoneOn: "الميكروفون يعمل",
    microphoneOff: "الميكروفون متوقف",
    cameraOn: "الكاميرا تعمل",
    cameraOff: "الكاميرا متوقفة",
    chat: "الدردشة",
    toggleChat: "فتح أو إغلاق الدردشة",
    closeChat: "إغلاق الدردشة",
    chatPlaceholder: "بانتظار الاتصال بطرف آخر لبدء المحادثة...",
    chatActivePlaceholder: "ابدأ المحادثة الآن...",
    messagePlaceholder: "اكتب رسالة...",
    remoteVolume: "مستوى صوت الطرف الآخر",
    muteRemote: "كتم صوت الطرف الآخر",
    unmuteRemote: "إلغاء كتم صوت الطرف الآخر",
    disconnected: "غير متصل",
    permissionDenied: "تعذر الوصول إلى الكاميرا أو الميكروفون. تحقق من الأذونات وحاول مجددًا.",
    unsupported: "المتصفح لا يدعم الوصول إلى الكاميرا والميكروفون.",
    deviceCheckFailed: "تعذر فحص أجهزة الكاميرا والميكروفون. تحقق من أذونات المتصفح وحاول مجددًا.",
    cameraUnavailable: "تعذر العثور على كاميرا متاحة. الكاميرا مطلوبة للمطابقة الكاملة.",
    microphoneUnavailable: "تعذر العثور على ميكروفون متاح.",
    devicesUnavailable: "لم يتم العثور على كاميرا أو ميكروفون. وصّل جهازًا وحاول مجددًا.",
    mediaUnavailable: "تعذر تشغيل أجهزة الوسائط. تحقق من الأذونات وأغلق التطبيقات التي قد تستخدمها.",
    audioOnlyNotice: "أنت في وضع صوت فقط للاختبار. الكاميرا مطلوبة للمطابقة الكاملة.",
    videoOnlyNotice: "تعذر تشغيل الميكروفون؛ ستستمر بالكاميرا فقط.",
    fakeCameraNotice: "يُرسل فيديو تجريبي مولد بدل الكاميرا الفعلية.",
    fakeCameraBadge: "وضع اختبار (بدون كاميرا)",
    audioOnlyLocal: "وضع صوت فقط للاختبار. الكاميرا مطلوبة للمطابقة الكاملة.",
    remoteAudioOnly: "الطرف الآخر متصل بالصوت فقط.",
    audioOnlyButton: "الدخول صوتيًا للاختبار",
    supabaseError: "تعذر بدء المطابقة. تحقق من إعدادات Supabase وحاول مجددًا.",
    signalingError: "تعذر الاتصال بقناة الفيديو. تحقق من الاتصال وحاول مجددًا.",
    signalingRetrying: "تعذر الاتصال بقناة الفيديو، جاري إعادة المحاولة...",
    networkError: "تعذر إنشاء اتصال فيديو مباشر بسبب الشبكة. جرّب التخطي أو أعد المحاولة.",
    expiredError: "انتهت صلاحية جلسة المطابقة. ابدأ من جديد.",
    blockedNotice: "تم إنهاء المكالمة وحظر هذا الطرف من مطابقتك مستقبلًا.",
    observerTitle: "طلب مشرف مشاهدة الفيديو",
    observerDescription: "موافقتك وموافقة الطرف الآخر مطلوبة. ستُشارك الصورة فقط مع المشرف، وسيظهر هذا التنبيه للطرفين. يمكنك إيقاف المشاركة في أي وقت.",
    observerAccept: "موافقة",
    observerDecline: "رفض",
    observerWithdraw: "سحب الموافقة",
    observerWaiting: "وافقت على مشاركة الفيديو. ننتظر موافقة الطرف الآخر.",
    observerActive: "مشاركة الفيديو مع المشرف مفعّلة بموافقة الطرفين",
    observerStop: "إيقاف المشاركة",
    observerError: "تعذر تحديث طلب المراقبة. حاول مجددًا.",
    send: "إرسال",
    messageTooLong: "الرسالة أطول من الحد المسموح.",
  },
  en: {
    title: "WANAS Video",
    subtitle: "Spontaneous conversations, with care and respect",
    onlineNow: "Online now",
    otherPerson: "Your match",
    anonymous: "Anonymous",
    unknownCountry: "Country not specified",
    waiting: "Press Start to find another person",
    instructionsTitle: "Before you connect",
    instructionAge: "For adults aged 18 and over only.",
    instructionRespect: "Abusive content and harassment are not allowed.",
    instructionCamera: "Keep your camera visible from the start.",
    instructionBlock: "Violations may result in a ban.",
    backHome: "Back to home",
    leavingCall: "Ending the call and returning...",
    leavingSearch: "Search cancelled. Returning home...",
    leavingHome: "Returning home...",
    report: "Report",
    reportDisabled: "You can report only during an active match.",
    reportDialogTitle: "Report your match",
    reportDialogDescription: "Choose a reason and whether you want to block this person.",
    reportPeerLabel: "Person being reported",
    reportPrevious: "Previous",
    reportNext: "Next",
    reportNoScreenshots: "Could not capture screenshots from your match's video.",
    reportPreparingScreenshots: "Capturing screenshots...",
    reportImageAlt: "Screenshot of your match's video",
    reportBlockUser: "Block this user from matching with you again",
    reportReasonLabel: "Reason for report",
    reportReasonHarassment: "Harassment or abusive behavior",
    reportReasonSexual: "Sexual content or nudity",
    reportReasonHate: "Hate speech or threats",
    reportReasonSpam: "Scam or spam",
    reportReasonOther: "Other",
    reportSubmit: "Submit report",
    reportCancel: "Cancel",
    reportFailed: "Report submission could not be confirmed, and the call is still open. Check your connection and try again.",
    you: "You",
    cameraPlaceholder: "Your preview will appear here after camera access is allowed",
    microphone: "Microphone",
    camera: "Camera",
    start: "Start",
    requesting: "Requesting permission...",
    searching: "Finding someone...",
    connecting: "Connecting...",
    connected: "Connected",
    skip: "Skip and find next",
    endCall: "End call",
    smartMatch: "Smart Match",
    preferencesTitle: "Match preferences",
    languageTab: "Language",
    countryTab: "Country",
    all: "All",
    languageAny: "Any language",
    multiSelect: "Multiple selection",
    preferredLanguage: "Preferred language",
    preferredCountry: "Preferred country",
    applyPreferences: "Apply",
    resetPreferences: "Reset (all)",
    closePreferences: "Close match preferences",
    preferenceFallback: "No match was available for your preferences, so we expanded the search.",
    retry: "Try again",
    microphoneOn: "Microphone on",
    microphoneOff: "Microphone off",
    cameraOn: "Camera on",
    cameraOff: "Camera off",
    chat: "Chat",
    toggleChat: "Open or close chat",
    closeChat: "Close chat",
    chatPlaceholder: "Waiting to connect with someone before chatting...",
    chatActivePlaceholder: "Start chatting now...",
    messagePlaceholder: "Write a message...",
    remoteVolume: "Match volume",
    muteRemote: "Mute match",
    unmuteRemote: "Unmute match",
    disconnected: "Not connected",
    permissionDenied: "Could not access your camera or microphone. Check permissions and try again.",
    unsupported: "This browser does not support camera and microphone access.",
    deviceCheckFailed: "Could not check camera and microphone devices. Check browser permissions and try again.",
    cameraUnavailable: "No available camera was found. A camera is required for full matchmaking.",
    microphoneUnavailable: "No available microphone was found.",
    devicesUnavailable: "No camera or microphone was found. Connect a device and try again.",
    mediaUnavailable: "Could not start media devices. Check permissions and close apps that may be using them.",
    audioOnlyNotice: "You are in audio-only test mode. A camera is required for full matchmaking.",
    videoOnlyNotice: "The microphone could not start; continuing with video only.",
    fakeCameraNotice: "A generated test video is being sent instead of a physical camera.",
    fakeCameraBadge: "Test mode (no camera)",
    audioOnlyLocal: "Audio-only test mode. A camera is required for full matchmaking.",
    remoteAudioOnly: "Your match is connected with audio only.",
    audioOnlyButton: "Continue audio-only (test)",
    supabaseError: "Could not start matching. Check Supabase configuration and try again.",
    signalingError: "Could not connect to the video channel. Check your connection and try again.",
    signalingRetrying: "Could not connect to the video channel. Retrying...",
    networkError: "A direct video connection could not be established due to the network. Skip or try again.",
    expiredError: "The matchmaking session expired. Start again.",
    blockedNotice: "The call ended and this person is blocked from matching with you again.",
    observerTitle: "Moderator video observation request",
    observerDescription: "You and your match must both consent. Video only is shared with the moderator, and both of you will see this notice. You can stop sharing at any time.",
    observerAccept: "Allow",
    observerDecline: "Decline",
    observerWithdraw: "Withdraw consent",
    observerWaiting: "You agreed to share video. Waiting for the other person.",
    observerActive: "Video sharing with a moderator is active with both participants’ consent",
    observerStop: "Stop sharing",
    observerError: "Could not update the observation request. Try again.",
    send: "Send",
    messageTooLong: "The message exceeds the allowed length.",
  },
  fr: {
    title: "WANAS Vidéo",
    subtitle: "Des rencontres spontanées, dans le respect et la sécurité",
    onlineNow: "En ligne",
    otherPerson: "Votre partenaire",
    anonymous: "Anonyme",
    unknownCountry: "Pays non précisé",
    waiting: "Appuyez sur Démarrer pour trouver une personne",
    instructionsTitle: "Avant de commencer",
    instructionAge: "Réservé aux adultes de 18 ans et plus.",
    instructionRespect: "Les contenus abusifs et le harcèlement sont interdits.",
    instructionCamera: "Gardez la caméra visible dès le début.",
    instructionBlock: "Toute infraction peut entraîner un bannissement.",
    backHome: "Retour à l’accueil",
    leavingCall: "Fin de l’appel et retour...",
    leavingSearch: "Recherche annulée. Retour...",
    leavingHome: "Retour à l’accueil...",
    report: "Signaler",
    reportDisabled: "Vous pouvez signaler uniquement pendant une rencontre active.",
    reportDialogTitle: "Signaler votre partenaire",
    reportDialogDescription: "Choisissez un motif et indiquez si vous souhaitez bloquer cette personne.",
    reportPeerLabel: "Personne signalée",
    reportPrevious: "Précédent",
    reportNext: "Suivant",
    reportNoScreenshots: "Impossible de capturer des images de la vidéo de votre partenaire.",
    reportPreparingScreenshots: "Capture des images...",
    reportImageAlt: "Capture de la vidéo de votre partenaire",
    reportBlockUser: "Empêcher cette personne de vous retrouver",
    reportReasonLabel: "Motif du signalement",
    reportReasonHarassment: "Harcèlement ou comportement abusif",
    reportReasonSexual: "Contenu sexuel ou nudité",
    reportReasonHate: "Discours haineux ou menaces",
    reportReasonSpam: "Arnaque ou spam",
    reportReasonOther: "Autre",
    reportSubmit: "Envoyer le signalement",
    reportCancel: "Annuler",
    reportFailed: "L’enregistrement du signalement n’a pas pu être confirmé et l’appel est toujours ouvert. Vérifiez votre connexion et réessayez.",
    you: "Vous",
    cameraPlaceholder: "Votre aperçu apparaîtra ici après l'autorisation de la caméra",
    microphone: "Microphone",
    camera: "Caméra",
    start: "Démarrer",
    requesting: "Demande d'autorisation...",
    searching: "Recherche d'une personne...",
    connecting: "Connexion...",
    connected: "Connecté",
    skip: "Passer et rechercher",
    endCall: "Terminer l'appel",
    smartMatch: "Mise en relation intelligente",
    preferencesTitle: "Préférences de mise en relation",
    languageTab: "Langue",
    countryTab: "Pays",
    all: "Tout",
    languageAny: "Toutes les langues",
    multiSelect: "Sélection multiple",
    preferredLanguage: "Langue souhaitée",
    preferredCountry: "Pays souhaité",
    applyPreferences: "Appliquer",
    resetPreferences: "Tout réinitialiser",
    closePreferences: "Fermer les préférences",
    preferenceFallback: "Aucun profil ne correspondait à vos préférences ; la recherche a été élargie.",
    retry: "Réessayer",
    microphoneOn: "Microphone activé",
    microphoneOff: "Microphone désactivé",
    cameraOn: "Caméra activée",
    cameraOff: "Caméra désactivée",
    chat: "Discussion",
    toggleChat: "Ouvrir ou fermer la discussion",
    closeChat: "Fermer la discussion",
    chatPlaceholder: "En attente d'une connexion pour commencer à discuter...",
    chatActivePlaceholder: "Commencez à discuter maintenant...",
    messagePlaceholder: "Écrire un message...",
    remoteVolume: "Volume du partenaire",
    muteRemote: "Couper le son du partenaire",
    unmuteRemote: "Rétablir le son du partenaire",
    disconnected: "Hors ligne",
    permissionDenied: "Accès à la caméra ou au microphone impossible. Vérifiez les autorisations et réessayez.",
    unsupported: "Ce navigateur ne prend pas en charge l'accès à la caméra et au microphone.",
    deviceCheckFailed: "Impossible de vérifier la caméra et le microphone. Vérifiez les autorisations du navigateur et réessayez.",
    cameraUnavailable: "Aucune caméra disponible. Une caméra est nécessaire pour la mise en relation complète.",
    microphoneUnavailable: "Aucun microphone disponible.",
    devicesUnavailable: "Aucune caméra ni aucun microphone trouvé. Connectez un appareil et réessayez.",
    mediaUnavailable: "Impossible de démarrer les appareils multimédias. Vérifiez les autorisations et fermez les applications qui pourraient les utiliser.",
    audioOnlyNotice: "Mode audio uniquement pour test. Une caméra est nécessaire pour la mise en relation complète.",
    videoOnlyNotice: "Le microphone n'a pas démarré ; la vidéo seule continue.",
    fakeCameraNotice: "Une vidéo de test générée remplace la caméra physique.",
    fakeCameraBadge: "Mode test (sans caméra)",
    audioOnlyLocal: "Mode audio uniquement pour test. Une caméra est nécessaire pour la mise en relation complète.",
    remoteAudioOnly: "Votre partenaire est connecté en audio uniquement.",
    audioOnlyButton: "Continuer en audio seulement (test)",
    supabaseError: "Impossible de démarrer la mise en relation. Vérifiez Supabase et réessayez.",
    signalingError: "Impossible de se connecter au canal vidéo. Vérifiez la connexion et réessayez.",
    signalingRetrying: "Connexion au canal vidéo impossible, nouvelle tentative...",
    networkError: "La connexion vidéo directe a échoué à cause du réseau. Réessayez ou passez.",
    expiredError: "La session de mise en relation a expiré. Recommencez.",
    blockedNotice: "L'appel est terminé et cette personne ne pourra plus être mise en relation avec vous.",
    observerTitle: "Demande d’observation vidéo par un modérateur",
    observerDescription: "Votre accord et celui de votre partenaire sont nécessaires. Seule la vidéo est partagée avec le modérateur, et cet avis est visible par vous deux. Vous pouvez arrêter le partage à tout moment.",
    observerAccept: "Autoriser",
    observerDecline: "Refuser",
    observerWithdraw: "Retirer mon accord",
    observerWaiting: "Vous avez accepté le partage vidéo. En attente de l’autre personne.",
    observerActive: "Le partage vidéo avec un modérateur est actif avec l’accord des deux personnes",
    observerStop: "Arrêter le partage",
    observerError: "Impossible de mettre à jour la demande d’observation. Réessayez.",
    send: "Envoyer",
    messageTooLong: "Le message dépasse la longueur autorisée.",
  },
} satisfies Record<Locale, Record<string, string | string[]>>;

type VideoRoomProps = {
  locale: Locale;
};

export default function VideoRoom({ locale }: VideoRoomProps) {
  const text = copy[locale];
  const router = useRouter();
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);
  const remoteAudioContextRef = useRef<AudioContext | null>(null);
  const remoteGainRef = useRef<GainNode | null>(null);
  const reportCaptureRequestRef = useRef(0);
  const reportScreenshotsRef = useRef<string[]>([]);
  const reportCaptureTimerRef = useRef<number | null>(null);
  const reportCaptureCancelRef = useRef<(() => void) | null>(null);
  const preferencesButtonRef = useRef<HTMLButtonElement>(null);
  const preferencesPopoverRef = useRef<HTMLElement>(null);
  const isExitingRef = useRef(false);
  const [remoteVolume, setRemoteVolume] = useState(100);
  const [isRemoteMuted, setIsRemoteMuted] = useState(false);
  const [onlineCount, setOnlineCount] = useState<number | null>(null);
  const isMobileLayout = useSyncExternalStore(
    subscribeToMobileLayout,
    getMobileLayoutSnapshot,
    getServerMobileLayoutSnapshot,
  );
  const [isSessionMessagesHidden, setIsSessionMessagesHidden] = useState(false);
  const [callDurationSeconds, setCallDurationSeconds] = useState(0);
  const [draftMessage, setDraftMessage] = useState("");
  const [isMicOn, setIsMicOn] = useState(true);
  const [isCameraOn, setIsCameraOn] = useState(true);
  const [isReportDialogOpen, setIsReportDialogOpen] = useState(false);
  const [reportReason, setReportReason] = useState("harassment");
  const [reportScreenshots, setReportScreenshots] = useState<string[]>([]);
  const [reportScreenshotIndex, setReportScreenshotIndex] = useState(0);
  const [isCapturingReportScreenshots, setIsCapturingReportScreenshots] =
    useState(false);
  const [blockReportedUser, setBlockReportedUser] = useState(true);
  const [reportError, setReportError] = useState("");
  const [isReporting, setIsReporting] = useState(false);
  const [leaveToast, setLeaveToast] = useState<{
    message: string;
    state: "entering" | "visible" | "exiting";
  } | null>(null);
  const [preferencesPopupState, setPreferencesPopupState] = useState<
    "closed" | "open" | "closing"
  >("closed");
  const [preferencesTab, setPreferencesTab] = useState<"language" | "country">(
    "country",
  );
  const [isMultipleSelection, setIsMultipleSelection] = useState(false);
  const [preferredLanguages, setPreferredLanguages] = useState<string[]>([]);
  const [preferredCountries, setPreferredCountries] = useState<string[]>([]);
  const [draftLanguages, setDraftLanguages] = useState<string[]>([]);
  const [draftCountries, setDraftCountries] = useState<string[]>([]);
  const [isExiting, setIsExiting] = useState(false);
  const [observerActionBusy, setObserverActionBusy] = useState(false);
  const [observerError, setObserverError] = useState(false);
  const call = useVideoCall(locale);
  const hasCall = call.status === "connecting" || call.status === "connected";
  const peerCountryCode = call.remotePeerProfile?.countryCode;
  const peerCountryName = getCountryName(peerCountryCode, locale);
  const peerDisplayName = call.remotePeerProfile
    ? call.remotePeerProfile.isAnonymous
      ? text.anonymous
      : call.remotePeerProfile.name ?? text.anonymous
    : call.status === "connected"
      ? text.anonymous
      : text.otherPerson;
  const hasLocalVideoTrack =
    call.localStream?.getVideoTracks().some((track) => track.readyState === "live") ??
    false;
  const hasLocalAudioTrack =
    call.localStream?.getAudioTracks().some((track) => track.readyState === "live") ??
    false;
  const hasRemoteVideoTrack =
    call.remoteStream?.getVideoTracks().some((track) => track.readyState === "live") ??
    false;

  const respondToObserverRequest = async (accept: boolean) => {
    setObserverActionBusy(true);
    setObserverError(false);
    try {
      await call.respondToObserverRequest(accept);
    } catch (error) {
      console.error("Could not respond to the video observation request", error);
      setObserverError(true);
    } finally {
      setObserverActionBusy(false);
    }
  };

  const stopObservation = async () => {
    setObserverActionBusy(true);
    setObserverError(false);
    try {
      await call.stopObservation();
    } catch (error) {
      console.error("Could not stop the video observation", error);
      setObserverError(true);
    } finally {
      setObserverActionBusy(false);
    }
  };

  useEffect(() => {
    if (!isSupabaseConfigured()) return;

    const client = getSupabaseClient();
    let active = true;
    let onlineChannel: RealtimeChannel | null = null;
    let onlineUserId: string | null = null;
    let authEventTimer: ReturnType<typeof setTimeout> | null = null;

    const updateOnlineCount = (channel: RealtimeChannel) => {
      if (!active || onlineChannel !== channel) return;
      const state = channel.presenceState<{ user_id: string }>();
      const activePresenceRefs = new Set(
        Object.values(state)
          .flat()
          .map((presence) => presence.presence_ref)
          .filter((presenceRef) => typeof presenceRef === "string"),
      );
      setOnlineCount(activePresenceRefs.size);
    };

    const removeOnlineChannel = (channel: RealtimeChannel) => {
      void client
        .removeChannel(channel)
        .then((status) => {
          if (status !== "ok") {
            console.warn("Could not remove global online presence channel", status);
          }
        })
        .catch((error: unknown) => {
          console.warn("Could not remove global online presence channel", error);
        });
    };

    const disconnectPresence = () => {
      const previousChannel = onlineChannel;
      onlineChannel = null;
      onlineUserId = null;
      setOnlineCount(null);
      if (previousChannel) removeOnlineChannel(previousChannel);
    };

    const connectPresence = (userId: string) => {
      if (onlineChannel && onlineUserId === userId) return;
      disconnectPresence();

      const channel = client.channel("wanas:presence", {
        config: {
          private: true,
          presence: { key: userId },
        },
      });
      onlineChannel = channel;
      onlineUserId = userId;

      channel
        .on("presence", { event: "sync" }, () => updateOnlineCount(channel))
        .on("presence", { event: "join" }, () => updateOnlineCount(channel))
        .on("presence", { event: "leave" }, () => updateOnlineCount(channel))
        .subscribe((status) => {
          if (!active || onlineChannel !== channel) return;
          if (status === "SUBSCRIBED") {
            setOnlineCount(null);
            void channel
              .track({ user_id: userId, country: null })
              .then((trackStatus) => {
                if (!active || onlineChannel !== channel) return;
                if (trackStatus !== "ok") {
                  console.warn("Could not publish video room presence", trackStatus);
                  setOnlineCount(null);
                  return;
                }
                updateOnlineCount(channel);
              })
              .catch((error: unknown) => {
                if (!active || onlineChannel !== channel) return;
                console.warn("Could not publish video room presence", error);
                setOnlineCount(null);
              });
          } else if (
            status === "CHANNEL_ERROR" ||
            status === "TIMED_OUT" ||
            status === "CLOSED"
          ) {
            setOnlineCount(null);
          }
        });
    };

    const {
      data: { subscription },
    } = client.auth.onAuthStateChange((event, session) => {
      if (authEventTimer !== null) clearTimeout(authEventTimer);
      authEventTimer = setTimeout(() => {
        authEventTimer = null;
        if (!active) return;
        if (session?.user.id) {
          connectPresence(session.user.id);
        } else if (event === "SIGNED_OUT") {
          disconnectPresence();
        }
      }, 0);
    });

    void client.auth
      .getSession()
      .then(({ data, error }) => {
        if (!active) return;
        if (error) {
          console.warn("Could not read the session for online presence", error);
          return;
        }
        if (data.session?.user.id) connectPresence(data.session.user.id);
      })
      .catch((error: unknown) => {
        if (active) {
          console.warn("Could not read the session for online presence", error);
        }
      });

    return () => {
      active = false;
      subscription.unsubscribe();
      if (authEventTimer !== null) clearTimeout(authEventTimer);
      const channel = onlineChannel;
      onlineChannel = null;
      onlineUserId = null;
      if (channel) removeOnlineChannel(channel);
    };
  }, []);

  useEffect(() => {
    if (localVideoRef.current) {
      localVideoRef.current.srcObject = call.localStream;
    }
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = call.remoteStream;
    }
    call.localStream?.getAudioTracks().forEach((track) => {
      track.enabled = isMicOn;
    });
    call.localStream?.getVideoTracks().forEach((track) => {
      track.enabled = isCameraOn;
    });
  }, [call.localStream, call.remoteStream, isCameraOn, isMicOn]);

  useEffect(() => {
    const audio = remoteAudioRef.current;
    if (!audio) return;
    audio.srcObject = call.remoteStream;
    if (!call.remoteStream) {
      audio.muted = false;
      return;
    }

    audio.volume = 1;
    let context: AudioContext | null = null;
    let source: MediaStreamAudioSourceNode | null = null;
    let gain: GainNode | null = null;
    try {
      context = new window.AudioContext();
      source = context.createMediaStreamSource(call.remoteStream);
      gain = context.createGain();
      source.connect(gain);
      gain.connect(context.destination);
      gain.gain.value = 1;
      audio.muted = true;
      remoteAudioContextRef.current = context;
      remoteGainRef.current = gain;
      void context.resume().catch((audioError: unknown) => {
        console.warn("Could not start remote audio processing", audioError);
        if (remoteAudioContextRef.current === context) {
          remoteAudioContextRef.current = null;
          remoteGainRef.current = null;
          audio.muted = false;
          void context?.close();
        }
      });
    } catch (audioError) {
      console.warn("Web Audio is unavailable; using audio element volume", audioError);
      source?.disconnect();
      gain?.disconnect();
      if (context) void context.close();
      audio.muted = false;
      remoteAudioContextRef.current = null;
      remoteGainRef.current = null;
    }

    return () => {
      source?.disconnect();
      gain?.disconnect();
      remoteGainRef.current = null;
      remoteAudioContextRef.current = null;
      if (context) {
        void context.close().catch((audioError: unknown) => {
          console.warn("Could not close the remote audio context", audioError);
        });
      }
    };
  }, [call.remoteStream]);

  useEffect(() => {
    const level = isRemoteMuted ? 0 : remoteVolume / 100;
    if (remoteAudioRef.current) remoteAudioRef.current.volume = level;
    if (remoteGainRef.current) {
      remoteGainRef.current.gain.setTargetAtTime(
        level,
        remoteAudioContextRef.current?.currentTime ?? 0,
        0.04,
      );
    }
  }, [call.remoteStream, isRemoteMuted, remoteVolume]);

  useEffect(() => {
    if (call.status !== "connected") {
      const resetTimer = window.setTimeout(() => setCallDurationSeconds(0), 0);
      return () => window.clearTimeout(resetTimer);
    }

    const resetTimer = window.setTimeout(() => setCallDurationSeconds(0), 0);
    const timer = window.setInterval(() => {
      setCallDurationSeconds((seconds) => seconds + 1);
    }, 1000);
    return () => {
      window.clearTimeout(resetTimer);
      window.clearInterval(timer);
    };
  }, [call.status]);

  const visibleMessages =
    isSessionMessagesHidden && call.status !== "connected" ? [] : call.messages;
  const matchPreferences = {
    preferredLanguages,
    preferredCountries,
  };
  const activePreferenceCount =
    Number(preferredLanguages.length > 0) +
    Number(preferredCountries.length > 0);

  const startVideoMatch = () => {
    void call.start([], false, matchPreferences);
  };

  const startAudioOnlyMatch = () => {
    void call.startAudioOnly([], matchPreferences);
  };

  const togglePreferencesPopup = () => {
    if (preferencesPopupState === "open") {
      setPreferencesPopupState("closing");
      return;
    }
    setDraftLanguages(preferredLanguages);
    setDraftCountries(preferredCountries);
    setPreferencesTab("country");
    setPreferencesPopupState("open");
  };

  const closePreferencesPopup = () => {
    if (preferencesPopupState === "open") {
      setPreferencesPopupState("closing");
    }
  };

  const applyMatchPreferences = () => {
    setPreferredLanguages(draftLanguages);
    setPreferredCountries(draftCountries);
    closePreferencesPopup();
  };

  const resetMatchPreferences = () => {
    setDraftLanguages([]);
    setDraftCountries([]);
    setPreferredLanguages([]);
    setPreferredCountries([]);
    setPreferencesTab("country");
    closePreferencesPopup();
  };

  const clearCurrentPreference = () => {
    if (preferencesTab === "language") {
      setDraftLanguages([]);
    } else {
      setDraftCountries([]);
    }
  };

  const toggleMultipleSelection = () => {
    const nextIsMultiple = !isMultipleSelection;
    setIsMultipleSelection(nextIsMultiple);
    if (!nextIsMultiple) {
      setDraftLanguages((current) => current.slice(0, 1));
      setDraftCountries((current) => current.slice(0, 1));
    }
  };

  const chooseLanguage = (language: string) => {
    setDraftLanguages((current) => {
      if (!isMultipleSelection) {
        return current[0] === language ? current : [language];
      }
      return current.includes(language)
        ? current.filter((value) => value !== language)
        : [...current, language];
    });
  };

  const chooseCountry = (country: string) => {
    setDraftCountries((current) => {
      if (!isMultipleSelection) {
        return current[0] === country ? current : [country];
      }
      return current.includes(country)
        ? current.filter((value) => value !== country)
        : [...current, country];
    });
  };

  const handlePreferencesAnimationEnd = (
    event: AnimationEvent<HTMLElement>,
  ) => {
    const activeAnimations = window
      .getComputedStyle(event.currentTarget)
      .animationName.split(",")
      .map((name) => name.trim());
    if (
      event.target !== event.currentTarget ||
      !activeAnimations.includes(event.animationName) ||
      preferencesPopupState !== "closing"
    ) {
      return;
    }
    setPreferencesPopupState("closed");
    preferencesButtonRef.current?.focus();
  };

  useEffect(() => {
    if (preferencesPopupState !== "open") return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.preventDefault();
      event.stopPropagation();
      setPreferencesPopupState("closing");
    };
    const onPointerDown = (event: PointerEvent) => {
      const target = event.target;
      if (
        target instanceof Node &&
        !preferencesPopoverRef.current?.contains(target) &&
        !preferencesButtonRef.current?.contains(target)
      ) {
        setPreferencesPopupState("closing");
      }
    };
    window.addEventListener("keydown", onKeyDown);
    document.addEventListener("pointerdown", onPointerDown);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      document.removeEventListener("pointerdown", onPointerDown);
    };
  }, [preferencesPopupState]);

  const resumeRemoteAudio = () => {
    const context = remoteAudioContextRef.current;
    if (context?.state === "suspended") {
      void context.resume().catch((audioError: unknown) => {
        console.warn("Could not resume remote audio", audioError);
      });
    }
  };

  const toggleMicrophone = () => {
    const nextState = !isMicOn;
    call.localStream?.getAudioTracks().forEach((track) => {
      track.enabled = nextState;
    });
    setIsMicOn(nextState);
  };

  const toggleCamera = () => {
    const nextState = !isCameraOn;
    call.localStream?.getVideoTracks().forEach((track) => {
      track.enabled = nextState;
    });
    setIsCameraOn(nextState);
  };

  const handleSendMessage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (draftMessage.trim().length > 2000) return;
    if (await call.sendMessage(draftMessage)) setDraftMessage("");
  };

  const handleSkip = () => {
    setDraftMessage("");
    setIsSessionMessagesHidden(true);
    void call.skip();
  };

  const handleEndCall = () => {
    setDraftMessage("");
    setIsSessionMessagesHidden(true);
    void call.endCall();
  };

  const cancelReportCaptureDelay = () => {
    const timer = reportCaptureTimerRef.current;
    const cancel = reportCaptureCancelRef.current;
    reportCaptureTimerRef.current = null;
    reportCaptureCancelRef.current = null;
    if (timer !== null) window.clearTimeout(timer);
    cancel?.();
  };

  const closeReportDialog = (force = false) => {
    if (isReporting && !force) return;
    reportCaptureRequestRef.current += 1;
    cancelReportCaptureDelay();
    reportScreenshotsRef.current.length = 0;
    setIsReportDialogOpen(false);
    setReportScreenshots([]);
    setReportScreenshotIndex(0);
    setIsCapturingReportScreenshots(false);
    setReportError("");
  };

  const handleReport = async () => {
    if (
      !hasCall ||
      isReporting ||
      isCapturingReportScreenshots ||
      isExitingRef.current
    ) {
      return;
    }
    const requestId = reportCaptureRequestRef.current + 1;
    reportCaptureRequestRef.current = requestId;
    setReportError("");
    setReportReason("harassment");
    setBlockReportedUser(true);
    reportScreenshotsRef.current.length = 0;
    setReportScreenshots([]);
    setReportScreenshotIndex(0);
    setIsReportDialogOpen(true);
    setIsCapturingReportScreenshots(true);

    for (let index = 0; index < REPORT_SCREENSHOT_COUNT; index += 1) {
      if (reportCaptureRequestRef.current !== requestId) return;

      const video = remoteVideoRef.current;
      let screenshot: string | null = null;
      if (
        video &&
        video.readyState >= HTMLMediaElement.HAVE_CURRENT_DATA &&
        video.videoWidth > 0 &&
        video.videoHeight > 0
      ) {
        let canvas: HTMLCanvasElement | null = null;
        try {
          const scale = Math.min(
            1,
            REPORT_SCREENSHOT_MAX_WIDTH / video.videoWidth,
          );
          canvas = document.createElement("canvas");
          canvas.width = Math.max(1, Math.round(video.videoWidth * scale));
          canvas.height = Math.max(1, Math.round(video.videoHeight * scale));
          const context = canvas.getContext("2d");
          if (!context) throw new Error("Could not create screenshot canvas context.");
          context.drawImage(video, 0, 0, canvas.width, canvas.height);
          screenshot = canvas.toDataURL(
            "image/jpeg",
            REPORT_SCREENSHOT_QUALITY,
          );
        } catch (captureError) {
          console.warn("Could not capture video report screenshot", captureError);
        } finally {
          if (canvas) {
            canvas.width = 0;
            canvas.height = 0;
          }
        }
      }

      if (screenshot && reportCaptureRequestRef.current === requestId) {
        reportScreenshotsRef.current.push(screenshot);
        setReportScreenshots([...reportScreenshotsRef.current]);
        screenshot = null;
      }

      if (index < REPORT_SCREENSHOT_COUNT - 1) {
        await new Promise<void>((resolve) => {
          const timer = window.setTimeout(() => {
            reportCaptureTimerRef.current = null;
            reportCaptureCancelRef.current = null;
            resolve();
          }, REPORT_SCREENSHOT_INTERVAL_MS);
          reportCaptureTimerRef.current = timer;
          reportCaptureCancelRef.current = resolve;
        });
      }
    }

    if (reportCaptureRequestRef.current === requestId) {
      setIsCapturingReportScreenshots(false);
    }
  };

  const leaveAndGoHome = async () => {
    if (isExitingRef.current) return;
    isExitingRef.current = true;
    setIsExiting(true);
    setDraftMessage("");
    setIsSessionMessagesHidden(true);
    closeReportDialog(true);

    const message =
      call.status === "connected" || call.status === "connecting"
        ? text.leavingCall
        : call.status === "searching" || call.status === "requesting"
          ? text.leavingSearch
          : text.leavingHome;
    setLeaveToast({ message, state: "entering" });

    const startedAt = Date.now();
    let cleanupTimeout: number | null = null;
    try {
      const cleanupTimeoutPromise = new Promise<void>((resolve) => {
        cleanupTimeout = window.setTimeout(resolve, 650);
      });
      await Promise.race([call.leaveRoom(), cleanupTimeoutPromise]);
    } catch (error) {
      console.warn("Could not complete video room cleanup before leaving", error);
    } finally {
      if (cleanupTimeout !== null) window.clearTimeout(cleanupTimeout);
      const toastVisibleFor = Date.now() - startedAt;
      if (toastVisibleFor < 800) {
        await new Promise<void>((resolve) => {
          window.setTimeout(resolve, 800 - toastVisibleFor);
        });
      }
      setLeaveToast((current) =>
        current ? { ...current, state: "exiting" } : current,
      );
      await new Promise<void>((resolve) => {
        window.setTimeout(resolve, 220);
      });
      router.replace(localizedPath(locale, "/"));
    }
  };

  const submitReport = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!hasCall || isReporting) return;
    setIsReporting(true);
    setReportError("");
    try {
      const reportReasons: Record<string, string> = {
        harassment: text.reportReasonHarassment,
        sexual: text.reportReasonSexual,
        hate: text.reportReasonHate,
        spam: text.reportReasonSpam,
        other: text.reportReasonOther,
      };
      await call.submitReport(
        reportReasons[reportReason] ?? text.reportReasonOther,
        reportScreenshots,
        blockReportedUser,
      );
      if (blockReportedUser) {
        setDraftMessage("");
        setIsSessionMessagesHidden(true);
      }
      setIsReportDialogOpen(false);
      reportScreenshotsRef.current.length = 0;
      setReportScreenshots([]);
      setReportScreenshotIndex(0);
    } catch (error) {
      console.error("Could not submit video report", error);
      setReportError(text.reportFailed);
    } finally {
      setIsReporting(false);
    }
  };

  const isPrivacyCurtainVisible =
    call.status === "requesting" ||
    call.status === "searching" ||
    call.status === "connecting" ||
    call.status === "ending";

  const connectionLabel = {
    idle: text.disconnected,
    requesting: text.requesting,
    searching: text.searching,
    connecting: text.connecting,
    connected: text.connected,
    ending: text.disconnected,
  }[call.status];
  const formattedOnlineCount =
    onlineCount === null
      ? "—"
      : new Intl.NumberFormat(locale).format(onlineCount);

  const callError = call.error
    ? {
        permission: text.permissionDenied,
        unsupported: text.unsupported,
        "device-check": text.deviceCheckFailed,
        "camera-unavailable": text.cameraUnavailable,
        "microphone-unavailable": text.microphoneUnavailable,
        "devices-unavailable": text.devicesUnavailable,
        media: text.mediaUnavailable,
        supabase: text.supabaseError,
        signaling: text.signalingError,
        network: text.networkError,
        expired: text.expiredError,
      }[call.error]
    : null;
  const hasStatusNotice = Boolean(
    callError ||
      call.isRetryingSignaling ||
      call.mediaNotice ||
      call.notice === "blocked" ||
      call.notice === "preference-fallback" ||
      draftMessage.trim().length > 2000,
  );
  const instructionPanel = (
    <section
      aria-label={text.instructionsTitle}
      className={styles.instructionCard}
    >
      <div className={styles.instructionHeading}>
        <span className={styles.ageBadge}>18+</span>
        <h2>{text.instructionsTitle}</h2>
      </div>
      <ul>
        <li>{text.instructionAge}</li>
        <li>{text.instructionRespect}</li>
        <li>{text.instructionCamera}</li>
      </ul>
      <p className={styles.instructionWarning}>{text.instructionBlock}</p>
    </section>
  );

  return (
    <main
      className={styles.page}
      data-status={call.status}
      dir={locale === "ar" ? "rtl" : "ltr"}
    >
      <header className={styles.header}>
        <div className={styles.headerTop}>
          <div className={styles.brandGroup}>
            <button
              aria-label={text.backHome}
              className={styles.exitButton}
              disabled={isExiting}
              onClick={() => void leaveAndGoHome()}
              title={text.backHome}
              type="button"
            >
              {locale === "ar" ? (
                <ArrowRight aria-hidden="true" size={16} />
              ) : (
                <ArrowLeft aria-hidden="true" size={16} />
              )}
              <span>{text.backHome}</span>
            </button>
            <div className={styles.brand}>
              <svg
                aria-label="WANAS VIDEO"
                className={styles.brandLogo}
                direction="ltr"
                role="img"
                unicodeBidi="isolate"
                viewBox="0 0 190 40"
                xmlns="http://www.w3.org/2000/svg"
              >
                <title>WANAS VIDEO</title>
                <rect x="3" y="4" width="32" height="32" rx="9" fill="#1b3d34" />
                <path
                  d="M12 20.5 26 14l-4.5 14-3-5.2-6.5-2.3Zm10.5-3L18.5 22"
                  fill="none"
                  stroke="#fff"
                  strokeLinecap="round"
                  strokeLinejoin="round"
                  strokeWidth="1.8"
                />
                <text
                  direction="ltr"
                  fill="currentColor"
                  fontFamily="system-ui, -apple-system, 'Segoe UI', sans-serif"
                  fontSize="16"
                  fontWeight="760"
                  letterSpacing=".12"
                  unicodeBidi="isolate"
                  x="44"
                  y="26"
                >
                  WANAS VIDEO
                </text>
              </svg>
            </div>
          </div>
          <div className={styles.headerNavigation}>
            <ThemeToggle />
            <span
              aria-label={`${text.onlineNow}: ${formattedOnlineCount}`}
              aria-live="polite"
              className={styles.onlineNowBadge}
              role="status"
              title={text.onlineNow}
            >
              <Users aria-hidden="true" size={14} />
              <span className={styles.onlineNowLabel}>{text.onlineNow}</span>
              <strong>{formattedOnlineCount}</strong>
            </span>
          </div>
        </div>
        <div className={styles.headerActions}>
          {hasCall && (
            <span className={styles.peerIdentityBadge}>
              <CountryFlagIcon
                className={styles.peerFlag}
                countryCode={peerCountryCode}
                label={peerCountryName ?? text.unknownCountry}
              />
              <span className={styles.peerName} dir="auto">
                {peerDisplayName}
              </span>
            </span>
          )}
          {call.status === "connected" && (
            <span className={styles.callTimer} aria-label={text.connected}>
              <span className={styles.readyDot} />
              {String(Math.floor(callDurationSeconds / 60)).padStart(2, "0")}:
              {String(callDurationSeconds % 60).padStart(2, "0")}
            </span>
          )}
          <span className={styles.readyBadge} role="status">
            <span className={styles.readyDot} />
            <span>{connectionLabel}</span>
          </span>
          {call.usingFakeCamera && (
            <span className={styles.fakeCameraBadge} role="status">
              {text.fakeCameraBadge}
            </span>
          )}
        </div>
      </header>

      {call.observerInvite && (
        <section
          aria-labelledby="video-observer-title"
          className={styles.observerConsent}
          role="alertdialog"
        >
          <div>
            <strong id="video-observer-title">{text.observerTitle}</strong>
            <p>
              {call.observerInvite.accepted
                ? text.observerWaiting
                : text.observerDescription}
            </p>
            {observerError && <p role="alert">{text.observerError}</p>}
          </div>
          {!call.observerInvite.accepted && (
            <div className={styles.observerActions}>
              <button
                type="button"
                disabled={observerActionBusy}
                onClick={() => void respondToObserverRequest(true)}
              >
                {text.observerAccept}
              </button>
              <button
                type="button"
                disabled={observerActionBusy}
                onClick={() => void respondToObserverRequest(false)}
              >
                {text.observerDecline}
              </button>
            </div>
          )}
          {call.observerInvite.accepted && (
            <div className={styles.observerActions}>
              <button
                type="button"
                disabled={observerActionBusy}
                onClick={() => void respondToObserverRequest(false)}
              >
                {text.observerWithdraw}
              </button>
            </div>
          )}
        </section>
      )}
      {call.isObserverActive && (
        <div className={styles.observerActive} role="status" aria-live="polite">
          <span>{text.observerActive}</span>
          <button
            type="button"
            disabled={observerActionBusy}
            onClick={() => void stopObservation()}
          >
            {text.observerStop}
          </button>
          {observerError && <span role="alert">{text.observerError}</span>}
        </div>
      )}

      <div className={styles.workspace}>
        <section className={styles.mainColumn} aria-label={text.title}>
          <div className={styles.videoGrid}>
            <article className={`${styles.videoCard} ${styles.remoteCard}`}>
              <div className={styles.remotePreview}>
                {call.remoteStream && hasRemoteVideoTrack ? (
                  <video
                    ref={remoteVideoRef}
                    autoPlay
                    className={styles.video}
                    playsInline
                    muted
                  />
                ) : call.remoteStream ? (
                  <>
                    <video
                      ref={remoteVideoRef}
                      autoPlay
                      aria-hidden="true"
                      className={styles.audioOnlyMedia}
                      muted
                      playsInline
                    />
                    <span className={styles.previewIcon} aria-hidden="true">
                      <Mic size={26} />
                    </span>
                    <p>{text.remoteAudioOnly}</p>
                  </>
                ) : call.status !== "idle" ? (
                  <>
                    <span className={styles.previewIcon} aria-hidden="true">
                      <Video size={30} />
                    </span>
                    <p>{text.waiting}</p>
                  </>
                ) : null}
                {call.status === "idle" && isMobileLayout && instructionPanel}
                <div className={styles.remoteTopline}>
                  <div className={styles.remotePeerIdentity}>
                    <CountryFlagIcon
                      className={styles.remotePeerFlag}
                      countryCode={peerCountryCode}
                      label={peerCountryName ?? text.unknownCountry}
                    />
                    <span className={styles.remotePeerDetails}>
                      <span className={styles.remotePeerName} dir="auto">
                        {peerDisplayName}
                      </span>
                      {peerCountryName && (
                        <span className={styles.remotePeerCountry} dir="auto">
                          {peerCountryName}
                        </span>
                      )}
                    </span>
                  </div>
                </div>
                <audio
                  ref={remoteAudioRef}
                  autoPlay
                  className={styles.audioOnlyMedia}
                  playsInline
                />
                <div
                  aria-hidden={!isPrivacyCurtainVisible}
                  className={`${styles.privacyCurtain} ${
                    isPrivacyCurtainVisible ? styles.privacyCurtainVisible : ""
                  }`}
                  role={isPrivacyCurtainVisible ? "status" : undefined}
                >
                  <span className={styles.privacySpinner} aria-hidden="true" />
                  <span>{connectionLabel}</span>
                </div>
                <svg
                  aria-hidden="true"
                  className={styles.remoteWatermark}
                  direction="ltr"
                  viewBox="0 0 190 40"
                  xmlns="http://www.w3.org/2000/svg"
                >
                  <rect x="3" y="4" width="32" height="32" rx="9" fill="#1b3d34" />
                  <path
                    d="M12 20.5 26 14l-4.5 14-3-5.2-6.5-2.3Zm10.5-3L18.5 22"
                    fill="none"
                    stroke="#fff"
                    strokeLinecap="round"
                    strokeLinejoin="round"
                    strokeWidth="1.8"
                  />
                  <text
                    direction="ltr"
                    fill="#fff"
                    fontFamily="system-ui, -apple-system, 'Segoe UI', sans-serif"
                    fontSize="16"
                    fontWeight="760"
                    letterSpacing=".12"
                    unicodeBidi="isolate"
                    x="44"
                    y="26"
                  >
                    WANAS VIDEO
                  </text>
                </svg>
                {hasStatusNotice && (
                  <div className={styles.noticeStack} role="status">
                    {callError && <p className={styles.notice}>{callError}</p>}
                    {callError &&
                      call.errorDiagnostic &&
                      process.env.NODE_ENV === "development" && (
                        <p className={styles.notice}>{call.errorDiagnostic}</p>
                      )}
                    {call.isRetryingSignaling && (
                      <p className={styles.notice}>{text.signalingRetrying}</p>
                    )}
                    {call.mediaNotice && (
                      <p className={styles.notice}>
                        {call.mediaNotice === "audio-only"
                          ? text.audioOnlyNotice
                          : call.mediaNotice === "fake-camera"
                            ? text.fakeCameraNotice
                            : text.videoOnlyNotice}
                      </p>
                    )}
                    {call.notice === "blocked" && (
                      <p className={styles.notice}>{text.blockedNotice}</p>
                    )}
                    {call.notice === "preference-fallback" && (
                      <p className={styles.notice}>{text.preferenceFallback}</p>
                    )}
                    {draftMessage.trim().length > 2000 && (
                      <p className={styles.notice}>{text.messageTooLong}</p>
                    )}
                  </div>
                )}
                <div className={styles.remoteBottomRail}>
                  <div
                    className={styles.remoteAudioControl}
                  >
                    <button
                      aria-label={isRemoteMuted ? text.unmuteRemote : text.muteRemote}
                      aria-pressed={isRemoteMuted}
                      className={styles.volumeButton}
                      onClick={() => {
                        setIsRemoteMuted((current) => !current);
                        resumeRemoteAudio();
                      }}
                      type="button"
                    >
                      {isRemoteMuted || remoteVolume === 0 ? (
                        <VolumeX size={18} aria-hidden="true" />
                      ) : (
                        <Volume2 size={18} aria-hidden="true" />
                      )}
                    </button>
                    <label className={styles.volumeSlider}>
                      <span className={styles.visuallyHidden}>
                        {text.remoteVolume}
                      </span>
                      <input
                        aria-label={text.remoteVolume}
                        max={100}
                        min={0}
                        onChange={(event) => {
                          setRemoteVolume(Number(event.target.value));
                          resumeRemoteAudio();
                        }}
                        type="range"
                        value={remoteVolume}
                      />
                    </label>
                  </div>
                  <button
                    aria-label={text.report}
                    className={styles.reportButton}
                    disabled={!hasCall}
                    onClick={handleReport}
                    title={!hasCall ? text.reportDisabled : undefined}
                    type="button"
                  >
                    <Flag size={16} aria-hidden="true" />
                    <span>{text.report}</span>
                  </button>
                </div>
              </div>
            </article>

            <article className={`${styles.videoCard} ${styles.localCard}`}>
              <div className={styles.localPreview}>
                {call.status === "idle" && !isMobileLayout ? (
                  instructionPanel
                ) : call.status === "idle" ? (
                  <span className={styles.previewIcon} aria-hidden="true">
                    <Camera size={22} />
                  </span>
                ) : call.localStream && hasLocalVideoTrack && isCameraOn ? (
                  <video
                    ref={localVideoRef}
                    autoPlay
                    className={styles.video}
                    muted
                    playsInline
                  />
                ) : (
                  <div className={styles.cameraPlaceholder}>
                    <span className={styles.previewIcon} aria-hidden="true">
                      {isCameraOn ? <Camera size={28} /> : <CameraOff size={28} />}
                    </span>
                    <p>
                      {call.mediaNotice === "audio-only"
                        ? text.audioOnlyLocal
                        : text.cameraPlaceholder}
                    </p>
                  </div>
                )}
                <span className={styles.localLabel}>{text.you}</span>
              </div>
              <div className={styles.deviceControls}>
                <button
                  aria-label={`${text.camera}: ${isCameraOn ? text.cameraOn : text.cameraOff}`}
                  aria-pressed={isCameraOn}
                  className={isCameraOn ? styles.deviceButton : styles.deviceOff}
                  disabled={Boolean(call.localStream && !hasLocalVideoTrack)}
                  onClick={toggleCamera}
                  type="button"
                >
                  {isCameraOn ? <Camera size={17} /> : <CameraOff size={17} />}
                  <span>{isCameraOn ? text.cameraOn : text.cameraOff}</span>
                </button>
                <button
                  aria-label={`${text.microphone}: ${isMicOn ? text.microphoneOn : text.microphoneOff}`}
                  aria-pressed={isMicOn}
                  className={isMicOn ? styles.deviceButton : styles.deviceOff}
                  disabled={Boolean(call.localStream && !hasLocalAudioTrack)}
                  onClick={toggleMicrophone}
                  type="button"
                >
                  {isMicOn ? <Mic size={17} /> : <MicOff size={17} />}
                  <span>{isMicOn ? text.microphoneOn : text.microphoneOff}</span>
                </button>
                {call.canStartAudioOnly && (
                  <button
                    className={styles.audioOnlyButton}
                    disabled={call.status !== "idle"}
                    onClick={startAudioOnlyMatch}
                    type="button"
                  >
                    <Mic size={16} aria-hidden="true" />
                    <span>{text.audioOnlyButton}</span>
                  </button>
                )}
                {callError && call.status === "idle" && (
                  <button
                    className={styles.retryButton}
                    onClick={startVideoMatch}
                    type="button"
                  >
                    <LoaderCircle size={16} aria-hidden="true" />
                    <span>{text.retry}</span>
                  </button>
                )}
              </div>
            </article>
          </div>

        </section>

        <aside className={styles.chatCard} aria-label={text.chat}>
          <div className={styles.chatHeading}>
            <span className={styles.chatIcon} aria-hidden="true">
              <MessageCircle size={18} />
            </span>
            <h2>{text.chat}</h2>
            {isMobileLayout && hasCall && (
              <span className={styles.chatPeerIdentity}>
                <CountryFlagIcon
                  className={styles.peerFlag}
                  countryCode={peerCountryCode}
                  label={peerCountryName ?? text.unknownCountry}
                />
                <span className={styles.chatPeerName} dir="auto">
                  {peerDisplayName}
                </span>
              </span>
            )}
            <span
              className={
                call.status === "connected"
                  ? `${styles.chatStatus} ${styles.chatStatusConnected}`
                  : styles.chatStatus
              }
              role="status"
            >
              <span className={styles.readyDot} />
              {connectionLabel}
            </span>
            {isMobileLayout && hasCall && (
              <div className={styles.mobileQuickControls}>
                <button
                  aria-label={`${text.camera}: ${isCameraOn ? text.cameraOn : text.cameraOff}`}
                  aria-pressed={isCameraOn}
                  className={isCameraOn ? styles.deviceButton : styles.deviceOff}
                  disabled={!hasLocalVideoTrack}
                  onClick={toggleCamera}
                  type="button"
                >
                  {isCameraOn ? (
                    <Camera size={16} aria-hidden="true" />
                  ) : (
                    <CameraOff size={16} aria-hidden="true" />
                  )}
                </button>
                <button
                  aria-label={`${text.microphone}: ${isMicOn ? text.microphoneOn : text.microphoneOff}`}
                  aria-pressed={isMicOn}
                  className={isMicOn ? styles.deviceButton : styles.deviceOff}
                  disabled={!hasLocalAudioTrack}
                  onClick={toggleMicrophone}
                  type="button"
                >
                  {isMicOn ? (
                    <Mic size={16} aria-hidden="true" />
                  ) : (
                    <MicOff size={16} aria-hidden="true" />
                  )}
                </button>
              </div>
            )}
          </div>
          <div className={styles.chatMessages} aria-live="polite">
            {visibleMessages.length ? (
              visibleMessages.map((message) => (
                <p
                  className={
                    message.mine ? styles.ownMessage : styles.partnerMessage
                  }
                  key={message.id}
                >
                  {message.text}
                </p>
              ))
            ) : (
              <p className={styles.chatPlaceholder}>
                {call.status === "connected"
                  ? text.chatActivePlaceholder
                  : text.chatPlaceholder}
              </p>
            )}
          </div>
        </aside>
      </div>

      <footer
        className={styles.actionBar}
        data-status={call.status}
        data-preferences-open={
          preferencesPopupState !== "closed" ? "true" : undefined
        }
      >
        <div className={styles.primaryControls}>
          {call.status === "idle" ? (
            <button
              className={styles.startButton}
              onClick={startVideoMatch}
              type="button"
            >
              <Play size={18} aria-hidden="true" />
              <span>{text.start}</span>
            </button>
          ) : (
            <button
              className={styles.startButton}
              disabled={call.status === "requesting" || call.status === "ending"}
              onClick={handleSkip}
              title={`${text.skip} (Esc)`}
              type="button"
            >
              {call.status === "searching" || call.status === "connecting" ? (
                <LoaderCircle className={styles.actionSpinner} size={18} />
              ) : (
                <SkipForward size={18} aria-hidden="true" />
              )}
              <span>{text.skip}</span>
              <kbd className={styles.escapeHint}>Esc</kbd>
            </button>
          )}
        </div>
        {(hasCall || call.status === "searching") && (
          <button
            aria-label={text.endCall}
            className={`${styles.endCallButton} ${styles.actionEndCallButton}`}
            onClick={handleEndCall}
            title={text.endCall}
            type="button"
          >
            <PhoneOff size={17} aria-hidden="true" />
            <span>{text.endCall}</span>
          </button>
        )}
        <div className={styles.smartActions}>
          <button
            aria-expanded={preferencesPopupState === "open"}
            aria-controls="video-match-preferences"
            aria-label={
              activePreferenceCount
                ? `${text.smartMatch} (${activePreferenceCount})`
                : text.smartMatch
            }
            className={styles.smartButton}
            disabled={call.status !== "idle"}
            onClick={togglePreferencesPopup}
            ref={preferencesButtonRef}
            type="button"
          >
            <Globe size={17} aria-hidden="true" />
            <span>{text.smartMatch}</span>
            {activePreferenceCount > 0 && (
              <span aria-hidden="true" className={styles.preferenceBadge}>
                {activePreferenceCount}
              </span>
            )}
          </button>
          {preferencesPopupState !== "closed" && (
              <section
                aria-labelledby="video-match-preferences-title"
                className={`${styles.preferencesPopover} ${
                  preferencesPopupState === "closing"
                    ? styles.preferencesPopoverClosing
                    : ""
                }`}
                id="video-match-preferences"
                onAnimationEnd={handlePreferencesAnimationEnd}
                ref={preferencesPopoverRef}
                role="dialog"
              >
                <div className={styles.preferencesHeader}>
                  <h2 id="video-match-preferences-title">
                    <Globe size={16} aria-hidden="true" />
                    {text.preferencesTitle}
                  </h2>
                  <button
                    aria-label={text.closePreferences}
                    className={styles.preferencesCloseButton}
                    onClick={closePreferencesPopup}
                    type="button"
                  >
                    <X size={15} aria-hidden="true" />
                  </button>
                </div>
                <div
                  aria-label={text.preferencesTitle}
                  className={styles.preferencesTabs}
                  role="group"
                >
                  <button
                    aria-pressed={preferencesTab === "language"}
                    className={
                      preferencesTab === "language"
                        ? styles.preferencesTabActive
                        : ""
                    }
                    onClick={() => setPreferencesTab("language")}
                    type="button"
                  >
                    {text.languageTab}
                  </button>
                  <button
                    aria-pressed={preferencesTab === "country"}
                    className={
                      preferencesTab === "country"
                        ? styles.preferencesTabActive
                        : ""
                    }
                    onClick={() => setPreferencesTab("country")}
                    type="button"
                  >
                    {text.countryTab}
                  </button>
                </div>
                <label className={styles.multiSelectToggle}>
                  <span>{text.multiSelect}</span>
                  <input
                    checked={isMultipleSelection}
                    onChange={toggleMultipleSelection}
                    type="checkbox"
                  />
                  <span aria-hidden="true" className={styles.multiSelectTrack}>
                    <span />
                  </span>
                </label>
                <div className={styles.preferencePicker}>
                  <button
                    aria-pressed={
                      preferencesTab === "language"
                        ? draftLanguages.length === 0
                        : draftCountries.length === 0
                    }
                    className={styles.preferencesAllButton}
                    onClick={clearCurrentPreference}
                    type="button"
                  >
                    <Globe2 size={16} aria-hidden="true" />
                    <span>
                      {preferencesTab === "language"
                        ? text.languageAny
                        : text.all}
                    </span>
                  </button>
                  <div
                    aria-label={
                      preferencesTab === "language"
                        ? text.preferredLanguage
                        : text.preferredCountry
                    }
                    className={`${styles.preferenceGrid} ${
                      preferencesTab === "country"
                        ? styles.countryPreferenceGrid
                        : styles.languagePreferenceGrid
                    }`}
                    role="group"
                  >
                    {(preferencesTab === "language"
                      ? LANGUAGE_OPTIONS
                      : COUNTRY_OPTIONS
                    ).map((option) => {
                      const selected =
                        preferencesTab === "language"
                          ? draftLanguages.includes(option.value)
                          : draftCountries.includes(option.value);
                      return (
                        <button
                          aria-pressed={selected}
                          className={`${styles.preferenceOption} ${
                            selected ? styles.preferenceOptionSelected : ""
                          }`}
                          key={option.value}
                          onClick={() => {
                            if (preferencesTab === "language") {
                              chooseLanguage(option.value);
                            } else {
                              chooseCountry(option.value);
                            }
                          }}
                          title={option.labels[locale]}
                          type="button"
                        >
                          {preferencesTab === "country" && (
                            <CountryFlagIcon
                              className={styles.countryFlag}
                              countryCode={option.value}
                            />
                          )}
                          <span>{option.labels[locale]}</span>
                        </button>
                      );
                    })}
                  </div>
                </div>
                <div className={styles.preferencesActions}>
                  <button onClick={applyMatchPreferences} type="button">
                    {text.applyPreferences}
                  </button>
                  <button onClick={resetMatchPreferences} type="button">
                    {text.resetPreferences}
                  </button>
                </div>
              </section>
          )}
        </div>
        <form className={styles.chatComposer} onSubmit={handleSendMessage}>
          <input
            aria-label={text.messagePlaceholder}
            disabled={!hasCall}
            maxLength={2000}
            onChange={(event) => setDraftMessage(event.target.value)}
            placeholder={text.messagePlaceholder}
            value={draftMessage}
            type="text"
          />
          <button aria-label={text.send} disabled={!hasCall} type="submit">
            <MessageCircle size={17} aria-hidden="true" />
            <span>{text.send}</span>
          </button>
        </form>
      </footer>

      {isReportDialogOpen && (
        <div className={styles.reportDialogBackdrop}>
          <section
            aria-describedby="video-report-description"
            aria-labelledby="video-report-title"
            aria-modal="true"
            className={styles.reportDialog}
            onKeyDown={(event) => {
              if (event.key === "Escape") {
                event.preventDefault();
                event.stopPropagation();
              }
              if (event.key === "Escape" && !isReporting) {
                closeReportDialog();
              }
            }}
            role="dialog"
          >
            <h2 id="video-report-title">{text.reportDialogTitle}</h2>
            <p id="video-report-description">{text.reportDialogDescription}</p>
            <form onSubmit={submitReport}>
              <div className={styles.reportPeer}>
                <span>{text.reportPeerLabel}</span>
                <strong dir="auto">{peerDisplayName}</strong>
                <span dir="auto">{peerCountryName ?? text.unknownCountry}</span>
              </div>
              <div
                aria-label={text.reportImageAlt}
                className={styles.reportCarousel}
                role="group"
              >
                <div className={styles.reportImageFrame}>
                  {reportScreenshots[reportScreenshotIndex] ? (
                    <Image
                      alt={text.reportImageAlt}
                      className={styles.reportImage}
                      fill
                      unoptimized
                      src={reportScreenshots[reportScreenshotIndex]}
                    />
                  ) : isCapturingReportScreenshots ? (
                    <span className={styles.reportScreenshotStatus} role="status">
                      <LoaderCircle
                        aria-hidden="true"
                        className={styles.actionSpinner}
                        size={18}
                      />
                      {text.reportPreparingScreenshots}
                    </span>
                  ) : (
                    <span className={styles.reportScreenshotStatus} role="status">
                      {text.reportNoScreenshots}
                    </span>
                  )}
                </div>
                <div className={styles.reportScreenshotNavigation}>
                  <button
                    disabled={
                      isCapturingReportScreenshots ||
                      reportScreenshotIndex === 0
                    }
                    onClick={() =>
                      setReportScreenshotIndex((current) =>
                        Math.max(0, current - 1),
                      )
                    }
                    type="button"
                  >
                    {text.reportPrevious}
                  </button>
                  <span aria-live="polite">
                    {reportScreenshots.length
                      ? reportScreenshotIndex + 1
                      : 1}{" "}
                    / {reportScreenshots.length || 1}
                  </span>
                  <button
                    disabled={
                      isCapturingReportScreenshots ||
                      reportScreenshotIndex >= reportScreenshots.length - 1
                    }
                    onClick={() =>
                      setReportScreenshotIndex((current) =>
                        Math.min(reportScreenshots.length - 1, current + 1),
                      )
                    }
                    type="button"
                  >
                    {text.reportNext}
                  </button>
                </div>
              </div>
              <label htmlFor="video-report-reason">{text.reportReasonLabel}</label>
              <select
                autoFocus
                disabled={isReporting || isCapturingReportScreenshots}
                id="video-report-reason"
                onChange={(event) => setReportReason(event.target.value)}
                value={reportReason}
              >
                <option value="harassment">{text.reportReasonHarassment}</option>
                <option value="sexual">{text.reportReasonSexual}</option>
                <option value="hate">{text.reportReasonHate}</option>
                <option value="spam">{text.reportReasonSpam}</option>
                <option value="other">{text.reportReasonOther}</option>
              </select>
              <label className={styles.reportBlockOption}>
                <input
                  checked={blockReportedUser}
                  disabled={isReporting || isCapturingReportScreenshots}
                  onChange={(event) =>
                    setBlockReportedUser(event.target.checked)
                  }
                  type="checkbox"
                />
                <span>{text.reportBlockUser}</span>
              </label>
              {reportError && (
                <p className={styles.reportError} role="alert">
                  {reportError}
                </p>
              )}
              <div className={styles.reportDialogActions}>
                <button
                  className={styles.reportCancelButton}
                  disabled={isReporting}
                  onClick={() => closeReportDialog()}
                  type="button"
                >
                  {text.reportCancel}
                </button>
                <button
                  className={styles.reportSubmitButton}
                  disabled={
                    !hasCall || isReporting || isCapturingReportScreenshots
                  }
                  type="submit"
                >
                  {isReporting && (
                    <LoaderCircle
                      aria-hidden="true"
                      className={styles.actionSpinner}
                      size={16}
                    />
                  )}
                  {text.reportSubmit}
                </button>
              </div>
            </form>
          </section>
        </div>
      )}

      {leaveToast && (
        <div
          aria-live="polite"
          className={styles.leaveToast}
          data-state={leaveToast.state}
          role="status"
        >
          {leaveToast.message}
        </div>
      )}
    </main>
  );
}
