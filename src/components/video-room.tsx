"use client";

import {
  Camera,
  CameraOff,
  ChevronDown,
  Flag,
  Globe2,
  MessageCircle,
  Mic,
  MicOff,
  PhoneOff,
  Play,
  ShieldCheck,
  SkipForward,
  Sparkles,
  Video,
  Volume2,
  VolumeX,
} from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import ThemeToggle from "@/components/theme-toggle";
import type { Locale } from "@/lib/locale";
import BrandMark from "./brand-mark";
import useVideoCall from "./use-video-call";
import styles from "./video-room.module.css";

const INTEREST_IDS = ["music", "travel", "movies", "technology", "culture"];

function getCountryFlag(countryCode?: string): string | null {
  if (!countryCode || !/^[A-Z]{2}$/.test(countryCode)) return null;
  return String.fromCodePoint(
    ...Array.from(countryCode, (letter) => 127397 + letter.charCodeAt(0)),
  );
}

const copy = {
  ar: {
    title: "وَنَس فيديو",
    subtitle: "لقاءات عفوية، بأمان واحترام",
    otherPerson: "الطرف الآخر",
    anonymous: "مجهول",
    unknownCountry: "بلد غير محدد",
    waiting: "اضغط ابدأ للبحث عن طرف آخر",
    ageNotice: "للبالغين 18 عامًا فأكثر فقط. التزم بإرشادات المجتمع واحترم خصوصية الطرف الآخر.",
    report: "إبلاغ",
    you: "أنت",
    cameraPlaceholder: "ستظهر صورتك هنا بعد السماح باستخدام الكاميرا",
    microphone: "الميكروفون",
    camera: "الكاميرا",
    interests: "اهتماماتك",
    interestList: ["موسيقى", "سفر", "أفلام", "تقنية", "ثقافة"],
    start: "ابدأ",
    requesting: "جارٍ طلب الإذن...",
    searching: "جارٍ البحث عن طرف...",
    connecting: "جارٍ الاتصال...",
    connected: "متصل",
    skip: "تخطي والبحث مجددًا",
    endCall: "إنهاء المكالمة",
    smartMatch: "مطابقة ذكية",
    chat: "الدردشة",
    toggleChat: "فتح أو إغلاق الدردشة",
    closeChat: "إغلاق الدردشة",
    chatPlaceholder: "ستظهر الرسائل هنا عند بدء المحادثة",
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
    blockedNotice: "تم إنهاء المكالمة وحجب هذا الطرف خلال الجلسة.",
    send: "إرسال",
    messageTooLong: "الرسالة أطول من الحد المسموح.",
  },
  en: {
    title: "WANAS Video",
    subtitle: "Spontaneous conversations, with care and respect",
    otherPerson: "Your match",
    anonymous: "Anonymous",
    unknownCountry: "Country not specified",
    waiting: "Press Start to find another person",
    ageNotice: "For adults 18 and over only. Follow community guidelines and respect your match's privacy.",
    report: "Report",
    you: "You",
    cameraPlaceholder: "Your preview will appear here after camera access is allowed",
    microphone: "Microphone",
    camera: "Camera",
    interests: "Your interests",
    interestList: ["Music", "Travel", "Movies", "Technology", "Culture"],
    start: "Start",
    requesting: "Requesting permission...",
    searching: "Finding someone...",
    connecting: "Connecting...",
    connected: "Connected",
    skip: "Skip and find next",
    endCall: "End call",
    smartMatch: "Smart Match",
    chat: "Chat",
    toggleChat: "Open or close chat",
    closeChat: "Close chat",
    chatPlaceholder: "Messages will appear here when a conversation starts",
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
    blockedNotice: "The call ended and this person is blocked for this session.",
    send: "Send",
    messageTooLong: "The message exceeds the allowed length.",
  },
  fr: {
    title: "WANAS Vidéo",
    subtitle: "Des rencontres spontanées, dans le respect et la sécurité",
    otherPerson: "Votre partenaire",
    anonymous: "Anonyme",
    unknownCountry: "Pays non précisé",
    waiting: "Appuyez sur Démarrer pour trouver une personne",
    ageNotice: "Réservé aux adultes de 18 ans et plus. Respectez les règles de la communauté et la vie privée de votre partenaire.",
    report: "Signaler",
    you: "Vous",
    cameraPlaceholder: "Votre aperçu apparaîtra ici après l'autorisation de la caméra",
    microphone: "Microphone",
    camera: "Caméra",
    interests: "Vos centres d'intérêt",
    interestList: ["Musique", "Voyage", "Cinéma", "Technologie", "Culture"],
    start: "Démarrer",
    requesting: "Demande d'autorisation...",
    searching: "Recherche d'une personne...",
    connecting: "Connexion...",
    connected: "Connecté",
    skip: "Passer et rechercher",
    endCall: "Terminer l'appel",
    smartMatch: "Mise en relation intelligente",
    chat: "Discussion",
    toggleChat: "Ouvrir ou fermer la discussion",
    closeChat: "Fermer la discussion",
    chatPlaceholder: "Les messages apparaîtront ici au début de la conversation",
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
    blockedNotice: "L'appel est terminé et cette personne est bloquée pour cette session.",
    send: "Envoyer",
    messageTooLong: "Le message dépasse la longueur autorisée.",
  },
} satisfies Record<Locale, Record<string, string | string[]>>;

