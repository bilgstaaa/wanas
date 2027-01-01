"use client";

import Image from "next/image";
import {
  Ban,
  Camera,
  Check,
  ChevronLeft,
  ChevronRight,
  CircleAlert,
  Clock3,
  Eye,
  LoaderCircle,
  RefreshCw,
  Save,
  ShieldCheck,
  Video,
  X,
} from "lucide-react";
import {
  useCallback,
  useEffect,
  useRef,
  useState,
  type FormEvent,
} from "react";
import type { Database } from "@/lib/database.types";
import { getSupabaseClient } from "@/lib/supabase";
import { getVideoIceServers } from "@/lib/video-webrtc";
import { useLocale } from "@/components/locale-provider";
import styles from "./video-dashboard.module.css";

type VideoRoomRow =
  Database["public"]["Functions"]["admin_list_active_video_rooms"]["Returns"][number];
type VideoReport =
  Database["public"]["Functions"]["admin_list_video_reports"]["Returns"][number];
type VideoSettings =
  Database["public"]["Functions"]["admin_get_video_settings"]["Returns"][number];
type VideoBan =
  Database["public"]["Functions"]["admin_list_video_bans"]["Returns"][number];
type ObservationState =
  Database["public"]["Functions"]["admin_get_video_observation_state"]["Returns"][number];

type Observation = {
  room: VideoRoomRow;
  id: string;
  expiresAt: string;
};

type PeerName = "a" | "b";
type ObserverSignal = {
  from: string;
  to: string;
  kind: "offer" | "answer" | "ice-candidate" | "stop";
  description?: RTCSessionDescriptionInit;
  candidate?: RTCIceCandidateInit;
};

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function formatDuration(startedAt: string, now: number, locale: string) {
  const seconds = Math.max(0, Math.floor((now - Date.parse(startedAt)) / 1000));
  const minutes = Math.floor(seconds / 60);
  const remainder = seconds % 60;
  return `${new Intl.NumberFormat(locale).format(minutes)}:${String(remainder).padStart(2, "0")}`;
}

