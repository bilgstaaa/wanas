"use client";

import type { RealtimeChannel } from "@supabase/supabase-js";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  getSupabaseClient,
  isSupabaseConfigured,
} from "@/lib/supabase";
import type { Database } from "@/lib/database.types";
import {
  createVideoIceRestartOffer,
  getVideoIceServers,
} from "@/lib/video-webrtc";
import {
  getOrCreateVisitorId,
  readOnboardingProfile,
  type OnboardingProfile,
} from "@/lib/onboarding";
import type { Locale } from "@/lib/locale";

type MatchRow =
  Database["public"]["Functions"]["start_video_matchmaking"]["Returns"][number];

type VideoMatchPreferences = {
  preferredLanguages: string[];
  preferredCountries: string[];
};

type VideoPeerProfile = {
  name?: string;
  isAnonymous: boolean;
  countryCode?: string;
};

type CallStatus =
  | "idle"
  | "requesting"
  | "searching"
  | "connecting"
  | "connected"
  | "ending";

type CallError =
  | "permission"
  | "unsupported"
  | "device-check"
  | "camera-unavailable"
  | "microphone-unavailable"
  | "devices-unavailable"
  | "media"
  | "supabase"
  | "signaling"
  | "network"
  | "expired";

type MediaNotice = "audio-only" | "video-only" | "fake-camera";

export type VideoChatMessage = {
  id: string;
  text: string;
  mine: boolean;
  sentAt: string;
};

type SignalMessage = {
  from: string;
  kind:
    | "ready"
    | "peer-profile"
    | "offer"
    | "answer"
    | "ice-candidate"
    | "hangup";
  description?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
  peerProfile?: VideoPeerProfile;
};

type ObserverInvite = {
  observerSessionId: string;
  expiresAt: string;
  accepted: boolean;
};

type ActiveMatch = {
  roomId: string;
  peerSessionId: string;
  peerUserId: string;
};

const SIGNALING_TOPIC_PREFIX = "wanas:video:";
const MAX_SIGNALING_RETRIES = 4;
const INITIAL_SIGNALING_RETRY_DELAY = 500;
const MAX_SIGNALING_RETRY_DELAY = 4_000;

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function normalizePeerName(value: unknown): string | undefined {
  if (typeof value !== "string") return undefined;
  const name = value.trim().slice(0, 40);
  return name || undefined;
}

function readPeerProfile(value: unknown): VideoPeerProfile | null {
  if (!isRecord(value) || typeof value.isAnonymous !== "boolean") return null;
  const name = normalizePeerName(value.name);
  const countryCode =
    typeof value.countryCode === "string" &&
    /^[A-Za-z]{2}$/.test(value.countryCode)
      ? value.countryCode.toUpperCase()
      : undefined;
  return {
    ...(name ? { name } : {}),
    isAnonymous: value.isAnonymous,
    ...(countryCode ? { countryCode } : {}),
  };
}

function createLocalPeerProfile(
  user: { is_anonymous?: boolean; user_metadata?: unknown },
  onboardingProfile: OnboardingProfile | null,
  countryCode?: string,
): VideoPeerProfile {
  let name: string | undefined;
  if (onboardingProfile) {
    if (onboardingProfile.showName) {
      name =
        normalizePeerName(onboardingProfile.username) ??
        normalizePeerName(onboardingProfile.displayName);
    }
  } else if (user.is_anonymous !== true && isRecord(user.user_metadata)) {
    const metadata = user.user_metadata;
    name =
      normalizePeerName(metadata.username) ??
      normalizePeerName(metadata.display_name) ??
      normalizePeerName(metadata.name) ??
      normalizePeerName(metadata.full_name);
  }
  return {
    ...(name ? { name } : {}),
    isAnonymous: !name,
    ...(countryCode && /^[A-Za-z]{2}$/.test(countryCode)
      ? { countryCode: countryCode.toUpperCase() }
      : {}),
  };
}

async function loadVisitorCountryCode(
  visitorId: string,
): Promise<string | undefined> {
  const params = new URLSearchParams({
    visitorId,
    purpose: "video-country",
  });
  try {
    const response = await fetch(`/api/onboarding?${params.toString()}`, {
      cache: "no-store",
      headers: { Accept: "application/json" },
    });
    if (!response.ok) {
      console.warn("Could not load visitor country for video identity", {
        status: response.status,
      });
      return undefined;
    }
    const result: unknown = await response.json();
    return isRecord(result) &&
      typeof result.countryCode === "string" &&
      /^[A-Za-z]{2}$/.test(result.countryCode)
      ? result.countryCode.toUpperCase()
      : undefined;
  } catch (error) {
    console.warn("Could not load visitor country for video identity", error);
    return undefined;
  }
}

function getRealtimeErrorReason(error: unknown): string | null {
  if (typeof error === "string" && error.trim()) return error.trim();
  if (
    isRecord(error) &&
    typeof error.message === "string" &&
    error.message.trim()
  ) {
    return error.message.trim();
  }
  return null;
}

function getSupabaseErrorFields(error: unknown) {
  const record = isRecord(error) ? error : {};
  return {
    code: typeof record.code === "string" ? record.code : null,
    message:
      typeof record.message === "string"
        ? record.message
        : error instanceof Error
          ? error.message
          : String(error),
    details: record.details ?? null,
    hint: record.hint ?? null,
  };
}

function getSupabaseErrorDiagnostic(error: unknown): string | null {
  const { code, message } = getSupabaseErrorFields(error);
  const diagnostic = [code ? `[${code}]` : null, message]
    .filter(Boolean)
    .join(" ");
  return diagnostic ? diagnostic.slice(0, 200) : null;
}

function isUnauthorizedRealtimeError(error: unknown, depth = 0): boolean {
  if (depth > 4) return false;
  if (typeof error === "string") {
    return /(unauthori[sz]ed|forbidden|(?:^|\D)(401|403|4401)(?:\D|$))/i.test(
      error,
    );
  }
  if (!isRecord(error)) return false;

  const details = [
    error.message,
    error.reason,
    error.code,
    error.status,
    error.statusCode,
  ]
    .filter(
      (value): value is string | number =>
        typeof value === "string" || typeof value === "number",
    )
    .join(" ");
  return (
    isUnauthorizedRealtimeError(details, depth + 1) ||
    isUnauthorizedRealtimeError(error.cause, depth + 1)
  );
}

async function syncRealtimeAuth(
  client: ReturnType<typeof getSupabaseClient>,
  expectedUserId: string,
  forceRefresh = false,
) {
  const {
    data: { session },
    error: sessionError,
  } = await client.auth.getSession();
  if (sessionError) throw sessionError;
  if (!session || session.user.id !== expectedUserId) {
    throw new Error("An authenticated video session is required.");
  }

  let activeSession = session;
  if (
    forceRefresh ||
    (session.expires_at && session.expires_at * 1000 <= Date.now() + 30_000)
  ) {
    const {
      data: { session: refreshedSession },
      error: refreshError,
    } = await client.auth.refreshSession();
    if (refreshError) throw refreshError;
    if (!refreshedSession || refreshedSession.user.id !== expectedUserId) {
      throw new Error("The video session could not be refreshed.");
    }
    activeSession = refreshedSession;
  }

  if (!activeSession.access_token.trim()) {
    throw new Error("The video session has no access token.");
  }
  await client.realtime.setAuth(activeSession.access_token);
}

async function sendRealtimeBroadcast(
  channel: RealtimeChannel,
  event: string,
  payload: object,
) {
  const result = await channel.httpSend(event, payload);
  if (!result.success) {
    throw new Error(
      `Realtime REST broadcast returned ${result.status}: ${result.error}`,
    );
  }
}

function getMediaErrorName(error: unknown): string | null {
  return isRecord(error) && typeof error.name === "string"
    ? error.name
    : null;
}

function isMediaDeviceUnavailable(error: unknown): boolean {
  return [
    "NotFoundError",
    "DevicesNotFoundError",
    "OverconstrainedError",
    "ConstraintNotSatisfiedError",
    "NotReadableError",
  ].includes(getMediaErrorName(error) ?? "");
}

