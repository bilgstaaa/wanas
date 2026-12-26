import { createClient } from "@supabase/supabase-js";
import type { Database } from "@/lib/database.types";

export type MaintenanceStatus = Pick<
  Database["public"]["Functions"]["get_public_runtime_status"]["Returns"][number],
  | "maintenance_mode"
  | "maintenance_message_ar"
  | "maintenance_message_en"
  | "maintenance_message_fr"
  | "maintenance_ends_at"
>;

export async function getMaintenanceStatus(): Promise<MaintenanceStatus | null> {
  const supabaseUrl = process.env.NEXT_PUBLIC_SUPABASE_URL?.trim();
  const supabaseAnonKey = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY?.trim();

  if (!supabaseUrl || !supabaseAnonKey) {
    console.error("Could not check maintenance status", {
      missingEnvironmentVariables: [
        !supabaseUrl && "NEXT_PUBLIC_SUPABASE_URL",
        !supabaseAnonKey && "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      ].filter(Boolean),
    });
    return null;
  }

  const supabase = createClient<Database>(supabaseUrl, supabaseAnonKey, {
    auth: {
      autoRefreshToken: false,
      detectSessionInUrl: false,
      persistSession: false,
    },
    global: {
      fetch: (input, init) => fetch(input, { ...init, cache: "no-store" }),
    },
  });

  try {
    const { data, error } = await supabase.rpc("get_public_runtime_status");
    if (error) {
      console.error("Could not check maintenance status", {
        code: error.code,
        message: error.message,
        details: error.details,
        hint: error.hint,
      });
      return null;
    }

    const status = data[0];
    if (!status) {
      console.error("Could not check maintenance status", {
        message: "The public runtime status RPC returned no rows.",
      });
      return null;
    }

    return {
      maintenance_mode: status.maintenance_mode,
      maintenance_message_ar: status.maintenance_message_ar,
      maintenance_message_en: status.maintenance_message_en,
      maintenance_message_fr: status.maintenance_message_fr,
      maintenance_ends_at: status.maintenance_ends_at,
    };
  } catch (error) {
    console.error("Could not check maintenance status", {
      message: error instanceof Error ? error.message : String(error),
    });
    return null;
  }
}