export default function VideoDashboard({
  canManageSettings,
}: {
  canManageSettings: boolean;
}) {
  const { locale, t } = useLocale();
  const direction = locale === "ar" ? "rtl" : "ltr";
  const [rooms, setRooms] = useState<VideoRoomRow[]>([]);
  const [reports, setReports] = useState<VideoReport[]>([]);
  const [bans, setBans] = useState<VideoBan[]>([]);
  const [settings, setSettings] = useState<VideoSettings | null>(null);
  const [settingsDraft, setSettingsDraft] = useState<VideoSettings | null>(null);
  const [loading, setLoading] = useState(true);
  const [savingSettings, setSavingSettings] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [busyAction, setBusyAction] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [messageError, setMessageError] = useState(false);
  const [observation, setObservation] = useState<Observation | null>(null);
  const [observationStatus, setObservationStatus] = useState("pending");
  const [peerStatus, setPeerStatus] = useState<Record<string, string>>({});
  const [remoteStreams, setRemoteStreams] = useState<
    Partial<Record<PeerName, MediaStream>>
  >({});
  const [evidenceReport, setEvidenceReport] = useState<VideoReport | null>(null);
  const [evidenceIndex, setEvidenceIndex] = useState(0);
  const [evidenceZoom, setEvidenceZoom] = useState(false);
  const [now, setNow] = useState(0);
  const observerChannelRef = useRef<ReturnType<
    ReturnType<typeof getSupabaseClient>["channel"]
  > | null>(null);
  const peerConnectionsRef = useRef(new Map<string, RTCPeerConnection>());
  const pendingCandidatesRef = useRef(
    new Map<string, RTCIceCandidateInit[]>(),
  );
  const videoARef = useRef<HTMLVideoElement>(null);
  const videoBRef = useRef<HTMLVideoElement>(null);
  const observationRef = useRef<Observation | null>(null);
  const stoppingObservationRef = useRef(false);
  const mountedRef = useRef(false);

  const setFeedback = useCallback(
    (text: string, isError = false) => {
      setMessage(text);
      setMessageError(isError);
    },
    [],
  );

  const loadData = useCallback(async (showSpinner = false) => {
    if (showSpinner) setRefreshing(true);
    try {
      const client = getSupabaseClient();
      const [roomsResult, reportsResult, settingsResult, bansResult] =
        await Promise.all([
          client.rpc("admin_list_active_video_rooms"),
          client.rpc("admin_list_video_reports", { p_status: null }),
          client.rpc("admin_get_video_settings"),
          client.rpc("admin_list_video_bans"),
        ]);
      const failed =
        roomsResult.error ??
        reportsResult.error ??
        settingsResult.error ??
        bansResult.error;
      if (failed) throw failed;

      setRooms(roomsResult.data ?? []);
      setReports(reportsResult.data ?? []);
      setBans(bansResult.data ?? []);
      const nextSettings = settingsResult.data?.[0] ?? null;
      if (nextSettings) {
        setSettings(nextSettings);
        setSettingsDraft((current) => current ?? nextSettings);
      }
      setMessage("");
    } catch (error) {
      console.error("Could not load WANAS Video administration data", error);
      setFeedback(
        t("تعذر تحميل بيانات ونَس فيديو. تحقق من صلاحياتك وتطبيق تحديث Supabase."),
        true,
      );
    } finally {
      setLoading(false);
      setRefreshing(false);
    }
  }, [setFeedback, t]);

  useEffect(() => {
    mountedRef.current = true;
    const initialLoad = window.setTimeout(() => void loadData(), 0);
    const timer = window.setInterval(() => {
      if (document.visibilityState === "visible") void loadData();
    }, 15_000);
    const clock = window.setInterval(() => setNow(Date.now()), 1_000);
    return () => {
      mountedRef.current = false;
      window.clearTimeout(initialLoad);
      window.clearInterval(timer);
      window.clearInterval(clock);
    };
  }, [loadData]);

  useEffect(() => {
    observationRef.current = observation;
  }, [observation]);

  useEffect(() => {
    if (videoARef.current) {
      videoARef.current.srcObject = remoteStreams.a ?? null;
    }
    if (videoBRef.current) {
      videoBRef.current.srcObject = remoteStreams.b ?? null;
    }
  }, [remoteStreams]);

  const closeObserverPeers = useCallback(() => {
    for (const peerConnection of peerConnectionsRef.current.values()) {
      peerConnection.onicecandidate = null;
      peerConnection.ontrack = null;
      peerConnection.onconnectionstatechange = null;
      peerConnection.close();
    }
    peerConnectionsRef.current.clear();
    pendingCandidatesRef.current.clear();
    setPeerStatus({});
    setRemoteStreams({});
  }, []);

  const finishObservation = useCallback(
    async (sendStop: boolean, updateServer: boolean) => {
      if (stoppingObservationRef.current) return;
      stoppingObservationRef.current = true;
      const activeObservation = observationRef.current;
      const channel = observerChannelRef.current;
      observerChannelRef.current = null;

      if (sendStop && channel?.state === "joined" && activeObservation) {
        for (const userId of [
          activeObservation.room.user_a_id,
          activeObservation.room.user_b_id,
        ]) {
          try {
            const result = await channel.httpSend("observer-signal", {
              from: "admin",
              to: userId,
              kind: "stop",
            });
            if (!result.success) {
              throw new Error(
                `Realtime returned ${result.status}: ${result.error}`,
              );
            }
          } catch (sendError) {
            console.warn("Could not notify a participant that observation ended", sendError);
          }
        }
      }

      if (updateServer && activeObservation) {
        try {
          const { error } = await getSupabaseClient().rpc(
            "admin_end_video_observation",
            { p_observer_session_id: activeObservation.id },
          );
          if (error) throw error;
        } catch (endError) {
          console.error("Could not end the video observation session", endError);
          if (mountedRef.current) {
            setFeedback(t("تعذر إنهاء جلسة المراقبة بالكامل."), true);
          }
        }
      }

      closeObserverPeers();
      if (channel) {
        try {
          await getSupabaseClient().removeChannel(channel);
        } catch (removeError) {
          console.warn("Could not remove the observer signaling channel", removeError);
        }
      }
      observationRef.current = null;
      if (mountedRef.current) {
        setObservation(null);
        setObservationStatus("ended");
      }
      stoppingObservationRef.current = false;
    },
    [closeObserverPeers, setFeedback, t],
  );

  const sendObserverSignal = useCallback(
    async (signal: ObserverSignal) => {
      const channel = observerChannelRef.current;
      if (!channel || channel.state !== "joined") {
        throw new Error("The video observer signaling channel is not ready.");
      }
      const result = await channel.httpSend("observer-signal", signal);
      if (!result.success) {
        throw new Error(
          `Observer signaling failed (${result.status}): ${result.error}`,
        );
      }
    },
    [],
  );

  const handleObserverSignal = useCallback(
    async (payload: unknown, current: Observation) => {
      if (!isRecord(payload)) {
        return;
      }
      if (payload.kind === "stop") {
        if (
          payload.to === "admin" &&
          typeof payload.from === "string" &&
          [current.room.user_a_id, current.room.user_b_id].includes(payload.from)
        ) {
          await finishObservation(false, true);
        }
        return;
      }
      if (typeof payload.from !== "string" || payload.to !== "admin") return;

      const peerId = payload.from;
      if (
        peerId !== current.room.user_a_id &&
        peerId !== current.room.user_b_id
      ) {
        return;
      }
      const peerName: PeerName =
        peerId === current.room.user_a_id ? "a" : "b";

      if (payload.kind === "offer") {
        if (
          !isRecord(payload.description) ||
          payload.description.type !== "offer" ||
          typeof payload.description.sdp !== "string"
        ) {
          return;
        }
        let peerConnection = peerConnectionsRef.current.get(peerId);
        if (!peerConnection) {
          peerConnection = new RTCPeerConnection({
            iceServers: getVideoIceServers(),
          });
          peerConnectionsRef.current.set(peerId, peerConnection);
          peerConnection.ontrack = (event) => {
            const stream =
              event.streams[0] ?? new MediaStream([event.track]);
            if (mountedRef.current) {
              setRemoteStreams((currentStreams) => ({
                ...currentStreams,
                [peerName]: stream,
              }));
            }
          };
          peerConnection.onconnectionstatechange = () => {
            if (mountedRef.current) {
              setPeerStatus((currentStatus) => ({
                ...currentStatus,
                [peerName]: peerConnection?.connectionState ?? "closed",
              }));
            }
          };
          peerConnection.onicecandidate = (event) => {
            if (!event.candidate) return;
            void sendObserverSignal({
              from: "admin",
              to: peerId,
              kind: "ice-candidate",
              candidate: event.candidate.toJSON(),
            }).catch((signalError: unknown) => {
              console.warn("Could not send admin observer ICE candidate", signalError);
            });
          };
        }
        if (peerConnection.signalingState !== "stable") return;
        await peerConnection.setRemoteDescription({
          type: "offer",
          sdp: payload.description.sdp,
        });
        for (const candidate of pendingCandidatesRef.current.get(peerId) ?? []) {
          await peerConnection.addIceCandidate(candidate);
        }
        pendingCandidatesRef.current.delete(peerId);
        const answer = await peerConnection.createAnswer();
        await peerConnection.setLocalDescription(answer);
        if (!peerConnection.localDescription) {
          throw new Error("The admin observer peer did not create an answer.");
        }
        await sendObserverSignal({
          from: "admin",
          to: peerId,
          kind: "answer",
          description: peerConnection.localDescription.toJSON(),
        });
        if (mountedRef.current) {
          setPeerStatus((currentStatus) => ({
            ...currentStatus,
            [peerName]: peerConnection?.connectionState ?? "connecting",
          }));
        }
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
        const peerConnection = peerConnectionsRef.current.get(peerId);
        if (peerConnection?.remoteDescription) {
          await peerConnection.addIceCandidate(candidate);
        } else {
          const candidates = pendingCandidatesRef.current.get(peerId) ?? [];
          candidates.push(candidate);
          pendingCandidatesRef.current.set(peerId, candidates);
        }
      }
    },
    [finishObservation, sendObserverSignal],
  );

  const startObservation = async (room: VideoRoomRow) => {
    if (observationRef.current) {
      await finishObservation(true, true);
    }
    setBusyAction(`watch:${room.room_id}`);
    setFeedback("");
    let requestId: string | null = null;
    let channel: ReturnType<ReturnType<typeof getSupabaseClient>["channel"]> | null =
      null;
    try {
      const client = getSupabaseClient();
      const { data, error } = await client.rpc(
        "admin_request_video_observation",
        { p_room_id: room.room_id },
      );
      if (error) throw error;
      const request = data[0];
      if (!request) throw new Error("The observation request returned no session.");
      requestId = request.observer_session_id;
      const nextObservation = {
        room,
        id: request.observer_session_id,
        expiresAt: request.expires_at,
      };
      observationRef.current = nextObservation;
      setObservation(nextObservation);
      setObservationStatus("pending");

      channel = client.channel(`wanas:video-observer:${requestId}`, {
        config: { private: true },
      });
      observerChannelRef.current = channel;
      channel.on("broadcast", { event: "observer-signal" }, ({ payload }) => {
        void handleObserverSignal(payload, nextObservation).catch((signalError: unknown) => {
          console.error("Could not process video observer signaling", signalError);
          if (
            isRecord(payload) &&
            typeof payload.from === "string" &&
            [nextObservation.room.user_a_id, nextObservation.room.user_b_id].includes(
              payload.from,
            )
          ) {
            const failedPeer: PeerName =
              payload.from === nextObservation.room.user_a_id ? "a" : "b";
            setPeerStatus((current) => ({ ...current, [failedPeer]: "failed" }));
          }
          setFeedback(
            t("تعذر إعادة التفاوض مع أحد الطرفين. ستبقى شاشة المراقبة مفتوحة."),
            true,
          );
        });
      });

      await new Promise<void>((resolve, reject) => {
        const timeout = window.setTimeout(
          () => reject(new Error("The observer channel timed out.")),
          12_000,
        );
        channel?.subscribe((status, subscribeError) => {
          if (status === "SUBSCRIBED") {
            window.clearTimeout(timeout);
            resolve();
          } else if (
            status === "CHANNEL_ERROR" ||
            status === "TIMED_OUT" ||
            status === "CLOSED"
          ) {
            window.clearTimeout(timeout);
            reject(subscribeError ?? new Error(`Observer channel ${status}.`));
          }
        });
      });

      const roomChannel = client.channel(`wanas:video:${room.room_id}`, {
        config: { private: true },
      });
      try {
        const result = await roomChannel.httpSend("admin_observe_request", {
          observer_session_id: requestId,
          expires_at: request.expires_at,
        });
        if (!result.success) {
          throw new Error(
            `Request broadcast failed (${result.status}): ${result.error}`,
          );
        }
      } finally {
        await client.removeChannel(roomChannel);
      }
      await loadData();
    } catch (error) {
      console.error("Could not start video observation", error);
      if (requestId) {
        try {
          await getSupabaseClient().rpc("admin_end_video_observation", {
            p_observer_session_id: requestId,
          });
        } catch (endError) {
          console.warn("Could not cancel the video observation request", endError);
        }
      }
      if (channel) {
        try {
          await getSupabaseClient().removeChannel(channel);
        } catch (removeError) {
          console.warn("Could not remove the failed observer channel", removeError);
        }
      }
      observerChannelRef.current = null;
      observationRef.current = null;
      setObservation(null);
      setFeedback(
        t("تعذر طلب مشاهدة الفيديو. تحقق من تحديث قاعدة البيانات وصلاحية المشرف."),
        true,
      );
    } finally {
      setBusyAction(null);
    }
  };

  useEffect(() => {
    if (!observation) return;
    let active = true;
    const refreshStatus = async () => {
      try {
        const { data, error } = await getSupabaseClient().rpc(
          "admin_get_video_observation_state",
          { p_observer_session_id: observation.id },
        );
        if (error) throw error;
        const state = data[0] as ObservationState | undefined;
        if (!active) return;
        if (!state) {
          await finishObservation(false, false);
          return;
        }
        setObservationStatus(state.status);
        if (!["pending", "active"].includes(state.status)) {
          await finishObservation(false, false);
        }
      } catch (error) {
        console.error("Could not refresh video observation status", error);
        if (active) {
          setFeedback(t("تعذر تحديث حالة المراقبة."), true);
        }
      }
    };
    void refreshStatus();
    const timer = window.setInterval(() => void refreshStatus(), 1_800);
    return () => {
      active = false;
      window.clearInterval(timer);
    };
  }, [finishObservation, observation, setFeedback, t]);

  useEffect(
    () => () => {
      void finishObservation(true, true);
    },
    [finishObservation],
  );

  const saveSettings = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    if (!settingsDraft) return;
    setSavingSettings(true);
    setFeedback("");
    try {
      const { data, error } = await getSupabaseClient().rpc(
        "admin_update_video_settings",
        {
          p_maintenance_enabled: settingsDraft.maintenance_enabled,
          p_maintenance_message: settingsDraft.maintenance_message,
          p_maintenance_eta: settingsDraft.maintenance_eta,
          p_allow_admin_bypass: settingsDraft.allow_admin_bypass,
        },
      );
      if (error) throw error;
      const saved = data[0];
      if (!saved) throw new Error("The video settings update returned no row.");
      setSettings(saved);
      setSettingsDraft(saved);
      setFeedback(t("تم حفظ إعدادات صيانة ونَس فيديو."));
    } catch (error) {
      console.error("Could not save WANAS Video maintenance settings", error);
      setFeedback(t("تعذر حفظ إعدادات الصيانة. تحقق من صلاحياتك."), true);
    } finally {
      setSavingSettings(false);
    }
  };

  const updateReportStatus = async (
    report: VideoReport,
    status: "reviewed" | "dismissed",
  ) => {
    setBusyAction(`report:${report.id}`);
    try {
      const { error } = await getSupabaseClient().rpc(
        "admin_set_video_report_status",
        { p_report_id: report.id, p_status: status },
      );
      if (error) throw error;
      await loadData();
      setFeedback(
        status === "reviewed"
          ? t("تم إغلاق البلاغ بعد المراجعة.")
          : t("تم استبعاد البلاغ."),
      );
    } catch (error) {
      console.error("Could not update video report status", error);
      setFeedback(t("تعذر تحديث حالة البلاغ."), true);
    } finally {
      setBusyAction(null);
    }
  };

  const moderateUser = async (userId: string, action: "ban" | "unban") => {
    const prompt =
      action === "ban"
        ? t("هل تريد حظر هذا المستخدم من ونَس فيديو؟")
        : t("هل تريد فك حظر هذا المستخدم من ونَس فيديو؟");
    if (!window.confirm(prompt)) return;
    setBusyAction(`${action}:${userId}`);
    try {
      const { error } = await getSupabaseClient().rpc(
        "admin_moderate_video_user",
        {
          p_user_id: userId,
          p_action: action,
          p_reason: action === "ban" ? t("مخالفة إرشادات ونَس فيديو") : "",
        },
      );
      if (error) throw error;
      if (action === "ban" && observationRef.current) {
        const active = observationRef.current;
        if (
          active.room.user_a_id === userId ||
          active.room.user_b_id === userId
        ) {
          await finishObservation(true, true);
        }
      }
      await loadData();
      setFeedback(
        action === "ban"
          ? t("تم حظر المستخدم من ونَس فيديو.")
          : t("تم فك حظر المستخدم."),
      );
    } catch (error) {
      console.error("Could not moderate WANAS Video user", error);
      setFeedback(t("تعذر تنفيذ إجراء الحظر."), true);
    } finally {
      setBusyAction(null);
    }
  };

  const forceEndRoom = async (room: VideoRoomRow) => {
    if (!window.confirm(t("هل تريد إنهاء جلسة الفيديو هذه فورًا؟"))) return;
    setBusyAction(`end:${room.room_id}`);
    try {
      if (observationRef.current?.room.room_id === room.room_id) {
        await finishObservation(true, true);
      }
      const { error } = await getSupabaseClient().rpc(
        "admin_force_end_video_session",
        { p_session_id: room.session_a_id },
      );
      if (error) throw error;
      await loadData();
      setFeedback(t("تم إنهاء جلسة الفيديو."));
    } catch (error) {
      console.error("Could not force-end video session", error);
      setFeedback(t("تعذر إنهاء جلسة الفيديو."), true);
    } finally {
      setBusyAction(null);
    }
  };

  const openEvidence = (report: VideoReport) => {
    setEvidenceReport(report);
    setEvidenceIndex(0);
    setEvidenceZoom(false);
  };

  const closeEvidence = () => {
    setEvidenceReport(null);
    setEvidenceZoom(false);
  };

  const connectedCount = rooms.reduce(
    (count, room) =>
      count + Number(room.user_a_connected) + Number(room.user_b_connected),
    0,
  );
  const pendingReportCount = reports.filter(
    (report) => report.status === "pending",
  ).length;
  const currentEvidence = evidenceReport?.evidence[evidenceIndex] ?? null;

  return (
    <section className={styles.page} dir={direction}>
      <header className={styles.intro}>
        <div>
          <p className={styles.eyebrow}>WANAS VIDEO · ADMIN</p>
          <h2>{t("ونَس فيديو")}</h2>
          <p>{t("مراقبة الغرف وإدارة البلاغات وصيانة صفحة الفيديو.")}</p>
        </div>
        <button
          type="button"
          className={styles.secondaryButton}
          disabled={refreshing}
          onClick={() => void loadData(true)}
        >
          <RefreshCw className={refreshing ? styles.spin : ""} size={16} />
          {t("تحديث")}
        </button>
      </header>

      {message && (
        <p
          className={`${styles.feedback} ${messageError ? styles.error : styles.success}`}
          role={messageError ? "alert" : "status"}
        >
          {message}
        </p>
      )}

      {loading ? (
        <div className={styles.loading}>
          <LoaderCircle className={styles.spin} size={20} />
          {t("جارٍ تحميل قسم ونَس فيديو…")}
        </div>
      ) : (
        <>
          <div className={styles.summary}>
            <article>
              <span>{t("المتصلون الآن")}</span>
              <strong>{connectedCount}</strong>
            </article>
            <article>
              <span>{t("الغرف النشطة")}</span>
              <strong>{rooms.length}</strong>
            </article>
            <article>
              <span>{t("البلاغات المفتوحة")}</span>
              <strong>{pendingReportCount}</strong>
            </article>
            <article>
              <span>{t("الصيانة")}</span>
              <strong className={settings?.maintenance_enabled ? styles.statusOn : styles.statusOff}>
                {settings?.maintenance_enabled ? t("مفعّلة") : t("متاحة")}
              </strong>
            </article>
          </div>

          <section className={styles.panel} aria-labelledby="video-settings-title">
            <div className={styles.panelHeading}>
              <div>
                <h3 id="video-settings-title">{t("صيانة ونَس فيديو")}</h3>
                <p>{t("تؤثر هذه الإعدادات على صفحة الفيديو فقط.")}</p>
              </div>
              <ShieldCheck size={20} aria-hidden="true" />
            </div>
            {settingsDraft && (
              <form className={styles.settingsForm} onSubmit={saveSettings}>
                <label className={styles.switchRow}>
                  <input
                    type="checkbox"
                    disabled={!canManageSettings}
                    checked={settingsDraft.maintenance_enabled}
                    onChange={(event) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        maintenance_enabled: event.target.checked,
                      })
                    }
                  />
                  <span>{t("تفعيل وضع الصيانة فورًا")}</span>
                </label>
                <label className={styles.field}>
                  <span>{t("رسالة الصيانة")}</span>
                  <textarea
                    maxLength={2000}
                    rows={3}
                    disabled={!canManageSettings}
                    value={settingsDraft.maintenance_message}
                    onChange={(event) =>
                      setSettingsDraft({
                        ...settingsDraft,
                        maintenance_message: event.target.value,
                      })
                    }
                  />
                </label>
                <div className={styles.settingsRow}>
                  <label className={styles.field}>
                    <span>{t("وقت العودة المتوقع")}</span>
                    <input
                      type="datetime-local"
                      disabled={!canManageSettings}
                      value={
                        settingsDraft.maintenance_eta
                          ? new Date(
                              new Date(settingsDraft.maintenance_eta).getTime() -
                                new Date(settingsDraft.maintenance_eta).getTimezoneOffset() *
                                  60_000,
                            )
                              .toISOString()
                              .slice(0, 16)
                          : ""
                      }
                      onChange={(event) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          maintenance_eta: event.target.value
                            ? new Date(event.target.value).toISOString()
                            : null,
                        })
                      }
                    />
                  </label>
                  <label className={styles.switchRow}>
                    <input
                      type="checkbox"
                      disabled={!canManageSettings}
                      checked={settingsDraft.allow_admin_bypass}
                      onChange={(event) =>
                        setSettingsDraft({
                          ...settingsDraft,
                          allow_admin_bypass: event.target.checked,
                        })
                      }
                    />
                    <span>{t("السماح للمشرف العام بتجاوز الصيانة")}</span>
                  </label>
                </div>
                {canManageSettings ? (
                  <button
                    type="submit"
                    className={styles.primaryButton}
                    disabled={savingSettings}
                  >
                    {savingSettings ? (
                      <LoaderCircle className={styles.spin} size={16} />
                    ) : (
                      <Save size={16} />
                    )}
                    {t("حفظ الإعدادات")}
                  </button>
                ) : (
                  <p className={styles.readOnly}>
                    {t("تحتاج صلاحية إدارة الإعدادات لتعديل الصيانة.")}
                  </p>
                )}
              </form>
            )}
          </section>

          <section className={styles.panel} aria-labelledby="video-rooms-title">
            <div className={styles.panelHeading}>
              <div>
                <h3 id="video-rooms-title">{t("الغرف النشطة")}</h3>
                <p>{t("تتحدث القائمة تلقائيًا كل 15 ثانية.")}</p>
              </div>
              <Video size={20} aria-hidden="true" />
            </div>
            {rooms.length === 0 ? (
              <p className={styles.empty}>{t("لا توجد غرف فيديو نشطة حاليًا.")}</p>
            ) : (
              <div className={styles.roomList}>
                {rooms.map((room) => (
                  <article className={styles.roomCard} key={room.room_id}>
                    <div className={styles.roomInfo}>
                      <strong>{t("الغرفة")} · {room.room_id.slice(0, 8)}</strong>
                      <span>
                        <Clock3 size={14} />
                        {formatDuration(room.started_at, now, locale)}
                      </span>
                      <span className={styles.roomUsers}>
                        {room.user_a_connected ? t("الطرف 1 متصل") : t("الطرف 1 غير متصل")}
                        {" · "}
                        {room.user_b_connected ? t("الطرف 2 متصل") : t("الطرف 2 غير متصل")}
                      </span>
                    </div>
                    <div className={styles.roomActions}>
                      <button
                        type="button"
                        className={styles.primaryButton}
                        disabled={Boolean(busyAction)}
                        onClick={() => void startObservation(room)}
                      >
                        <Eye size={16} />
                        {t("مشاهدة لايف")}
                      </button>
                      <button
                        type="button"
                        className={styles.dangerButton}
                        disabled={Boolean(busyAction)}
                        onClick={() => void forceEndRoom(room)}
                      >
                        <X size={16} />
                        {t("إنهاء الجلسة")}
                      </button>
                    </div>
                  </article>
                ))}
              </div>
            )}
          </section>

          <section className={styles.panel} aria-labelledby="video-reports-title">
            <div className={styles.panelHeading}>
              <div>
                <h3 id="video-reports-title">{t("البلاغات واللقطات")}</h3>
                <p>{t("تُعرض الأدلة المحفوظة مع البلاغ، دون فتح قنوات المكالمة للمشرف.")}</p>
              </div>
              <CircleAlert size={20} aria-hidden="true" />
            </div>
            {reports.length === 0 ? (
              <p className={styles.empty}>{t("لا توجد بلاغات فيديو.")}</p>
            ) : (
              <div className={styles.reportList}>
                {reports.map((report) => {
                  const alreadyBanned = bans.some(
                    (ban) => ban.user_id === report.reported_user_id,
                  );
                  return (
                    <article className={styles.reportCard} key={report.id}>
                      <div className={styles.reportHeader}>
                        <div>
                          <strong>{t("بلاغ فيديو")} · {report.id.slice(0, 8)}</strong>
                          <span>{new Date(report.created_at).toLocaleString(locale)}</span>
                        </div>
                        <span className={`${styles.reportStatus} ${styles[`report_${report.status}`]}`}>
                          {t(
                            report.status === "pending"
                              ? "قيد المراجعة"
                              : report.status === "reviewed"
                                ? "تمت المراجعة"
                                : "مستبعد",
                          )}
                        </span>
                      </div>
                      <p className={styles.reason}>{report.reason}</p>
                      <div className={styles.reportMeta}>
                        <span>{t("المستخدم")}: <bdi>{report.reported_user_id}</bdi></span>
                        <span>{t("الغرفة")}: <bdi>{report.video_room_id}</bdi></span>
                      </div>
                      {report.evidence.length > 0 && (
                        <button
                          type="button"
                          className={styles.evidenceButton}
                          onClick={() => openEvidence(report)}
                        >
                          <Camera size={16} />
                          {t("معاينة اللقطات")} ({report.evidence.length})
                        </button>
                      )}
                      <div className={styles.reportActions}>
                        <button
                          type="button"
                          className={styles.dangerButton}
                          disabled={Boolean(busyAction)}
                          onClick={() =>
                            void moderateUser(
                              report.reported_user_id,
                              alreadyBanned ? "unban" : "ban",
                            )
                          }
                        >
                          <Ban size={15} />
                          {alreadyBanned ? t("فك الحظر") : t("حظر")}
                        </button>
                        {report.status === "pending" && (
                          <>
                            <button
                              type="button"
                              className={styles.secondaryButton}
                              disabled={Boolean(busyAction)}
                              onClick={() => void updateReportStatus(report, "reviewed")}
                            >
                              <Check size={15} />
                              {t("إغلاق بعد المراجعة")}
                            </button>
                            <button
                              type="button"
                              className={styles.secondaryButton}
                              disabled={Boolean(busyAction)}
                              onClick={() => void updateReportStatus(report, "dismissed")}
                            >
                              {t("استبعاد البلاغ")}
                            </button>
                          </>
                        )}
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </section>

          <section className={styles.panel} aria-labelledby="video-bans-title">
            <div className={styles.panelHeading}>
              <div>
                <h3 id="video-bans-title">{t("حظر ونَس فيديو")}</h3>
                <p>{t("الحظر هنا يوقف المطابقة الجديدة للمستخدم في خدمة الفيديو.")}</p>
              </div>
              <Ban size={20} aria-hidden="true" />
            </div>
            {bans.length === 0 ? (
              <p className={styles.empty}>{t("لا توجد حسابات محظورة من الفيديو.")}</p>
            ) : (
              <div className={styles.banList}>
                {bans.map((ban) => (
                  <article className={styles.banCard} key={ban.user_id}>
                    <div>
                      <bdi>{ban.user_id}</bdi>
                      <span>{ban.reason}</span>
                      <time dateTime={ban.created_at}>
                        {new Date(ban.created_at).toLocaleString(locale)}
                      </time>
                    </div>
                    <button
                      type="button"
                      className={styles.secondaryButton}
                      disabled={Boolean(busyAction)}
                      onClick={() => void moderateUser(ban.user_id, "unban")}
                    >
                      <Check size={15} />
                      {t("فك الحظر")}
                    </button>
                  </article>
                ))}
              </div>
            )}
          </section>
        </>
      )}

      {observation && (
        <div className={styles.modalBackdrop}>
          <section
            aria-labelledby="observer-modal-title"
            aria-modal="true"
            className={styles.observerModal}
            dir={direction}
            role="dialog"
          >
            <header className={styles.modalHeader}>
              <div>
                <p className={styles.eyebrow}>WANAS VIDEO · CONSENT REQUIRED</p>
                <h3 id="observer-modal-title">{t("مشاهدة لايف بموافقة الطرفين")}</h3>
                <span>
                  {observationStatus === "active"
                    ? t("وافق الطرفان. يُستقبل الفيديو مباشرة من كل مشارك.")
                    : t("تم إرسال طلب الموافقة للطرفين. لا تبدأ المشاهدة قبل موافقتهما.")}
                </span>
              </div>
              <button
                type="button"
                className={styles.iconButton}
                aria-label={t("إيقاف المراقبة")}
                onClick={() => void finishObservation(true, true)}
              >
                <X size={19} />
              </button>
            </header>
            <div className={styles.observerVideos}>
              {(["a", "b"] as const).map((side) => {
                const userId =
                  side === "a"
                    ? observation.room.user_a_id
                    : observation.room.user_b_id;
                const connected = peerStatus[side] === "connected";
                return (
                  <article className={styles.observerVideoCard} key={side}>
                    <header>
                      <strong>{side === "a" ? t("الطرف 1") : t("الطرف 2")}</strong>
                      <span className={connected ? styles.liveStatus : styles.waitingStatus}>
                        {connected ? t("متصل") : t("بانتظار الاتصال")}
                      </span>
                    </header>
                    <video
                      ref={side === "a" ? videoARef : videoBRef}
                      autoPlay
                      muted
                      playsInline
                    />
                    {!remoteStreams[side] && (
                      <div className={styles.videoPlaceholder}>
                        <Video size={24} />
                        <span>{t("سيظهر الفيديو بعد موافقة الطرفين")}</span>
                      </div>
                    )}
                    <bdi className={styles.participantId}>{userId}</bdi>
                    <button
                      type="button"
                      className={styles.dangerButton}
                      disabled={Boolean(busyAction)}
                      onClick={() => void moderateUser(userId, "ban")}
                    >
                      <Ban size={15} />
                      {side === "a" ? t("حظر الطرف 1") : t("حظر الطرف 2")}
                    </button>
                  </article>
                );
              })}
            </div>
            <footer className={styles.modalFooter}>
              <button
                type="button"
                className={styles.dangerButton}
                onClick={() => void finishObservation(true, true)}
              >
                <Eye size={16} />
                {t("إيقاف المراقبة")}
              </button>
              <button
                type="button"
                className={styles.primaryButton}
                disabled={Boolean(busyAction)}
                onClick={() => void forceEndRoom(observation.room)}
              >
                <X size={16} />
                {t("إنهاء الجلسة")}
              </button>
            </footer>
          </section>
        </div>
      )}

      {evidenceReport && (
        <div
          className={styles.modalBackdrop}
          onClick={closeEvidence}
          role="presentation"
        >
          <section
            aria-label={t("معاينة أدلة البلاغ")}
            aria-modal="true"
            className={`${styles.evidenceModal} ${evidenceZoom ? styles.zoomed : ""}`}
            onClick={(event) => event.stopPropagation()}
            role="dialog"
          >
            <button
              type="button"
              className={styles.iconButton}
              aria-label={t("إغلاق")}
              onClick={closeEvidence}
            >
              <X size={20} />
            </button>
            {currentEvidence ? (
              <button
                type="button"
                className={styles.evidenceImageButton}
                onClick={() => setEvidenceZoom((current) => !current)}
                title={t("تكبير أو تصغير")}
              >
                <Image
                  alt={t("لقطة دليل البلاغ")}
                  src={currentEvidence}
                  unoptimized
                  width={1280}
                  height={720}
                />
              </button>
            ) : (
              <p>{t("لا توجد لقطات لهذا البلاغ.")}</p>
            )}
            {evidenceReport.evidence.length > 1 && (
              <div className={styles.evidenceControls}>
                <button
                  type="button"
                  aria-label={t("اللقطة السابقة")}
                  onClick={() =>
                    setEvidenceIndex(
                      (current) =>
                        (current - 1 + evidenceReport.evidence.length) %
                        evidenceReport.evidence.length,
                    )
                  }
                >
                  <ChevronRight size={20} />
                </button>
                <span>
                  {evidenceIndex + 1} / {evidenceReport.evidence.length}
                </span>
                <button
                  type="button"
                  aria-label={t("اللقطة التالية")}
                  onClick={() =>
                    setEvidenceIndex(
                      (current) => (current + 1) % evidenceReport.evidence.length,
                    )
                  }
                >
                  <ChevronLeft size={20} />
                </button>
              </div>
            )}
          </section>
        </div>
      )}
    </section>
  );
}