function isMediaDeviceMissing(error: unknown): boolean {
  return [
    "NotFoundError",
    "DevicesNotFoundError",
    "OverconstrainedError",
    "ConstraintNotSatisfiedError",
  ].includes(getMediaErrorName(error) ?? "");
}

function getMediaCaptureError(
  error: unknown,
  unavailableError: CallError,
): CallError {
  const name = getMediaErrorName(error);
  if (
    name === "NotAllowedError" ||
    name === "PermissionDeniedError" ||
    name === "SecurityError"
  ) {
    return "permission";
  }
  return isMediaDeviceUnavailable(error) ? unavailableError : "media";
}

function createFakeCanvasStream(): MediaStream | null {
  if (typeof document === "undefined") return null;

  try {
    const canvas = document.createElement("canvas");
    canvas.width = 640;
    canvas.height = 480;
    const context = canvas.getContext("2d");
    if (!context || typeof canvas.captureStream !== "function") return null;

    const background = context.createLinearGradient(
      0,
      0,
      canvas.width,
      canvas.height,
    );
    background.addColorStop(0, "#173d35");
    background.addColorStop(1, "#10271f");
    context.fillStyle = background;
    context.fillRect(0, 0, canvas.width, canvas.height);
    context.strokeStyle = "#e2c58d";
    context.lineWidth = 3;
    context.strokeRect(20, 20, canvas.width - 40, canvas.height - 40);
    context.fillStyle = "#f5f0e6";
    context.textAlign = "center";
    context.font = "700 30px sans-serif";
    context.fillText("WANAS TEST CAMERA", canvas.width / 2, 220);
    context.font = "600 18px sans-serif";
    context.fillText("NO PHYSICAL CAMERA", canvas.width / 2, 260);

    const stream = canvas.captureStream(15);
    if (stream.getVideoTracks().length > 0) return stream;
    stream.getTracks().forEach((track) => track.stop());
  } catch {
    return null;
  }
  return null;
}

async function createFakeCameraMediaStream(
  mediaDevices: MediaDevices,
  includeAudio: boolean,
): Promise<{ stream: MediaStream; hasAudio: boolean } | null> {
  const fakeVideoStream = createFakeCanvasStream();
  if (!fakeVideoStream) return null;

  let audioTracks: MediaStreamTrack[] = [];
  if (includeAudio) {
    try {
      const audioStream = await mediaDevices.getUserMedia({
        audio: true,
        video: false,
      });
      audioTracks = audioStream.getAudioTracks();
    } catch (audioError) {
      console.warn("Could not enable microphone in fake camera test mode", audioError);
    }
  }

  const tracks = [...fakeVideoStream.getVideoTracks(), ...audioTracks];
  try {
    return {
      stream: new MediaStream(tracks),
      hasAudio: audioTracks.length > 0,
    };
  } catch (streamError) {
    tracks.forEach((track) => track.stop());
    console.warn("Could not create the fake camera test stream", streamError);
    return null;
  }
}

function readSignalMessage(value: unknown): SignalMessage | null {
  if (!isRecord(value) || typeof value.from !== "string") return null;
  if (value.kind === "ready") {
    const peerProfile = readPeerProfile(value.peerProfile);
    return {
      from: value.from,
      kind: value.kind,
      ...(peerProfile ? { peerProfile } : {}),
    };
  }
  if (value.kind === "hangup") {
    return { from: value.from, kind: value.kind };
  }
  if (value.kind === "peer-profile") {
    const peerProfile = readPeerProfile(value.peerProfile);
    return peerProfile
      ? { from: value.from, kind: value.kind, peerProfile }
      : null;
  }
  if (value.kind === "offer" || value.kind === "answer") {
    if (
      !isRecord(value.description) ||
      (value.description.type !== "offer" &&
        value.description.type !== "answer" &&
        value.description.type !== "pranswer" &&
        value.description.type !== "rollback") ||
      typeof value.description.sdp !== "string"
    ) {
      return null;
    }
    return {
      from: value.from,
      kind: value.kind,
      description: {
        type: value.description.type,
        sdp: value.description.sdp,
      },
    };
  }
  if (
    value.kind !== "ice-candidate" ||
    !isRecord(value.candidate) ||
    typeof value.candidate.candidate !== "string"
  ) {
    return null;
  }
  const candidate: RTCIceCandidateInit = {
    candidate: value.candidate.candidate,
  };
  if (typeof value.candidate.sdpMid === "string") {
    candidate.sdpMid = value.candidate.sdpMid;
  }
  if (typeof value.candidate.sdpMLineIndex === "number") {
    candidate.sdpMLineIndex = value.candidate.sdpMLineIndex;
  }
  if (typeof value.candidate.usernameFragment === "string") {
    candidate.usernameFragment = value.candidate.usernameFragment;
  }
  return { from: value.from, kind: value.kind, candidate };
}

function makeSessionId(): string {
  if (typeof crypto.randomUUID === "function") return crypto.randomUUID();

  const bytes = crypto.getRandomValues(new Uint8Array(16));
  bytes[6] = (bytes[6] & 0x0f) | 0x40;
  bytes[8] = (bytes[8] & 0x3f) | 0x80;
  const hex = Array.from(bytes, (byte) =>
    byte.toString(16).padStart(2, "0"),
  ).join("");
  return `${hex.slice(0, 8)}-${hex.slice(8, 12)}-${hex.slice(12, 16)}-${hex.slice(16, 20)}-${hex.slice(20)}`;
}

function getSessionId(): string {
  return makeSessionId();
}

function getExcludedSessionIds(sessions: ReadonlySet<string>): string[] {
  return [...sessions].slice(-100);
}

function readMatch(data: MatchRow[] | null): MatchRow | null {
  const row = data?.[0];
  if (
    !row ||
    (row.status !== "waiting" && row.status !== "matched") ||
    (row.status === "matched" &&
      (!row.room_id || !row.peer_session_id || !row.peer_user_id))
  ) {
    return null;
  }
  return row;
}