type VideoRoomProps = {
  locale: Locale;
};

export default function VideoRoom({ locale }: VideoRoomProps) {
  const text = copy[locale];
  const localVideoRef = useRef<HTMLVideoElement>(null);
  const remoteVideoRef = useRef<HTMLVideoElement>(null);
  const remoteAudioRef = useRef<HTMLAudioElement>(null);
  const remoteAudioContextRef = useRef<AudioContext | null>(null);
  const remoteGainRef = useRef<GainNode | null>(null);
  const [remoteVolume, setRemoteVolume] = useState(100);
  const [isRemoteMuted, setIsRemoteMuted] = useState(false);
  const [isChatOpen, setIsChatOpen] = useState(false);
  const [isMobileLayout, setIsMobileLayout] = useState(false);
  const [draftMessage, setDraftMessage] = useState("");
  const [isMicOn, setIsMicOn] = useState(true);
  const [isCameraOn, setIsCameraOn] = useState(true);
  const [selectedInterests, setSelectedInterests] = useState<string[]>([]);
  const call = useVideoCall();
  const hasCall = call.status === "connecting" || call.status === "connected";
  const hasLocalVideoTrack =
    call.localStream?.getVideoTracks().some((track) => track.readyState === "live") ??
    false;
  const hasLocalAudioTrack =
    call.localStream?.getAudioTracks().some((track) => track.readyState === "live") ??
    false;
  const hasRemoteVideoTrack =
    call.remoteStream?.getVideoTracks().some((track) => track.readyState === "live") ??
    false;

  useEffect(() => {
    const mobileQuery = window.matchMedia("(max-width: 620px)");
    const updateLayout = () => {
      setIsMobileLayout(mobileQuery.matches);
      setIsChatOpen(false);
    };
    updateLayout();
    mobileQuery.addEventListener("change", updateLayout);
    return () => mobileQuery.removeEventListener("change", updateLayout);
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

  const toggleInterest = (interest: string) => {
    setSelectedInterests((current) =>
      current.includes(interest)
        ? current.filter((item) => item !== interest)
        : [...current, interest],
    );
  };

  const handleSendMessage = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (draftMessage.trim().length > 2000) return;
    if (await call.sendMessage(draftMessage)) setDraftMessage("");
  };

  const handleSkip = () => {
    setDraftMessage("");
    setIsChatOpen(false);
    void call.skip();
  };

  const handleEndCall = () => {
    setDraftMessage("");
    setIsChatOpen(false);
    void call.endCall();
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

  return (
    <main
      className={styles.page}
      data-status={call.status}
      dir={locale === "ar" ? "rtl" : "ltr"}
    >
      <header className={styles.header}>
        <div className={styles.brand}>
          <span className={styles.brandIcon} aria-hidden="true">
            <Video size={20} />
          </span>
          <div>
            <h1>{text.title}</h1>
            <p>{text.subtitle}</p>
          </div>
        </div>
        <div className={styles.headerActions}>
          <span className={styles.readyBadge}>
            <span className={styles.readyDot} />
            {connectionLabel}
          </span>
          {call.usingFakeCamera && (
            <span className={styles.fakeCameraBadge} role="status">
              {text.fakeCameraBadge}
            </span>
          )}
          <ThemeToggle />
        </div>
      </header>

      <div className={styles.workspace}>
        <section className={styles.mainColumn} aria-label={text.title}>
          <div className={styles.videoGrid}>
            <article className={`${styles.videoCard} ${styles.remoteCard}`}>
              <div className={`${styles.cardHeading} ${styles.peerCardHeading}`}>
                <div className={styles.peerHeadingDetails}>
                  <span>{text.otherPerson}</span>
                  {hasCall && (
                    <span className={styles.peerIdentityBadge}>
                      <span
                        aria-label={
                          call.remotePeerProfile?.countryCode ??
                          text.unknownCountry
                        }
                        className={styles.peerFlag}
                        role="img"
                      >
                        {getCountryFlag(call.remotePeerProfile?.countryCode) ?? (
                          <Globe2 size={14} aria-hidden="true" />
                        )}
                      </span>
                      <span className={styles.peerName} dir="auto">
                        {call.remotePeerProfile?.isAnonymous
                          ? text.anonymous
                          : call.remotePeerProfile?.name ?? text.anonymous}
                      </span>
                    </span>
                  )}
                </div>
              </div>
              <div className={styles.remotePreview}>
                {call.remoteStream && hasRemoteVideoTrack ? (
                  <video
                    ref={remoteVideoRef}
                    autoPlay
                    className={styles.video}
                    playsInline
                    muted
                  />
                ) : (
                  <>
                    {call.remoteStream && (
                      <video
                        ref={remoteVideoRef}
                        autoPlay
                        aria-hidden="true"
                        className={styles.audioOnlyMedia}
                        muted
                        playsInline
                      />
                    )}
                    <span className={styles.previewIcon} aria-hidden="true">
                      {call.remoteStream ? <Mic size={26} /> : <Video size={30} />}
                    </span>
                    <p>
                      {call.remoteStream ? text.remoteAudioOnly : text.waiting}
                    </p>
                  </>
                )}
                <span className={styles.watermark} aria-hidden="true">
                  <BrandMark size={24} />
                </span>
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
                <div className={styles.remoteAudioControl}>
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
                    {isRemoteMuted ? (
                      <VolumeX size={17} aria-hidden="true" />
                    ) : (
                      <Volume2 size={17} aria-hidden="true" />
                    )}
                  </button>
                  <label className={styles.volumeSlider}>
                    <span className={styles.visuallyHidden}>{text.remoteVolume}</span>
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
                  <span className={styles.volumeValue} aria-hidden="true">
                    {remoteVolume}%
                  </span>
                  <span
                    className={styles.audioWave}
                    data-active={!isRemoteMuted && remoteVolume > 0}
                    aria-hidden="true"
                  >
                    <i />
                    <i />
                    <i />
                    <i />
                  </span>
                </div>
              </div>
              <div className={styles.ageNotice}>
                <ShieldCheck size={17} aria-hidden="true" />
                <p>{text.ageNotice}</p>
              </div>
            </article>

            <article className={`${styles.videoCard} ${styles.localCard}`}>
              <div className={styles.cardHeading}>
                <span>{text.you}</span>
                <span className={styles.connectionBadge}>
                  {call.localStream ? connectionLabel : text.disconnected}
                </span>
              </div>
              <div className={styles.localPreview}>
                {call.localStream && hasLocalVideoTrack && isCameraOn ? (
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
              </div>
            </article>
          </div>

          <section className={styles.matchingCard} aria-label={text.interests}>
            <div className={styles.interestHeading}>
              <div>
                <h2>{text.interests}</h2>
                <p>{text.interestList.join(" · ")}</p>
              </div>
              <Sparkles size={20} aria-hidden="true" />
            </div>
            <div className={styles.interestList}>
              {text.interestList.map((interest, index) => {
                const interestId = INTEREST_IDS[index];
                return (
                  <button
                    aria-pressed={selectedInterests.includes(interestId)}
                    className={
                      selectedInterests.includes(interestId)
                        ? styles.interestSelected
                        : styles.interestChip
                    }
                    key={interestId}
                    onClick={() => toggleInterest(interestId)}
                    type="button"
                  >
                    {interest}
                  </button>
                );
              })}
            </div>
            <div className={styles.matchActions}>
              <button
                aria-label={text.microphone}
                aria-pressed={isMicOn}
                className={isMicOn ? styles.deviceButton : styles.deviceOff}
                disabled={Boolean(call.localStream && !hasLocalAudioTrack)}
                onClick={toggleMicrophone}
                type="button"
              >
                {isMicOn ? <Mic size={17} /> : <MicOff size={17} />}
                <span>{text.microphone}</span>
              </button>
              <button
                aria-label={text.camera}
                aria-pressed={isCameraOn}
                className={isCameraOn ? styles.deviceButton : styles.deviceOff}
                disabled={Boolean(call.localStream && !hasLocalVideoTrack)}
                onClick={toggleCamera}
                type="button"
              >
                {isCameraOn ? <Camera size={17} /> : <CameraOff size={17} />}
                <span>{text.camera}</span>
              </button>
              <button
                className={styles.reportButton}
                disabled={!hasCall}
                onClick={() => void call.reportAndBlock()}
                type="button"
              >
                <Flag size={15} aria-hidden="true" />
                <span>{text.report}</span>
              </button>
              <button
                aria-expanded={isChatOpen}
                aria-label={text.toggleChat}
                className={styles.chatToggle}
                onClick={() => setIsChatOpen((current) => !current)}
                type="button"
              >
                <MessageCircle size={17} aria-hidden="true" />
                <span>{text.chat}</span>
              </button>
              <button
                className={styles.startButton}
                disabled={call.status !== "idle"}
                onClick={() => void call.start()}
                type="button"
              >
                <Play size={17} aria-hidden="true" />
                {call.status === "requesting"
                  ? text.requesting
                  : call.status === "searching"
                    ? text.searching
                    : call.status === "connecting"
                      ? text.connecting
                      : call.status === "connected"
                        ? text.connected
                        : text.start}
              </button>
              <button
                className={styles.secondaryButton}
                disabled={call.status === "idle" || call.status === "requesting"}
                onClick={handleSkip}
                type="button"
              >
                <SkipForward size={17} aria-hidden="true" />
                {text.skip}
              </button>
              {(hasCall || call.status === "searching") && (
                <button
                  className={styles.endCallButton}
                  onClick={handleEndCall}
                  type="button"
                >
                  <PhoneOff size={17} aria-hidden="true" />
                  {text.endCall}
                </button>
              )}
              <button
                className={styles.smartButton}
                disabled={call.status !== "idle" || selectedInterests.length === 0}
                onClick={() => void call.start(selectedInterests)}
                type="button"
              >
                <Sparkles size={17} aria-hidden="true" />
                {text.smartMatch}
              </button>
            </div>
            {callError && (
              <p className={styles.notice} role="status">
                {callError}
              </p>
            )}
            {call.isRetryingSignaling && (
              <p className={styles.notice} role="status" aria-live="polite">
                {text.signalingRetrying}
              </p>
            )}
            {call.mediaNotice && (
              <p className={styles.notice} role="status">
                {call.mediaNotice === "audio-only"
                  ? text.audioOnlyNotice
                  : call.mediaNotice === "fake-camera"
                    ? text.fakeCameraNotice
                    : text.videoOnlyNotice}
              </p>
            )}
            {call.canStartAudioOnly && (
              <button
                className={`${styles.secondaryButton} ${styles.audioOnlyButton}`}
                disabled={call.status !== "idle"}
                onClick={() =>
                  void call.startAudioOnly(selectedInterests)
                }
                type="button"
              >
                <Mic size={17} aria-hidden="true" />
                {text.audioOnlyButton}
              </button>
            )}
            {call.notice === "blocked" && (
              <p className={styles.notice} role="status">
                {text.blockedNotice}
              </p>
            )}
            {draftMessage.trim().length > 2000 && (
              <p className={styles.notice} role="status">
                {text.messageTooLong}
              </p>
            )}
          </section>
        </section>

        <aside
          aria-hidden={isMobileLayout && !isChatOpen}
          className={`${styles.chatCard} ${isChatOpen ? styles.chatOpen : ""}`}
          inert={isMobileLayout && !isChatOpen}
          aria-label={text.chat}
        >
          <div className={styles.chatHeading}>
            <span className={styles.chatIcon} aria-hidden="true">
              <MessageCircle size={18} />
            </span>
            <div>
              <h2>{text.chat}</h2>
              <p>{connectionLabel}</p>
            </div>
            <button
              aria-label={text.closeChat}
              className={styles.chatCloseButton}
              onClick={() => setIsChatOpen(false)}
              type="button"
            >
              <ChevronDown size={18} aria-hidden="true" />
            </button>
          </div>
          <div className={styles.chatMessages}>
            {call.messages.length ? (
              call.messages.map((message) => (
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
              <p>{text.chatPlaceholder}</p>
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
            </button>
          </form>
        </aside>
      </div>
    </main>
  );
}
