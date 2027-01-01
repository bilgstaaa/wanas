type TableDefinition<Row, Insert, Update = Partial<Insert>> = {
  Row: Row;
  Insert: Insert;
  Update: Update;
  Relationships: [];
};

export type Database = {
  public: {
    Tables: {
      visitor_profiles: TableDefinition<
        {
          visitor_id: string;
          auth_user_id: string | null;
          gender: "boy" | "girl";
          age_range: "16-21" | "22-28" | "29-39" | "40-49" | "50-60";
          show_name: boolean;
          display_name: string | null;
          is_starred: boolean;
          username: string | null;
          country_code: string | null;
          terms_accepted_at: string;
          created_at: string;
          updated_at: string;
        },
        {
          visitor_id: string;
          auth_user_id?: string | null;
          gender: "boy" | "girl";
          age_range: "16-21" | "22-28" | "29-39" | "40-49" | "50-60";
          show_name: boolean;
          display_name?: string | null;
          is_starred?: boolean;
          username?: string | null;
          country_code?: string | null;
          terms_accepted_at?: string;
          created_at?: string;
          updated_at?: string;
        }
      >;
      visitor_profile_security: TableDefinition<
        {
          visitor_id: string;
          ip_address: string | null;
          user_agent: string | null;
          updated_at: string;
        },
        {
          visitor_id: string;
          ip_address?: string | null;
          user_agent?: string | null;
          updated_at?: string;
        }
      >;
      visitor_profile_identities: TableDefinition<
        {
          id: string;
          visitor_id: string;
          auth_user_id: string;
          provider: "google" | "github";
          provider_subject: string;
          created_at: string;
        },
        {
          id?: string;
          visitor_id: string;
          auth_user_id: string;
          provider: "google" | "github";
          provider_subject: string;
          created_at?: string;
        }
      >;
      waiting_queue: TableDefinition<
        {
          user_id: string;
          preferred_language: string | null;
          preferred_country: string | null;
          queued_at: string;
          last_seen_at: string;
        },
        {
          user_id: string;
          preferred_language?: string | null;
          preferred_country?: string | null;
          queued_at?: string;
          last_seen_at?: string;
        }
      >;
      video_matchmaking_queue: TableDefinition<
        {
          session_id: string;
          user_id: string;
          status: "waiting" | "matched";
          interests: string[];
          peer_session_id: string | null;
          peer_user_id: string | null;
          room_id: string | null;
          queued_at: string;
          last_seen_at: string;
          expires_at: string;
          language_code: string | null;
          country_code: string | null;
          preferred_language: string | null;
          preferred_country: string | null;
          preferred_languages: string[];
          preferred_countries: string[];
          fallback_used: boolean;
        },
        {
          session_id: string;
          user_id: string;
          status?: "waiting" | "matched";
          interests?: string[];
          peer_session_id?: string | null;
          peer_user_id?: string | null;
          room_id?: string | null;
          queued_at?: string;
          last_seen_at?: string;
          expires_at?: string;
          language_code?: string | null;
          country_code?: string | null;
          preferred_language?: string | null;
          preferred_country?: string | null;
          preferred_languages?: string[];
          preferred_countries?: string[];
          fallback_used?: boolean;
        }
      >;
      chat_rooms: TableDefinition<
        {
          id: string;
          user_one_id: string;
          user_two_id: string;
          status: "active" | "ended";
          created_at: string;
          ended_at: string | null;
          expires_at: string;
          match_language: string | null;
          match_country: string | null;
          match_tier: "exact" | "same_language_any" | null;
          average_wait_seconds: number | null;
        },
        {
          id?: string;
          user_one_id: string;
          user_two_id: string;
          status?: "active" | "ended";
          created_at?: string;
          ended_at?: string | null;
          expires_at?: string;
          match_language?: string | null;
          match_country?: string | null;
          match_tier?: "exact" | "same_language_any" | null;
          average_wait_seconds?: number | null;
        }
      >;
      messages: TableDefinition<
        {
          id: string;
          room_id: string;
          sender_id: string;
          body: string;
          created_at: string;
          expires_at: string;
        },
        {
          id?: string;
          room_id: string;
          sender_id: string;
          body: string;
          created_at?: string;
          expires_at?: string;
        }
      >;
      chat_message_reactions: TableDefinition<
        {
          room_id: string;
          message_id: string;
          user_id: string;
          reaction: "❤️" | "✨" | "😂" | "🙂" | "😊";
          created_at: string;
        },
        {
          room_id: string;
          message_id: string;
          user_id: string;
          reaction: "❤️" | "✨" | "😂" | "🙂" | "😊";
          created_at?: string;
        }
      >;
      reports: TableDefinition<
        {
          id: string;
          room_id: string | null;
          video_room_id: string | null;
          reporter_id: string;
          reported_user_id: string;
          reason: string;
          evidence: string[];
          status: "pending" | "reviewed" | "dismissed";
          created_at: string;
        },
        {
          id?: string;
          room_id?: string | null;
          video_room_id?: string | null;
          reporter_id: string;
          reported_user_id: string;
          reason: string;
          evidence?: string[];
          status?: "pending" | "reviewed" | "dismissed";
          created_at?: string;
        }
      >;
      admin_users: TableDefinition<
        {
          user_id: string;
          email: string;
          role: "super_admin" | "moderator";
          can_view_chats: boolean;
          can_view_reports: boolean;
          can_ban_ips: boolean;
          can_manage_admins: boolean;
          can_manage_settings: boolean;
          can_view_visitor_profiles: boolean;
          is_active: boolean;
          created_at: string;
        },
        {
          user_id: string;
          email: string;
          role: "super_admin" | "moderator";
          can_view_chats?: boolean;
          can_view_reports?: boolean;
          can_ban_ips?: boolean;
          can_manage_admins?: boolean;
          can_manage_settings?: boolean;
          can_view_visitor_profiles?: boolean;
          is_active?: boolean;
          created_at?: string;
        }
      >;
      user_sessions_ip: TableDefinition<
        {
          user_id: string;
          ip_address: string;
          user_agent: string | null;
          last_activity_at: string;
        },
        {
          user_id: string;
          ip_address: string;
          user_agent?: string | null;
          last_activity_at?: string;
        }
      >;
      banned_ips: TableDefinition<
        {
          ip_address: string;
          reason: string;
          banned_by: string;
          expires_at: string | null;
          created_at: string;
        },
        {
          ip_address: string;
          reason: string;
          banned_by: string;
          expires_at?: string | null;
          created_at?: string;
        }
      >;
      admin_audit_logs: TableDefinition<
        {
          id: string;
          admin_id: string;
          action: string;
          target_type: string;
          target_id: string;
          details: Record<string, unknown>;
          created_at: string;
        },
        {
          id?: string;
          admin_id: string;
          action: string;
          target_type: string;
          target_id: string;
          details?: Record<string, unknown>;
          created_at?: string;
        }
      >;
      system_settings: TableDefinition<
        {
          singleton: boolean;
          maintenance_mode: boolean;
          read_only_mode: boolean;
          allow_guest_login: boolean;
          maintenance_message_ar: string;
          maintenance_message_en: string;
          maintenance_message_fr: string;
          maintenance_ends_at: string | null;
          max_concurrent_users: number;
          announcement_text: string;
          announcement_type: "info" | "warning" | "urgent";
          announcement_expires_at: string | null;
          max_messages_per_minute: number;
          matchmaking_cooldown_seconds: number;
          matchmaking_fallback_delay_seconds: number;
          allow_any_country_fallback: boolean;
          updated_at: string;
          updated_by: string | null;
        },
        {
          singleton?: boolean;
          maintenance_mode?: boolean;
          read_only_mode?: boolean;
          allow_guest_login?: boolean;
          maintenance_message_ar?: string;
          maintenance_message_en?: string;
          maintenance_message_fr?: string;
          maintenance_ends_at?: string | null;
          max_concurrent_users?: number;
          announcement_text?: string;
          announcement_type?: "info" | "warning" | "urgent";
          announcement_expires_at?: string | null;
          max_messages_per_minute?: number;
          matchmaking_cooldown_seconds?: number;
          matchmaking_fallback_delay_seconds?: number;
          allow_any_country_fallback?: boolean;
          updated_at?: string;
          updated_by?: string | null;
        }
      >;
      blocked_content_terms: TableDefinition<
        {
          id: string;
          pattern: string;
          match_type: "phrase" | "link";
          is_active: boolean;
          created_by: string;
          created_at: string;
        },
        {
          id?: string;
          pattern: string;
          match_type?: "phrase" | "link";
          is_active?: boolean;
          created_by?: string;
          created_at?: string;
        }
      >;
      user_warnings: TableDefinition<
        {
          id: string;
          report_id: string;
          user_id: string;
          issued_by: string;
          message: string;
          acknowledged_at: string | null;
          created_at: string;
        },
        {
          id?: string;
          report_id: string;
          user_id: string;
          issued_by: string;
          message: string;
          acknowledged_at?: string | null;
          created_at?: string;
        }
      >;
      moderation_terms: TableDefinition<
        {
          id: string;
          term: string;
          created_by: string;
          created_at: string;
        },
        {
          id?: string;
          term: string;
          created_by?: string;
          created_at?: string;
        }
      >;
      blocked_sessions: TableDefinition<
        {
          blocker_id: string;
          blocked_user_id: string;
          created_at: string;
        },
        {
          blocker_id: string;
          blocked_user_id: string;
          created_at?: string;
        }
      >;
      video_settings: TableDefinition<
        {
          singleton: boolean;
          maintenance_enabled: boolean;
          maintenance_message: string;
          maintenance_eta: string | null;
          allow_admin_bypass: boolean;
          updated_at: string;
        },
        {
          singleton?: boolean;
          maintenance_enabled?: boolean;
          maintenance_message?: string;
          maintenance_eta?: string | null;
          allow_admin_bypass?: boolean;
          updated_at?: string;
        }
      >;
      video_moderation_logs: TableDefinition<
        {
          id: number;
          admin_id: string;
          action: string;
          target_type: string;
          target_id: string;
          details: Record<string, unknown>;
          created_at: string;
        },
        {
          id?: number;
          admin_id: string;
          action: string;
          target_type: string;
          target_id: string;
          details?: Record<string, unknown>;
          created_at?: string;
        }
      >;
      video_user_bans: TableDefinition<
        {
          user_id: string;
          issued_by: string;
          reason: string;
          created_at: string;
          expires_at: string | null;
        },
        {
          user_id: string;
          issued_by: string;
          reason: string;
          created_at?: string;
          expires_at?: string | null;
        }
      >;
      video_observer_sessions: TableDefinition<
        {
          id: string;
          room_id: string;
          user_a_id: string;
          user_b_id: string;
          requested_by: string;
          status: "pending" | "active" | "rejected" | "ended" | "expired";
          user_a_accepted: boolean;
          user_b_accepted: boolean;
          created_at: string;
          expires_at: string;
          accepted_at: string | null;
          ended_at: string | null;
        },
        {
          id?: string;
          room_id: string;
          user_a_id: string;
          user_b_id: string;
          requested_by: string;
          status?: "pending" | "active" | "rejected" | "ended" | "expired";
          user_a_accepted?: boolean;
          user_b_accepted?: boolean;
          created_at?: string;
          expires_at: string;
          accepted_at?: string | null;
          ended_at?: string | null;
        }
      >;
    };
    Views: Record<string, never>;
    Functions: {
      cleanup_expired_messages: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      admin_purge_all_messages: {
        Args: Record<PropertyKey, never>;
        Returns: number;
      };
      upsert_visitor_profile: {
        Args: {
          p_visitor_id: string;
          p_gender: string;
          p_age_range: string;
          p_show_name: boolean;
          p_display_name: string | null;
          p_username: string | null;
          p_ip_address: string | null;
          p_user_agent: string | null;
        };
        Returns: boolean;
      };
      update_visitor_profile_display: {
        Args: {
          p_visitor_id: string;
          p_display_name: string;
          p_username: string;
          p_show_name: boolean;
        };
        Returns: boolean;
      };
      match_stranger: {
        Args: {
          p_language?: string | null;
          p_country?: string | null;
        };
        Returns: { room_id: string | null; matched: boolean }[];
      };
      cancel_matchmaking: {
        Args: Record<PropertyKey, never>;
        Returns: string | null;
      };
      start_video_matchmaking: {
        Args: {
          p_session_id: string;
          p_excluded_sessions: string[];
          p_interests: string[];
          p_language_code: string | null;
          p_country_code: string | null;
          p_preferred_languages: string[];
          p_preferred_countries: string[];
        };
        Returns: {
          status: string;
          room_id: string | null;
          peer_session_id: string | null;
          peer_user_id: string | null;
          fallback_used: boolean;
        }[];
      };
      report_video_participant: {
        Args: {
          p_session_id: string;
          p_reason: string;
          p_screenshots: string[];
          p_block_user: boolean;
        };
        Returns: string;
      };
      get_video_match_state: {
        Args: { p_session_id: string };
        Returns: {
          fallback_used: boolean;
          status: string;
          room_id: string | null;
          peer_session_id: string | null;
          peer_user_id: string | null;
        }[];
      };
      get_public_video_maintenance: {
        Args: Record<PropertyKey, never>;
        Returns: {
          maintenance_enabled: boolean;
          maintenance_message: string;
          maintenance_eta: string | null;
        }[];
      };
      admin_get_video_settings: {
        Args: Record<PropertyKey, never>;
        Returns: {
          maintenance_enabled: boolean;
          maintenance_message: string;
          maintenance_eta: string | null;
          allow_admin_bypass: boolean;
          updated_at: string;
        }[];
      };
      admin_update_video_settings: {
        Args: {
          p_maintenance_enabled: boolean;
          p_maintenance_message: string;
          p_maintenance_eta: string | null;
          p_allow_admin_bypass: boolean;
        };
        Returns: {
          maintenance_enabled: boolean;
          maintenance_message: string;
          maintenance_eta: string | null;
          allow_admin_bypass: boolean;
          updated_at: string;
        }[];
      };
      admin_list_active_video_rooms: {
        Args: Record<PropertyKey, never>;
        Returns: {
          room_id: string;
          session_a_id: string;
          session_b_id: string;
          user_a_id: string;
          user_b_id: string;
          started_at: string;
          user_a_connected: boolean;
          user_b_connected: boolean;
        }[];
      };
      admin_list_video_reports: {
        Args: { p_status?: string | null };
        Returns: {
          id: string;
          video_room_id: string;
          reporter_id: string;
          reported_user_id: string;
          reason: string;
          evidence: string[];
          status: string;
          created_at: string;
        }[];
      };
      admin_set_video_report_status: {
        Args: { p_report_id: string; p_status: string };
        Returns: boolean;
      };
      admin_moderate_video_user: {
        Args: { p_user_id: string; p_action: string; p_reason?: string };
        Returns: boolean;
      };
      admin_list_video_bans: {
        Args: Record<PropertyKey, never>;
        Returns: {
          user_id: string;
          reason: string;
          issued_by: string;
          created_at: string;
          expires_at: string | null;
        }[];
      };
      admin_force_end_video_session: {
        Args: { p_session_id: string };
        Returns: boolean;
      };
      admin_request_video_observation: {
        Args: { p_room_id: string };
        Returns: { observer_session_id: string; expires_at: string }[];
      };
      video_get_pending_observer_requests: {
        Args: { p_session_id: string };
        Returns: {
          observer_session_id: string;
          expires_at: string;
          status: string;
        }[];
      };
      video_respond_to_observer_request: {
        Args: {
          p_observer_session_id: string;
          p_session_id: string;
          p_accept: boolean;
        };
        Returns: boolean;
      };
      admin_get_video_observation_state: {
        Args: { p_observer_session_id: string };
        Returns: {
          observer_session_id: string;
          room_id: string;
          user_a_id: string;
          user_b_id: string;
          status: string;
          expires_at: string;
        }[];
      };
      admin_end_video_observation: {
        Args: { p_observer_session_id: string };
        Returns: boolean;
      };
      video_stop_observer_session: {
        Args: { p_observer_session_id: string; p_session_id: string };
        Returns: boolean;
      };
      cancel_video_matchmaking: {
        Args: { p_session_id: string };
        Returns: {
          peer_session_id: string | null;
          peer_user_id: string | null;
          room_id: string | null;
        }[];
      };
      end_chat_room: {
        Args: { p_room_id: string };
        Returns: boolean;
      };
      report_and_block_stranger: {
        Args: { p_room_id: string; p_reason: string };
        Returns: string;
      };
      get_public_announcement: {
        Args: Record<PropertyKey, never>;
        Returns: string | null;
      };
      get_public_runtime_status: {
        Args: Record<PropertyKey, never>;
        Returns: {
          maintenance_mode: boolean;
          read_only_mode: boolean;
          allow_guest_login: boolean;
          maintenance_message_ar: string;
          maintenance_message_en: string;
          maintenance_message_fr: string;
          maintenance_ends_at: string | null;
          announcement_text: string | null;
          announcement_type: "info" | "warning" | "urgent";
          announcement_expires_at: string | null;
        }[];
      };
      admin_get_dashboard_stats: {
        Args: Record<PropertyKey, never>;
        Returns: {
          queue_count: number | null;
          active_rooms: number | null;
          total_conversations: number | null;
          pending_reports: number | null;
          active_bans: number | null;
          maintenance_mode: boolean;
        }[];
      };
      admin_list_visitor_profiles: {
        Args: {
          p_search?: string | null;
          p_account_type?: string;
          p_age_range?: string | null;
          p_sort_by?: string;
          p_sort_direction?: string;
          p_page_size?: number;
          p_offset?: number;
        };
        Returns: {
          total_count: number;
          filtered_count: number;
          profiles: {
            visitor_id: string;
            gender: "boy" | "girl";
            age_range: "16-21" | "22-28" | "29-39" | "40-49" | "50-60";
            show_name: boolean;
            display_name: string | null;
            username: string | null;
            is_starred: boolean;
            terms_accepted_at: string;
            created_at: string;
            updated_at: string;
            ip_address?: string | null;
          }[];
        };
      };
      admin_set_visitor_star: {
        Args: {
          p_visitor_id: string;
          p_is_starred: boolean;
        };
        Returns: boolean;
      };
      admin_clear_visitor_username: {
        Args: {
          p_visitor_id: string;
        };
        Returns: {
          cleared: boolean;
          previous_username: string | null;
        }[];
      };
      get_public_visitor_star: {
        Args: {
          p_visitor_id: string;
        };
        Returns: boolean;
      };
      link_visitor_profile_to_current_user: {
        Args: {
          p_visitor_id: string;
        };
        Returns: boolean;
      };
      get_peer_chat_passport: {
        Args: {
          p_room_id: string;
        };
        Returns: {
          is_registered: boolean;
          display_name: string | null;
          username: string | null;
          is_starred: boolean;
          country_code: string | null;
          total_chats_count: number;
          chats_today: number;
          chats_last_7d: number;
          chats_last_30d: number;
          top_countries: {
            country_code: string;
            count: number;
          }[];
        };
      };
      admin_get_wanas_tree: {
        Args: Record<PropertyKey, never>;
        Returns: {
          generated_at: string;
          summary: {
            waiting_count: number;
            active_rooms: number;
            exact_match_percentage: number | null;
            average_wait_seconds: number | null;
          };
          branches: {
            language_code: string;
            country_code: string;
            waiting_count: number;
            active_rooms: number;
            status: "waiting" | "active" | "both";
          }[];
        };
      };
      admin_get_activity_analytics: {
        Args: Record<PropertyKey, never>;
        Returns: {
          activity_date: string;
          conversations: number | null;
          reports: number | null;
        }[];
      };
      admin_list_reports: {
        Args: { p_status?: string };
        Returns: {
          id: string;
          reporter_id: string;
          reported_user_id: string;
          room_id: string | null;
          video_room_id: string | null;
          report_type: string;
          room_expires_at: string | null;
          reason: string;
          status: string;
          created_at: string;
          reported_ip_address: string | null;
          room_active: boolean;
        }[];
      };
      admin_list_chat_rooms: {
        Args: { p_search?: string | null; p_status?: string };
        Returns: {
          room_id: string;
          user_one_id: string;
          user_two_id: string;
          status: string;
          created_at: string;
          ended_at: string | null;
          expires_at: string;
          has_reports: boolean;
          has_flagged_words: boolean;
        }[];
      };
      admin_read_chat_room: {
        Args: { p_room_id: string };
        Returns: {
          id: string;
          room_id: string;
          sender_id: string;
          body: string;
          created_at: string;
          expires_at: string;
        }[];
      };
      admin_read_report_chat: {
        Args: { p_report_id: string };
        Returns: {
          id: string;
          room_id: string;
          sender_id: string;
          body: string;
          created_at: string;
          expires_at: string;
        }[];
      };
      admin_get_room_user_ips: {
        Args: { p_room_id: string };
        Returns: { user_id: string; ip_address: string }[];
      };
      admin_set_report_status: {
        Args: { p_report_id: string; p_status: string };
        Returns: boolean;
      };
      admin_force_end_chat_room: {
        Args: { p_room_id: string };
        Returns: boolean;
      };
      admin_ban_ip: {
        Args: {
          p_ip_address: string;
          p_reason: string;
          p_duration: string;
          p_user_id?: string | null;
          p_room_id?: string | null;
          p_report_id?: string | null;
        };
        Returns: boolean;
      };
      admin_unban_ip: {
        Args: { p_ip_address: string };
        Returns: boolean;
      };
      admin_list_banned_ips: {
        Args: Record<PropertyKey, never>;
        Returns: {
          ip_address: string;
          reason: string;
          banned_by: string;
          banned_by_email: string | null;
          expires_at: string | null;
          created_at: string;
        }[];
      };
      admin_list_moderation_terms: {
        Args: Record<PropertyKey, never>;
        Returns: {
          id: string;
          term: string;
          created_by: string;
          created_at: string;
        }[];
      };
      admin_warn_reported_user: {
        Args: { p_report_id: string; p_message: string };
        Returns: string;
      };
    };
    Enums: Record<string, never>;
    CompositeTypes: Record<string, never>;
  };
};

export type ChatRoom = Database["public"]["Tables"]["chat_rooms"]["Row"];
export type ChatMessage = Database["public"]["Tables"]["messages"]["Row"];