export default function useVideoCall(locale: Locale) {
  const [status, setStatus] = useState<CallStatus>("idle");
  const [error, setError] = useState<CallError | null>(null);
  const [errorDiagnostic, setErrorDiagnostic] = useState<string | null>(null);
  const [notice, setNotice] = useState<
    "blocked" | "preference-fallback" | null
  >(null);
  const [mediaNotice, setMediaNotice] = useState<MediaNotice | null>(null);
  const [canStartAudioOnly, setCanStartAudioOnly] = useState(false);
  const [usingFakeCamera, setUsingFakeCamera] = useState(false);
  const [isRetryingSignaling, setIsRetryingSignaling] = useState(false);
  const [localStream, setLocalStream] = useState<MediaStream | null>(null);
  const [remoteStream, setRemoteStream] = useState<MediaStream | null>(null);
  const [remotePeerProfile, setRemotePeerProfile] =
    useState<VideoPeerProfile | null>(null);
  const [observerInvite, setObserverInvite] = useState<ObserverInvite | null>(
    null,
  );
  const [isObserverActive, setIsObserverActive] = useState(false);
  const [messages, setMessages] = useState<VideoChatMessage[]>([]);

  const statusRef = useRef<CallStatus>("idle");
  const mountedRef = useRef(false);
  const operationRef = useRef(false);
  const isLeavingRef = useRef(false);
  const matchPollingTimerRef = useRef<number | null>(null);
  const sessionIdRef = useRef<string | null>(null);
  const userIdRef = useRef<string | null>(null);
  const clientRef = useRef<ReturnType<typeof getSupabaseClient> | null>(null);
  const localStreamRef = useRef<MediaStream | null>(null);
  const localPeerProfileRef = useRef<VideoPeerProfile>({
    isAnonymous: true,
  });
  const remoteStreamRef = useRef<MediaStream | null>(null);
  const peerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const channelRef = useRef<RealtimeChannel | null>(null);
  const observerChannelRef = useRef<RealtimeChannel | null>(null);
  const observerPeerConnectionRef = useRef<RTCPeerConnection | null>(null);
  const observerSessionIdRef = useRef<string | null>(null);
  const suppressedObserverSessionIdRef = useRef<string | null>(null);
  const matchRef = useRef<ActiveMatch | null>(null);
  const blockedPeersRef = useRef(new Set<string>());
  const interestsRef = useRef<string[]>([]);
  const preferencesRef = useRef<VideoMatchPreferences>({
    preferredLanguages: [],
    preferredCountries: [],
  });
  const countryCodeRef = useRef<string | null>(null);
  const pendingCandidatesRef = useRef<RTCIceCandidateInit[]>([]);
  const localReadyRef = useRef(false);
  const peerReadyRef = useRef(false);
  const pendingOutgoingSignalsRef = useRef<
    Array<Omit<SignalMessage, "from">>
  >([]);
  const readyRetryTimerRef = useRef<number | null>(null);
  const signalingRetryTimerRef = useRef<number | null>(null);
  const signalingRetryAttemptRef = useRef(0);
  const signalingAuthRecoveryAttemptedRef = useRef(false);
  const lastHeartbeatRef = useRef(0);
  const disconnectedTimerRef = useRef<number | null>(null);
  const observerPollTimerRef = useRef<number | null>(null);

  const updateStatus = useCallback((nextStatus: CallStatus) => {
    statusRef.current = nextStatus;
    setStatus(nextStatus);
  }, []);

  const closeObserverConnection = useCallback(
    async (
      notifyOthers: boolean,
      updateServer = true,
      keepPolling = false,
    ) => {
      const channel = observerChannelRef.current;
      const peerConnection = observerPeerConnectionRef.current;
      const observerSessionId = observerSessionIdRef.current;
      const sessionId = sessionIdRef.current;
      const userId = userIdRef.current;
      if (observerSessionId && (notifyOthers || updateServer)) {
        suppressedObserverSessionIdRef.current = observerSessionId;
      }
      observerChannelRef.current = null;
      observerPeerConnectionRef.current = null;
      observerSessionIdRef.current = null;

      if (!keepPolling && observerPollTimerRef.current !== null) {
        window.clearInterval(observerPollTimerRef.current);
        observerPollTimerRef.current = null;
      }

      if (notifyOthers && channel?.state === "joined" && userId) {
        try {
          await sendRealtimeBroadcast(channel, "observer-signal", {
            from: userId,
            to: "all",
            kind: "stop",
          });
        } catch (signalError) {
          console.warn("Could not notify the observer channel about shutdown", signalError);
        }
      }

      if (updateServer && observerSessionId && sessionId) {
        try {
          const { error: stopError } = await clientRef.current?.rpc(
            "video_stop_observer_session",
            {
              p_observer_session_id: observerSessionId,
              p_session_id: sessionId,
            },
          ) ?? { error: null };
          if (stopError) throw stopError;
        } catch (stopError) {
          console.warn("Could not close the video observation session", stopError);
        }
      }

      if (peerConnection) {
        peerConnection.onicecandidate = null;
        peerConnection.onconnectionstatechange = null;
        peerConnection.close();
      }
      if (channel) {
        try {
          await clientRef.current?.removeChannel(channel);
        } catch (removeError) {
          console.warn("Could not remove the observer signaling channel", removeError);
        }
      }
      if (mountedRef.current && !keepPolling) {
        setObserverInvite(null);
        setIsObserverActive(false);
      }
    },
    [],
  );

  const openObserverConnection = useCallback(
    async (observerSessionId: string) => {
      const client = clientRef.current;
      const userId = userIdRef.current;
      const localStream = localStreamRef.current;
      if (
        !client ||
        !userId ||
        !localStream ||
        isLeavingRef.current ||
        !matchRef.current
      ) {
        return;
      }
      if (observerSessionIdRef.current === observerSessionId) return;
      if (
        observerPeerConnectionRef.current ||
        observerChannelRef.current ||
        observerSessionIdRef.current
      ) {
        await closeObserverConnection(false, false, true);
      }
      observerSessionIdRef.current = observerSessionId;
      try {
        await syncRealtimeAuth(client, userId);
      } catch (authError) {
        observerSessionIdRef.current = null;
        throw authError;
      }
      if (
        observerSessionIdRef.current !== observerSessionId ||
        isLeavingRef.current ||
        !matchRef.current
      ) {
        observerSessionIdRef.current = null;
        return;
      }

      const channel = client.channel(
        `wanas:video-observer:${observerSessionId}`,
        { config: { private: true } },
      );
      const peerConnection = new RTCPeerConnection({
        iceServers: getVideoIceServers(),
      });
      observerChannelRef.current = channel;
      observerPeerConnectionRef.current = peerConnection;

      for (const track of localStream.getVideoTracks()) {
        if (track.readyState === "live") {
          peerConnection.addTransceiver(track, {
            direction: "sendonly",
            streams: [localStream],
          });
        }
      }

      const pendingCandidates: RTCIceCandidateInit[] = [];
      let offerStarted = false;
      let iceRestartInProgress = false;
      let iceRestartAttempts = 0;
      const sendObserverSignal = async (
        kind: "offer" | "ice-candidate" | "stop",
        detail: { description?: RTCSessionDescriptionInit; candidate?: RTCIceCandidateInit } = {},
      ) => {
        if (
          observerSessionIdRef.current !== observerSessionId ||
          channel.state !== "joined"
        ) {
          return;
        }
        await sendRealtimeBroadcast(channel, "observer-signal", {
          from: userId,
          to: "admin",
          kind,
          ...detail,
        });
      };

      peerConnection.onicecandidate = (event) => {
        if (!event.candidate) return;
        void sendObserverSignal("ice-candidate", {
          candidate: event.candidate.toJSON(),
        }).catch((signalError: unknown) => {
          console.warn("Could not send an observer ICE candidate", signalError);
        });
      };
      peerConnection.onconnectionstatechange = () => {
        if (
          observerPeerConnectionRef.current !== peerConnection ||
          peerConnection.connectionState !== "failed" ||
          iceRestartInProgress ||
          iceRestartAttempts >= 3
        ) {
          return;
        }
        iceRestartInProgress = true;
        iceRestartAttempts += 1;
        void createVideoIceRestartOffer(peerConnection)
          .then((description) =>
            sendObserverSignal("offer", { description }),
          )
          .catch((restartError: unknown) => {
            console.warn("Could not restart the observer video connection", restartError);
          })
          .finally(() => {
            iceRestartInProgress = false;
          });
      };

      channel
        .on("broadcast", { event: "observer-signal" }, ({ payload }) => {
          if (
            !isRecord(payload) ||
            payload.to !== userId ||
            payload.from !== "admin"
          ) {
            return;
          }
          if (payload.kind === "stop") {
            void closeObserverConnection(false, false);
            return;
          }
          if (
            payload.kind === "answer" &&
            isRecord(payload.description) &&
            payload.description.type === "answer" &&
            typeof payload.description.sdp === "string"
          ) {
            void peerConnection
              .setRemoteDescription({
                type: "answer",
                sdp: payload.description.sdp,
              })
              .then(async () => {
                for (const candidate of pendingCandidates) {
                  await peerConnection.addIceCandidate(candidate);
                }
                pendingCandidates.length = 0;
              })
              .catch((signalError: unknown) => {
                console.warn("Could not apply the observer answer", signalError);
                void closeObserverConnection(true);
              });
            return;
          }
          if (
            payload.kind === "ice-candidate" &&
            isRecord(payload.candidate) &&
            typeof payload.candidate.candidate === "string"
          ) {
            const candidate: RTCIceCandidateInit = {
              candidate: payload.candidate.candidate,
              ...(typeof payload.candidate.sdpMid === "string"
                ? { sdpMid: payload.candidate.sdpMid }
                : {}),
              ...(typeof payload.candidate.sdpMLineIndex === "number"
                ? { sdpMLineIndex: payload.candidate.sdpMLineIndex }
                : {}),
              ...(typeof payload.candidate.usernameFragment === "string"
                ? { usernameFragment: payload.candidate.usernameFragment }
                : {}),
            };
            if (peerConnection.remoteDescription) {
              void peerConnection.addIceCandidate(candidate).catch((signalError: unknown) => {
                console.warn("Could not apply an observer ICE candidate", signalError);
              });
            } else {
              pendingCandidates.push(candidate);
            }
          }
        })
        .subscribe((status, subscribeError) => {
          if (
            observerSessionIdRef.current !== observerSessionId ||
            channel.state === "closed"
          ) {
            return;
          }
          if (status === "SUBSCRIBED" && !offerStarted) {
            offerStarted = true;
            void peerConnection
              .createOffer()
              .then((offer) => peerConnection.setLocalDescription(offer))
              .then(() => {
                if (!peerConnection.localDescription) {
                  throw new Error("Observer peer did not create a local description.");
                }
                return sendObserverSignal("offer", {
                  description: peerConnection.localDescription.toJSON(),
                });
              })
              .then(() => {
                if (mountedRef.current) setIsObserverActive(true);
              })
              .catch((signalError: unknown) => {
                console.error("Could not start the observer video connection", signalError);
                void closeObserverConnection(true);
              });
          } else if (
            status === "CHANNEL_ERROR" ||
            status === "TIMED_OUT" ||
            status === "CLOSED"
          ) {
            console.error("Observer signaling channel failed", subscribeError);
          }
        });
    },
    [closeObserverConnection],
  );

  const closeConnection = useCallback(
    async (notifyPeer: boolean) => {
      const channel = channelRef.current;
      const userId = userIdRef.current;
      const match = matchRef.current;
      channelRef.current = null;
      matchRef.current = null;
      localReadyRef.current = false;
      peerReadyRef.current = false;
      pendingCandidatesRef.current = [];
      pendingOutgoingSignalsRef.current = [];
      signalingRetryAttemptRef.current = 0;
      signalingAuthRecoveryAttemptedRef.current = false;
      if (signalingRetryTimerRef.current !== null) {
        window.clearTimeout(signalingRetryTimerRef.current);
        signalingRetryTimerRef.current = null;
      }
      if (readyRetryTimerRef.current !== null) {
        window.clearInterval(readyRetryTimerRef.current);
        readyRetryTimerRef.current = null;
      }
      if (mountedRef.current) setIsRetryingSignaling(false);

      if (observerPollTimerRef.current !== null) {
        window.clearInterval(observerPollTimerRef.current);
        observerPollTimerRef.current = null;
      }
      await closeObserverConnection(notifyPeer);

      let hangupPromise: Promise<unknown> | null = null;
      if (notifyPeer && channel && userId) {
        hangupPromise = sendRealtimeBroadcast(channel, "signal", {
          from: userId,
          kind: "hangup",
        } satisfies SignalMessage)
          .catch((sendError: unknown) => {
            console.warn("Could not notify the video peer about hangup", sendError);
          });
      }

      if (disconnectedTimerRef.current !== null) {
        window.clearTimeout(disconnectedTimerRef.current);
        disconnectedTimerRef.current = null;
      }

      const peerConnection = peerConnectionRef.current;
      peerConnectionRef.current = null;
      if (peerConnection) {
        peerConnection.onicecandidate = null;
        peerConnection.ontrack = null;
        peerConnection.onconnectionstatechange = null;
        peerConnection.oniceconnectionstatechange = null;
        peerConnection.close();
      }

      const local = localStreamRef.current;
      localStreamRef.current = null;
      local?.getTracks().forEach((track) => track.stop());

      const remote = remoteStreamRef.current;
      remoteStreamRef.current = null;
      remote?.getTracks().forEach((track) => track.stop());

      if (mountedRef.current) {
        setLocalStream(null);
        setRemoteStream(null);
        setRemotePeerProfile(null);
        setMessages([]);
      }

      if (channel) {
        if (hangupPromise) {
          await Promise.race([
            hangupPromise,
            new Promise<void>((resolve) => window.setTimeout(resolve, 300)),
          ]);
        }
        const client = clientRef.current;
        if (client) {
          try {
            await client.removeChannel(channel);
          } catch (removeError) {
            console.warn("Could not remove the video Realtime channel", removeError);
          }
        }
      }

      if (match) lastHeartbeatRef.current = 0;
    },
    [closeObserverConnection],
  );

  const cancelQueue = useCallback(
    async (
      sessionId = sessionIdRef.current,
      userId = userIdRef.current,
    ) => {
      const client = clientRef.current;
      if (!client || !sessionId || !userId) return;

      try {
        const { error: cancelError } = await client.rpc(
          "cancel_video_matchmaking",
          { p_session_id: sessionId },
        );
        if (cancelError) {
          console.warn("Could not cancel video matchmaking", cancelError);
        }
      } catch (cancelError) {
        console.warn("Could not cancel video matchmaking", cancelError);
      }
    },
    [],
  );

  const terminate = useCallback(
    async (options: {
      notifyPeer: boolean;
      cancelQueue: boolean;
      error?: CallError;
      errorDiagnostic?: string | null;
      notice?: "blocked";
    }) => {
      if (statusRef.current === "ending") return;
      const sessionId = sessionIdRef.current;
      const userId = userIdRef.current;
      if (mountedRef.current) {
        updateStatus("ending");
      } else {
        statusRef.current = "ending";
      }
      const closePromise = closeConnection(options.notifyPeer);
      sessionIdRef.current = null;
      userIdRef.current = null;
      await closePromise;
      if (options.cancelQueue) await cancelQueue(sessionId, userId);
      if (mountedRef.current) {
        updateStatus("idle");
        setError(options.error ?? null);
        setErrorDiagnostic(options.errorDiagnostic ?? null);
        setNotice(options.notice ?? null);
        setMediaNotice(null);
        setCanStartAudioOnly(false);
        setUsingFakeCamera(false);
      } else {
        statusRef.current = "idle";
      }
    },
    [cancelQueue, closeConnection, updateStatus],
  );

  const sendSignal = useCallback(
    async (
      channel: RealtimeChannel,
      userId: string,
      signal: Omit<SignalMessage, "from">,
    ) => {
      if (channel.state !== "joined") {
        throw new Error("Cannot send WebRTC signaling before subscription.");
      }
      await sendRealtimeBroadcast(channel, "signal", {
        ...signal,
        from: userId,
      });
    },
    [],
  );

  const connectToMatch = useCallback(
    async (row: MatchRow) => {
      const client = clientRef.current;
      const userId = userIdRef.current;
      if (
        isLeavingRef.current ||
        row.status !== "matched" ||
        !row.room_id ||
        !row.peer_session_id ||
        !row.peer_user_id ||
        !client ||
        !userId
      ) {
        return;
      }

      if (matchRef.current?.roomId === row.room_id) return;
      if (channelRef.current || peerConnectionRef.current) {
        await closeConnection(false);
      }

      const activeMatch: ActiveMatch = {
        roomId: row.room_id,
        peerSessionId: row.peer_session_id,
        peerUserId: row.peer_user_id,
      };
      matchRef.current = activeMatch;
      signalingAuthRecoveryAttemptedRef.current = false;
      updateStatus("connecting");

      await syncRealtimeAuth(client, userId);
      if (
        !mountedRef.current ||
        isLeavingRef.current ||
        matchRef.current?.roomId !== activeMatch.roomId
      ) {
        return;
      }

      const peerConnection = new RTCPeerConnection({
        iceServers: getVideoIceServers(),
      });
      peerConnectionRef.current = peerConnection;
      const localStream = localStreamRef.current;
      localStream?.getTracks().forEach((track) => {
        peerConnection.addTrack(track, localStream);
      });

      peerConnection.ontrack = (event) => {
        const stream =
          event.streams[0] ?? new MediaStream([event.track]);
        remoteStreamRef.current = stream;
        if (mountedRef.current) setRemoteStream(stream);
      };

      let retryCurrentSignalingChannel: (
        channel: RealtimeChannel,
        error: unknown,
      ) => void = () => {};
      const sendCurrentSignal = async (
        signal: Omit<SignalMessage, "from">,
      ) => {
        const channel = channelRef.current;
        if (matchRef.current?.roomId !== activeMatch.roomId) return;
        if (!channel || !localReadyRef.current || channel.state !== "joined") {
          pendingOutgoingSignalsRef.current.push(signal);
          return;
        }
        try {
          await sendSignal(channel, userId, signal);
        } catch (signalError) {
          pendingOutgoingSignalsRef.current.unshift(signal);
          retryCurrentSignalingChannel(channel, signalError);
          throw signalError;
        }
      };

      const maybeCreateOffer = async () => {
        const currentPeer = peerConnectionRef.current;
        if (
          !localReadyRef.current ||
          !peerReadyRef.current ||
          userId.localeCompare(activeMatch.peerUserId) >= 0 ||
          !currentPeer ||
          currentPeer.signalingState !== "stable"
        ) {
          return;
        }

        const offer = await currentPeer.createOffer();
        await currentPeer.setLocalDescription(offer);
        if (currentPeer.localDescription) {
          await sendCurrentSignal({
            kind: "offer",
            description: currentPeer.localDescription.toJSON(),
          });
        }
      };

      const handleSignal = async (value: unknown) => {
        const signal = readSignalMessage(value);
        if (
          !signal ||
          signal.from !== activeMatch.peerUserId ||
          matchRef.current?.roomId !== activeMatch.roomId
        ) {
          return;
        }

        if (signal.kind === "peer-profile") {
          if (signal.peerProfile) setRemotePeerProfile(signal.peerProfile);
          return;
        }

        if (signal.kind === "ready") {
          peerReadyRef.current = true;
          if (signal.peerProfile) {
            setRemotePeerProfile(signal.peerProfile);
          }
          if (readyRetryTimerRef.current !== null) {
            window.clearInterval(readyRetryTimerRef.current);
            readyRetryTimerRef.current = null;
          }
          await maybeCreateOffer();
          return;
        }

        if (signal.kind === "hangup") {
          await terminate({ notifyPeer: false, cancelQueue: true });
          return;
        }

        const currentPeer = peerConnectionRef.current;
        if (!currentPeer) return;

        if (signal.kind === "offer" && signal.description) {
          await currentPeer.setRemoteDescription(signal.description);
          for (const candidate of pendingCandidatesRef.current) {
            await currentPeer.addIceCandidate(candidate);
          }
          pendingCandidatesRef.current = [];
          const answer = await currentPeer.createAnswer();
          await currentPeer.setLocalDescription(answer);
          if (currentPeer.localDescription) {
            await sendCurrentSignal({
              kind: "answer",
              description: currentPeer.localDescription.toJSON(),
            });
          }
          return;
        }

        if (signal.kind === "answer" && signal.description) {
          await currentPeer.setRemoteDescription(signal.description);
          for (const candidate of pendingCandidatesRef.current) {
            await currentPeer.addIceCandidate(candidate);
          }
          pendingCandidatesRef.current = [];
          return;
        }

        if (signal.kind === "ice-candidate" && signal.candidate) {
          if (currentPeer.remoteDescription) {
            await currentPeer.addIceCandidate(signal.candidate);
          } else {
            pendingCandidatesRef.current.push(signal.candidate);
          }
        }
      };

      let refreshObserverRequests = async () => {};

      const handleObserverRequest = async (value: unknown) => {
        const sessionId = sessionIdRef.current;
        if (
          !isRecord(value) ||
          typeof value.observer_session_id !== "string" ||
          typeof value.expires_at !== "string" ||
          !sessionId ||
          matchRef.current?.roomId !== activeMatch.roomId
        ) {
          return;
        }
        const expiresAt = Date.parse(value.expires_at);
        if (!Number.isFinite(expiresAt) || expiresAt <= Date.now()) return;

        try {
          const { data, error: validationError } = await client.rpc(
            "video_get_pending_observer_requests",
            { p_session_id: sessionId },
          );
          if (validationError) throw validationError;
          const validRequest = data.find(
            (request) =>
              request.observer_session_id === value.observer_session_id &&
              request.expires_at === value.expires_at &&
              request.status === "pending",
          );
          if (
            validRequest &&
            mountedRef.current &&
            !isLeavingRef.current &&
            matchRef.current?.roomId === activeMatch.roomId
          ) {
            if (observerPollTimerRef.current === null) {
              observerPollTimerRef.current = window.setInterval(
                () => void refreshObserverRequests(),
                1_800,
              );
            }
            if (
              suppressedObserverSessionIdRef.current !==
              validRequest.observer_session_id
            ) {
              suppressedObserverSessionIdRef.current = null;
            }
            setObserverInvite({
              observerSessionId: validRequest.observer_session_id,
              expiresAt: validRequest.expires_at,
              accepted: false,
            });
          }
        } catch (validationError) {
          console.warn("Could not validate a video observation request", validationError);
        }
      };

      refreshObserverRequests = async () => {
        const sessionId = sessionIdRef.current;
        if (
          !sessionId ||
          isLeavingRef.current ||
          matchRef.current?.roomId !== activeMatch.roomId
        ) {
          return;
        }
        try {
          const { data, error: requestError } = await client.rpc(
            "video_get_pending_observer_requests",
            { p_session_id: sessionId },
          );
          if (requestError) throw requestError;
          const request = data.find(
            (entry) =>
              Date.parse(entry.expires_at) > Date.now() &&
              (entry.status === "pending" || entry.status === "active"),
          );
          if (!request) {
            if (observerSessionIdRef.current) {
              await closeObserverConnection(false, false);
            } else if (mountedRef.current) {
              setObserverInvite(null);
            }
            return;
          }
          if (request.status === "active") {
            if (
              suppressedObserverSessionIdRef.current ===
              request.observer_session_id
            ) {
              return;
            }
            suppressedObserverSessionIdRef.current = null;
            if (mountedRef.current) {
              setObserverInvite({
                observerSessionId: request.observer_session_id,
                expiresAt: request.expires_at,
                accepted: true,
              });
            }
            await openObserverConnection(request.observer_session_id);
            return;
          }
          if (mountedRef.current && !observerSessionIdRef.current) {
            setObserverInvite((current) =>
              current?.observerSessionId === request.observer_session_id
                ? current
                : {
                    observerSessionId: request.observer_session_id,
                    expiresAt: request.expires_at,
                    accepted: false,
                  },
            );
          }
        } catch (requestError) {
          console.warn("Could not refresh video observation requests", requestError);
        }
      };

      peerConnection.onicecandidate = (event) => {
        if (!event.candidate) return;
        void sendCurrentSignal({
          kind: "ice-candidate",
          candidate: event.candidate.toJSON(),
        }).catch((signalError: unknown) => {
          console.warn("Could not send a video ICE candidate", signalError);
        });
      };

      const onConnectionFailure = (error: CallError = "network") => {
        if (isLeavingRef.current) return;
        void terminate({
          notifyPeer: true,
          cancelQueue: true,
          error,
        });
      };

      peerConnection.onconnectionstatechange = () => {
        if (matchRef.current?.roomId !== activeMatch.roomId) return;
        if (peerConnection.connectionState === "connected") {
          if (disconnectedTimerRef.current !== null) {
            window.clearTimeout(disconnectedTimerRef.current);
            disconnectedTimerRef.current = null;
          }
          updateStatus("connected");
          setError(null);
        } else if (peerConnection.connectionState === "failed") {
          onConnectionFailure();
        }
      };

      peerConnection.oniceconnectionstatechange = () => {
        if (matchRef.current?.roomId !== activeMatch.roomId) return;
        if (peerConnection.iceConnectionState === "failed") {
          onConnectionFailure();
        } else if (peerConnection.iceConnectionState === "disconnected") {
          if (disconnectedTimerRef.current !== null) {
            window.clearTimeout(disconnectedTimerRef.current);
          }
          disconnectedTimerRef.current = window.setTimeout(() => {
            if (
              matchRef.current?.roomId === activeMatch.roomId &&
              peerConnection.iceConnectionState === "disconnected"
            ) {
              onConnectionFailure();
            }
          }, 10_000);
        }
      };

      const isActiveMatch = () =>
        mountedRef.current &&
        !isLeavingRef.current &&
        matchRef.current?.roomId === activeMatch.roomId;
      let subscribeToSignalingChannel: () => void = () => {};
      let isPublishingReady = false;

      const retrySignalingChannel = (
        failedChannel: RealtimeChannel | null,
        channelStatus: string,
        subscribeError: unknown,
      ) => {
        if (!isActiveMatch()) return;
        if (failedChannel && channelRef.current !== failedChannel) return;
        if (signalingRetryTimerRef.current !== null) return;

        channelRef.current = null;
        localReadyRef.current = false;
        peerReadyRef.current = false;
        pendingCandidatesRef.current = [];
        if (readyRetryTimerRef.current !== null) {
          window.clearInterval(readyRetryTimerRef.current);
          readyRetryTimerRef.current = null;
        }

        const reason = getRealtimeErrorReason(subscribeError);
        const requiresAuthRefresh =
          isUnauthorizedRealtimeError(subscribeError);
        console.warn("Video Realtime channel subscription failed", {
          status: channelStatus,
          reason,
        });
        setIsRetryingSignaling(true);

        const scheduleRetry = async () => {
          if (!isActiveMatch()) return;
          if (
            requiresAuthRefresh &&
            !signalingAuthRecoveryAttemptedRef.current
          ) {
            signalingAuthRecoveryAttemptedRef.current = true;
            try {
              await syncRealtimeAuth(client, userId, true);
            } catch (authError) {
              console.warn("Could not refresh video Realtime authorization", {
                reason: getRealtimeErrorReason(authError),
              });
              if (isActiveMatch()) {
                setIsRetryingSignaling(false);
                onConnectionFailure("signaling");
              }
              return;
            }
          }
          if (!isActiveMatch()) return;

          const retryCount = signalingRetryAttemptRef.current;
          if (retryCount >= MAX_SIGNALING_RETRIES) {
            setIsRetryingSignaling(false);
            console.warn("Video Realtime channel retry limit reached", {
              attempts: retryCount,
              status: channelStatus,
              reason,
            });
            onConnectionFailure("signaling");
            return;
          }

          const nextAttempt = retryCount + 1;
          signalingRetryAttemptRef.current = nextAttempt;
          const delay = Math.min(
            INITIAL_SIGNALING_RETRY_DELAY * 2 ** (nextAttempt - 1),
            MAX_SIGNALING_RETRY_DELAY,
          );
          signalingRetryTimerRef.current = window.setTimeout(() => {
            signalingRetryTimerRef.current = null;
            if (isActiveMatch()) subscribeToSignalingChannel();
          }, delay);
        };

        if (failedChannel) {
          void client
            .removeChannel(failedChannel)
            .then((removeStatus) => {
              if (removeStatus !== "ok") {
                console.warn("Could not clean up the failed video channel", {
                  status: removeStatus,
                });
              }
              scheduleRetry();
            })
            .catch((removeError: unknown) => {
              console.warn("Could not clean up the failed video channel", {
                reason: getRealtimeErrorReason(removeError),
              });
              scheduleRetry();
            });
        } else {
          scheduleRetry();
        }
      };

      retryCurrentSignalingChannel = (channel, error) => {
        retrySignalingChannel(channel, "CHANNEL_ERROR", error);
      };

      subscribeToSignalingChannel = () => {
        if (!isActiveMatch()) return;
        let createdChannel: RealtimeChannel | null = null;
        try {
          const channel = client.channel(
            `${SIGNALING_TOPIC_PREFIX}${activeMatch.roomId}`,
            {
              config: {
                private: true,
                presence: { key: userId },
              },
            },
          );
          createdChannel = channel;
          channelRef.current = channel;
          channel
            .on("broadcast", { event: "signal" }, ({ payload }) => {
              void handleSignal(payload).catch((signalError: unknown) => {
                console.warn("Could not process video signaling data", signalError);
                onConnectionFailure();
              });
            })
            .on("broadcast", { event: "admin_observe_request" }, ({ payload }) => {
              void handleObserverRequest(payload);
            })
            .on("broadcast", { event: "chat-message" }, ({ payload }) => {
              if (
                !isRecord(payload) ||
                payload.from !== activeMatch.peerUserId ||
                typeof payload.id !== "string" ||
                typeof payload.text !== "string" ||
                payload.text.length > 2000 ||
                typeof payload.sentAt !== "string"
              ) {
                return;
              }
              if (mountedRef.current) {
                const messageId = payload.id;
                const messageText = payload.text;
                const sentAt = payload.sentAt;
                setMessages((current) => [
                  ...current,
                  {
                    id: messageId,
                    text: messageText,
                    mine: false,
                    sentAt,
                  },
                ]);
              }
            })
            .subscribe((channelStatus, subscribeError) => {
              if (
                !isActiveMatch() ||
                channelRef.current !== channel
              ) {
                return;
              }
              if (channelStatus === "SUBSCRIBED") {
                signalingRetryAttemptRef.current = 0;
                setIsRetryingSignaling(false);
                localReadyRef.current = true;
                void refreshObserverRequests();
                if (observerPollTimerRef.current !== null) {
                  window.clearInterval(observerPollTimerRef.current);
                }
                observerPollTimerRef.current = window.setInterval(
                  () => void refreshObserverRequests(),
                  1_800,
                );
                if (readyRetryTimerRef.current !== null) {
                  window.clearInterval(readyRetryTimerRef.current);
                }
                const publishReady = async () => {
                  if (isPublishingReady || channelRef.current !== channel) {
                    return;
                  }
                  isPublishingReady = true;
                  try {
                    while (pendingOutgoingSignalsRef.current.length > 0) {
                      if (
                        !localReadyRef.current ||
                        channelRef.current !== channel
                      ) {
                        return;
                      }
                      const queuedSignal =
                        pendingOutgoingSignalsRef.current[0];
                      await sendSignal(channel, userId, queuedSignal);
                      if (
                        pendingOutgoingSignalsRef.current[0] === queuedSignal
                      ) {
                        pendingOutgoingSignalsRef.current.shift();
                      }
                    }
                    if (peerReadyRef.current) {
                      if (readyRetryTimerRef.current !== null) {
                        window.clearInterval(readyRetryTimerRef.current);
                        readyRetryTimerRef.current = null;
                      }
                      return;
                    }
                    await sendCurrentSignal({
                      kind: "ready",
                      peerProfile: localPeerProfileRef.current,
                    });
                    await maybeCreateOffer();
                  } catch (signalError) {
                    retrySignalingChannel(
                      channel,
                      "CHANNEL_ERROR",
                      signalError,
                    );
                  } finally {
                    isPublishingReady = false;
                  }
                };
                void publishReady();
                readyRetryTimerRef.current = window.setInterval(
                  () => void publishReady(),
                  750,
                );
              } else if (
                channelStatus === "CHANNEL_ERROR" ||
                channelStatus === "TIMED_OUT" ||
                channelStatus === "CLOSED"
              ) {
                retrySignalingChannel(
                  channel,
                  channelStatus,
                  subscribeError,
                );
              }
            });
        } catch (subscribeError) {
          retrySignalingChannel(
            createdChannel,
            "CHANNEL_ERROR",
            subscribeError,
          );
        }
      };

      subscribeToSignalingChannel();
    },
    [
      closeConnection,
      closeObserverConnection,
      openObserverConnection,
      sendSignal,
      terminate,
      updateStatus,
    ],
  );

  const beginMatchmaking = useCallback(
    async (
      interests: string[] = [],
      audioOnly = false,
      preferences: VideoMatchPreferences = preferencesRef.current,
    ) => {
      if (
        isLeavingRef.current ||
        operationRef.current ||
        statusRef.current !== "idle"
      ) {
        return;
      }
      operationRef.current = true;
      interestsRef.current = interests;
      preferencesRef.current = preferences;
      setError(null);
      setErrorDiagnostic(null);
      setNotice(null);
      setMediaNotice(null);
      setCanStartAudioOnly(false);
      setUsingFakeCamera(false);
      setIsRetryingSignaling(false);
      setRemotePeerProfile(null);
      localPeerProfileRef.current = { isAnonymous: true };
      updateStatus("requesting");

      let stream: MediaStream | null = null;
      try {
        if (!isSupabaseConfigured()) {
          setError("supabase");
          updateStatus("idle");
          return;
        }

        const visitorId = getOrCreateVisitorId();
        const onboardingProfile = readOnboardingProfile();
        const countryCodePromise = loadVisitorCountryCode(visitorId);

        const mediaDevices = navigator.mediaDevices;
        if (
          !mediaDevices?.getUserMedia ||
          typeof mediaDevices.enumerateDevices !== "function"
        ) {
          setError("unsupported");
          updateStatus("idle");
          return;
        }

        let devices: MediaDeviceInfo[];
        try {
          devices = await mediaDevices.enumerateDevices();
        } catch (deviceError) {
          if (isLeavingRef.current) return;
          console.warn("Could not inspect available media devices", deviceError);
          setError("device-check");
          updateStatus("idle");
          return;
        }
        if (!mountedRef.current || isLeavingRef.current) return;

        const hasCamera = devices.some(
          (device) => device.kind === "videoinput",
        );
        const hasMicrophone = devices.some(
          (device) => device.kind === "audioinput",
        );
        const fakeCameraEnabled =
          process.env.NODE_ENV === "development" &&
          process.env.NEXT_PUBLIC_ENABLE_FAKE_CAMERA === "true";
        if (!hasCamera && !hasMicrophone && !fakeCameraEnabled) {
          setError("devices-unavailable");
          updateStatus("idle");
          return;
        }

        if (audioOnly) {
          if (!hasMicrophone) {
            setError("microphone-unavailable");
            updateStatus("idle");
            return;
          }
          try {
            stream = await mediaDevices.getUserMedia({
              audio: true,
              video: false,
            });
          } catch (mediaError) {
            if (isLeavingRef.current) return;
            setError(
              getMediaCaptureError(mediaError, "microphone-unavailable"),
            );
            updateStatus("idle");
            return;
          }
          setMediaNotice("audio-only");
        } else if (hasCamera && !hasMicrophone) {
          try {
            stream = await mediaDevices.getUserMedia({
              audio: false,
              video: true,
            });
          } catch (mediaError) {
            if (isLeavingRef.current) return;
            setError(getMediaCaptureError(mediaError, "camera-unavailable"));
            updateStatus("idle");
            return;
          }
          setMediaNotice("video-only");
        } else {
          try {
            stream = await mediaDevices.getUserMedia({
              audio: true,
              video: true,
            });
          } catch {
            if (isLeavingRef.current) return;
            try {
              stream = await mediaDevices.getUserMedia({
                audio: false,
                video: true,
              });
              setMediaNotice("video-only");
            } catch (videoError) {
              if (isLeavingRef.current) return;
              const fakeCapture =
                !hasCamera &&
                fakeCameraEnabled &&
                isMediaDeviceMissing(videoError)
                  ? await createFakeCameraMediaStream(
                      mediaDevices,
                      hasMicrophone,
                    )
                  : null;
              if (fakeCapture) {
                stream = fakeCapture.stream;
                setUsingFakeCamera(true);
                setMediaNotice(
                  fakeCapture.hasAudio ? "fake-camera" : "video-only",
                );
              } else {
                setError(
                  getMediaCaptureError(videoError, "camera-unavailable"),
                );
                setCanStartAudioOnly(hasMicrophone);
                updateStatus("idle");
                return;
              }
            }
          }
        }

        if (isLeavingRef.current) {
          stream?.getTracks().forEach((track) => track.stop());
          return;
        }
        if (!stream) {
          setError("media");
          updateStatus("idle");
          return;
        }
        if (!mountedRef.current) {
          stream.getTracks().forEach((track) => track.stop());
          return;
        }
        localStreamRef.current = stream;
        setLocalStream(stream);

        const client = getSupabaseClient();
        clientRef.current = client;
        const {
          data: { session },
          error: sessionError,
        } = await client.auth.getSession();
        if (sessionError) throw sessionError;
        let activeSession = session;
        if (!session) {
          const { data, error: signInError } =
            await client.auth.signInAnonymously();
          if (signInError) throw signInError;
          activeSession = data.session;
        }
        if (!activeSession) {
          throw new Error("Supabase did not return an authenticated session.");
        }
        if (!mountedRef.current || isLeavingRef.current) return;

        const countryCode = await countryCodePromise;
        if (!mountedRef.current || isLeavingRef.current) return;
        countryCodeRef.current = countryCode ?? null;
        localPeerProfileRef.current = createLocalPeerProfile(
          activeSession.user,
          onboardingProfile,
          countryCode,
        );
        const sessionId = sessionIdRef.current ?? getSessionId();
        sessionIdRef.current = sessionId;
        userIdRef.current = activeSession.user.id;

        const { data, error: matchmakingError } = await client.rpc(
          "start_video_matchmaking",
          {
            p_country_code: countryCode ?? null,
            p_session_id: sessionId,
            p_excluded_sessions: getExcludedSessionIds(blockedPeersRef.current),
            p_interests: interestsRef.current,
            p_language_code: locale,
            p_preferred_countries: preferencesRef.current.preferredCountries,
            p_preferred_languages: preferencesRef.current.preferredLanguages,
          },
        );
        if (matchmakingError) throw matchmakingError;
        if (isLeavingRef.current) {
          await cancelQueue(sessionId, activeSession.user.id);
          return;
        }
        if (!mountedRef.current) {
          await cancelQueue();
          return;
        }
        const row = readMatch(data);
        if (!row) {
          throw new Error("Video matchmaking returned no session state.");
        }
        if (row.fallback_used) setNotice("preference-fallback");

        lastHeartbeatRef.current = Date.now();
        if (row.status === "matched") {
          await connectToMatch(row);
        } else {
          updateStatus("searching");
        }
      } catch (startError) {
        if (isLeavingRef.current) return;
        console.error(
          "Could not start video matchmaking",
          getSupabaseErrorFields(startError),
        );
        await terminate({
          notifyPeer: false,
          cancelQueue: true,
          error: "supabase",
          errorDiagnostic: getSupabaseErrorDiagnostic(startError),
        });
      } finally {
        operationRef.current = false;
      }
    },
    [cancelQueue, connectToMatch, locale, terminate, updateStatus],
  );

  const beginAudioOnlyMatchmaking = useCallback(
    (
      interests: string[] = [],
      preferences: VideoMatchPreferences = preferencesRef.current,
    ) => beginMatchmaking(interests, true, preferences),
    [beginMatchmaking],
  );

  const skip = useCallback(async () => {
    if (
      isLeavingRef.current ||
      operationRef.current ||
      statusRef.current === "idle" ||
      statusRef.current === "ending" ||
      statusRef.current === "requesting"
    ) {
      return;
    }
    const skippedPeer = matchRef.current?.peerSessionId;
    if (skippedPeer) blockedPeersRef.current.add(skippedPeer);
    await terminate({ notifyPeer: true, cancelQueue: true });
    await beginMatchmaking(interestsRef.current, false, preferencesRef.current);
  }, [beginMatchmaking, terminate]);

  const submitReport = useCallback(async (
    reason: string,
    screenshots: string[],
    blockUser: boolean,
  ) => {
    const currentMatch = matchRef.current;
    const sessionId = sessionIdRef.current;
    const client = clientRef.current;
    if (!currentMatch || !sessionId || !client) {
      throw new Error("An active video match is required to file a report.");
    }

    try {
      const { error: reportError } = await client.rpc(
        "report_video_participant",
        {
          p_session_id: sessionId,
          p_reason: reason,
          p_screenshots: screenshots,
          p_block_user: blockUser,
        },
      );
      if (reportError) throw reportError;
    } catch (reportError) {
      console.error("Could not submit the video participant report", reportError);
      throw reportError;
    }

    if (blockUser) {
      blockedPeersRef.current.add(currentMatch.peerSessionId);
      await terminate({
        notifyPeer: true,
        cancelQueue: true,
        notice: "blocked",
      });
    }
  }, [terminate]);

  const endCall = useCallback(async () => {
    await terminate({ notifyPeer: true, cancelQueue: true });
  }, [terminate]);

  const respondToObserverRequest = useCallback(
    async (accept: boolean) => {
      const invite = observerInvite;
      const client = clientRef.current;
      const sessionId = sessionIdRef.current;
      if (!invite || !client || !sessionId) {
        throw new Error("There is no active video observation request.");
      }
      if (Date.parse(invite.expiresAt) <= Date.now()) {
        setObserverInvite(null);
        throw new Error("The video observation request has expired.");
      }

      const { data, error: responseError } = await client.rpc(
        "video_respond_to_observer_request",
        {
          p_observer_session_id: invite.observerSessionId,
          p_session_id: sessionId,
          p_accept: accept,
        },
      );
      if (responseError) throw responseError;
      if (!accept) {
        setObserverInvite(null);
        return false;
      }

      setObserverInvite({ ...invite, accepted: true });
      if (data) await openObserverConnection(invite.observerSessionId);
      return data;
    },
    [observerInvite, openObserverConnection],
  );

  const stopObservation = useCallback(async () => {
    const observerSessionId =
      observerSessionIdRef.current ?? observerInvite?.observerSessionId;
    const sessionId = sessionIdRef.current;
    if (
      observerSessionId &&
      sessionId &&
      !observerSessionIdRef.current
    ) {
      const { error: stopError } = await clientRef.current?.rpc(
        "video_stop_observer_session",
        {
          p_observer_session_id: observerSessionId,
          p_session_id: sessionId,
        },
      ) ?? { error: null };
      if (stopError) throw stopError;
      suppressedObserverSessionIdRef.current = observerSessionId;
      setObserverInvite(null);
      setIsObserverActive(false);
      return;
    }
    await closeObserverConnection(true);
  }, [closeObserverConnection, observerInvite]);

  const leaveRoom = useCallback(async () => {
    if (isLeavingRef.current) return;
    isLeavingRef.current = true;
    operationRef.current = true;

    if (matchPollingTimerRef.current !== null) {
      window.clearInterval(matchPollingTimerRef.current);
      matchPollingTimerRef.current = null;
    }

    const sessionId = sessionIdRef.current;
    const userId = userIdRef.current;
    const hasResources = Boolean(
      statusRef.current !== "idle" ||
        sessionId ||
        channelRef.current ||
        matchRef.current ||
        peerConnectionRef.current ||
        localStreamRef.current ||
        remoteStreamRef.current,
    );

    if (!hasResources) {
      operationRef.current = false;
      return;
    }

    if (mountedRef.current) {
      updateStatus("ending");
    } else {
      statusRef.current = "ending";
    }

    const notifyPeer = Boolean(matchRef.current && channelRef.current);
    const closePromise = closeConnection(notifyPeer);
    sessionIdRef.current = null;
    userIdRef.current = null;
    const cancelPromise =
      sessionId && userId ? cancelQueue(sessionId, userId) : Promise.resolve();

    try {
      await Promise.all([closePromise, cancelPromise]);
    } finally {
      if (mountedRef.current) {
        updateStatus("idle");
        setError(null);
        setErrorDiagnostic(null);
        setNotice(null);
        setMediaNotice(null);
        setCanStartAudioOnly(false);
        setUsingFakeCamera(false);
      } else {
        statusRef.current = "idle";
      }
      operationRef.current = false;
    }
  }, [cancelQueue, closeConnection, updateStatus]);

  const sendMessage = useCallback(
    async (rawText: string) => {
      const text = rawText.trim();
      const channel = channelRef.current;
      const userId = userIdRef.current;
      if (!text || text.length > 2000 || !channel || !userId) return false;

      const message: VideoChatMessage = {
        id: makeSessionId(),
        text,
        mine: true,
        sentAt: new Date().toISOString(),
      };
      try {
        await sendRealtimeBroadcast(channel, "chat-message", {
          from: userId,
          id: message.id,
          text: message.text,
          sentAt: message.sentAt,
        });
      } catch (sendError) {
        console.warn("Could not send a video chat message", sendError);
        return false;
      }
      setMessages((current) => [...current, message]);
      return true;
    },
    [],
  );

  useEffect(() => {
    mountedRef.current = true;
    isLeavingRef.current = false;
    operationRef.current = false;
    const onPageHide = () => {
      isLeavingRef.current = true;
      operationRef.current = true;
      if (matchPollingTimerRef.current !== null) {
        window.clearInterval(matchPollingTimerRef.current);
        matchPollingTimerRef.current = null;
      }
      const sessionId = sessionIdRef.current;
      const userId = userIdRef.current;
      void closeConnection(true);
      void cancelQueue(sessionId, userId);
      sessionIdRef.current = null;
      userIdRef.current = null;
      updateStatus("idle");
    };
    window.addEventListener("pagehide", onPageHide);

    return () => {
      mountedRef.current = false;
      isLeavingRef.current = true;
      operationRef.current = true;
      window.removeEventListener("pagehide", onPageHide);
      void closeConnection(true);
      void cancelQueue();
    };
  }, [cancelQueue, closeConnection, updateStatus]);

  useEffect(() => {
    if (isLeavingRef.current) return;
    if (status !== "searching" && status !== "connecting" && status !== "connected") {
      return;
    }

    let cancelled = false;
    const pollMatchState = async () => {
      const client = clientRef.current;
      const sessionId = sessionIdRef.current;
      if (!client || !sessionId || cancelled || isLeavingRef.current) return;

      try {
        const shouldHeartbeat =
          Date.now() - lastHeartbeatRef.current >= 12_000;
        const response = shouldHeartbeat
          ? await client.rpc("start_video_matchmaking", {
              p_session_id: sessionId,
              p_excluded_sessions: getExcludedSessionIds(
                blockedPeersRef.current,
              ),
              p_interests: interestsRef.current,
              p_language_code: locale,
              p_country_code: countryCodeRef.current,
              p_preferred_languages: preferencesRef.current.preferredLanguages,
              p_preferred_countries: preferencesRef.current.preferredCountries,
            })
          : await client.rpc("get_video_match_state", {
              p_session_id: sessionId,
            });
        if (cancelled || isLeavingRef.current) return;
        if (statusRef.current === "idle" || statusRef.current === "requesting") {
          return;
        }
        if (response.error) {
          console.error(
            "Could not refresh video matchmaking state",
            getSupabaseErrorFields(response.error),
          );
          await terminate({
            notifyPeer: true,
            cancelQueue: true,
            error: "supabase",
            errorDiagnostic: getSupabaseErrorDiagnostic(response.error),
          });
          return;
        }

        const row = readMatch(response.data);
        if (!row) {
          await terminate({
            notifyPeer: false,
            cancelQueue: true,
            error: "expired",
          });
          return;
        }
        if (row.fallback_used) setNotice("preference-fallback");
        if (shouldHeartbeat) lastHeartbeatRef.current = Date.now();

        if (row.status === "matched") {
          try {
            await connectToMatch(row);
          } catch (connectError) {
            console.warn(
              "Could not establish the video peer connection",
              connectError,
            );
            await terminate({
              notifyPeer: true,
              cancelQueue: true,
              error: "network",
            });
          }
        } else if (matchRef.current) {
          await terminate({
            notifyPeer: false,
            cancelQueue: true,
          });
        }
      } catch (refreshError) {
        if (isLeavingRef.current) return;
        console.error(
          "Could not poll video matchmaking",
          getSupabaseErrorFields(refreshError),
        );
        await terminate({
          notifyPeer: true,
          cancelQueue: true,
          error: "supabase",
          errorDiagnostic: getSupabaseErrorDiagnostic(refreshError),
        });
      }
    };

    const timer = window.setInterval(() => {
      void pollMatchState();
    }, 2500);
    matchPollingTimerRef.current = timer;
    void pollMatchState();

    return () => {
      cancelled = true;
      window.clearInterval(timer);
      if (matchPollingTimerRef.current === timer) {
        matchPollingTimerRef.current = null;
      }
    };
  }, [connectToMatch, locale, status, terminate]);

  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        statusRef.current !== "idle" &&
        statusRef.current !== "requesting"
      ) {
        event.preventDefault();
        void skip();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [skip]);

  return {
    status,
    error,
    errorDiagnostic,
    notice,
    mediaNotice,
    canStartAudioOnly,
    usingFakeCamera,
    isRetryingSignaling,
    localStream,
    remoteStream,
    remotePeerProfile,
    messages,
    observerInvite,
    isObserverActive,
    start: beginMatchmaking,
    startAudioOnly: beginAudioOnlyMatchmaking,
    skip,
    endCall,
    respondToObserverRequest,
    stopObservation,
    leaveRoom,
    submitReport,
    sendMessage,
  };
}
