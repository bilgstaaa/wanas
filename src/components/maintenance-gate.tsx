"use client";

import { usePathname, useRouter } from "next/navigation";
import {
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import MaintenanceLockScreen from "@/components/maintenance-lock-screen";
import type { Locale } from "@/lib/locale";
import type { MaintenanceStatus } from "@/lib/maintenance-status";
import { getSupabaseClient, isSupabaseConfigured } from "@/lib/supabase";

type MaintenanceGateProps = {
  children: ReactNode;
  initialDashboardBypass: boolean;
  initialStatus: MaintenanceStatus | null;
  locale: Locale;
  serverHasContent: boolean;
};

export default function MaintenanceGate({
  children,
  initialDashboardBypass,
  initialStatus,
  locale,
  serverHasContent,
}: MaintenanceGateProps) {
  const pathname = usePathname();
  const router = useRouter();
  const dashboardByPath = pathname
    ? pathname.split("/").filter(Boolean)[1] === "dashboard"
    : initialDashboardBypass;
  const [status, setStatus] = useState(initialStatus);
  const [routeState, setRouteState] = useState(() => ({
    pathname,
    dashboard: initialDashboardBypass,
    checking: false,
  }));
  if (routeState.pathname !== pathname) {
    setRouteState({
      pathname,
      dashboard: dashboardByPath,
      checking:
        routeState.dashboard &&
        !dashboardByPath &&
        isSupabaseConfigured(),
    });
  }
  const checkingDashboardExit =
    routeState.pathname === pathname && routeState.checking;
  const hasServerContent = useRef(serverHasContent);
  const refreshRequested = useRef(false);
  const refreshTimeout = useRef<number | null>(null);

  useEffect(() => {
    if (dashboardByPath || !isSupabaseConfigured()) return;

    let active = true;
    const finishDashboardCheck = () => {
      if (checkingDashboardExit) {
        setRouteState((current) => ({ ...current, checking: false }));
      }
    };
    const revealAfterFailedDashboardCheck = () => {
      if (checkingDashboardExit) {
        setStatus(
          (current) =>
            current
              ? { ...current }
              : {
                  maintenance_mode: false,
                  maintenance_message_ar: "",
                  maintenance_message_en: "",
                  maintenance_message_fr: "",
                  maintenance_ends_at: null,
                },
        );
      }
      finishDashboardCheck();
    };
    const refreshStatus = async () => {
      try {
        const { data, error } = await getSupabaseClient().rpc(
          "get_public_runtime_status",
        );
        if (!active) return;
        if (error) {
          console.error("Could not refresh maintenance status", {
            code: error.code,
            message: error.message,
            details: error.details,
            hint: error.hint,
          });
          revealAfterFailedDashboardCheck();
          return;
        }

        const nextStatus = data[0];
        if (!nextStatus) {
          console.error("Could not refresh maintenance status", {
            message: "The public runtime status RPC returned no rows.",
          });
          revealAfterFailedDashboardCheck();
          return;
        }

        if (
          !nextStatus.maintenance_mode &&
          !hasServerContent.current
        ) {
          if (!refreshRequested.current) {
            refreshRequested.current = true;
            router.refresh();
            refreshTimeout.current = window.setTimeout(() => {
              refreshRequested.current = false;
              refreshTimeout.current = null;
            }, 8_000);
          }
          return;
        }

        setStatus({
          maintenance_mode: nextStatus.maintenance_mode,
          maintenance_message_ar: nextStatus.maintenance_message_ar,
          maintenance_message_en: nextStatus.maintenance_message_en,
          maintenance_message_fr: nextStatus.maintenance_message_fr,
          maintenance_ends_at: nextStatus.maintenance_ends_at,
        });
        finishDashboardCheck();
      } catch (error) {
        if (!active) return;
        console.error("Could not refresh maintenance status", {
          message: error instanceof Error ? error.message : String(error),
        });
        revealAfterFailedDashboardCheck();
      }
    };

    if (checkingDashboardExit || initialStatus === null) {
      void refreshStatus();
    }
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") {
        void refreshStatus();
      }
    }, 30_000);
    const refreshWhenVisible = () => {
      if (document.visibilityState === "visible") {
        void refreshStatus();
      }
    };
    document.addEventListener("visibilitychange", refreshWhenVisible);

    return () => {
      active = false;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", refreshWhenVisible);
    };
  }, [
    checkingDashboardExit,
    dashboardByPath,
    initialStatus,
    pathname,
    router,
  ]);

  useEffect(
    () => () => {
      if (refreshTimeout.current !== null) {
        window.clearTimeout(refreshTimeout.current);
      }
    },
    [],
  );

  if (
    dashboardByPath ||
    (!status?.maintenance_mode && !checkingDashboardExit)
  ) {
    return children;
  }

  return (
    <MaintenanceLockScreen
      locale={locale}
      maintenanceMessageAr={status?.maintenance_message_ar ?? ""}
      maintenanceMessageEn={status?.maintenance_message_en ?? ""}
      maintenanceMessageFr={status?.maintenance_message_fr ?? ""}
      maintenanceEndsAt={status?.maintenance_ends_at ?? null}
      checking={checkingDashboardExit && !status?.maintenance_mode}
    />
  );
}
