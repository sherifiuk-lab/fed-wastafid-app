export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      ad_opens: {
        Row: {
          ad_key: string;
          awarded: number;
          created_at: string;
          device_id: string;
          id: number;
          ip_hash: string;
          sharer_phone: string;
        };
        ComputedFields: never;
        Insert: {
          ad_key?: string;
          awarded?: number;
          created_at?: string;
          device_id: string;
          id?: number;
          ip_hash: string;
          sharer_phone: string;
        };
        Update: {
          ad_key?: string;
          awarded?: number;
          created_at?: string;
          device_id?: string;
          id?: number;
          ip_hash?: string;
          sharer_phone?: string;
        };
        Relationships: [];
      };
      admin_notifications: {
        Row: {
          body: string;
          created_at: string;
          id: string;
          title: string;
        };
        ComputedFields: never;
        Insert: {
          body?: string;
          created_at?: string;
          id?: string;
          title: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          id?: string;
          title?: string;
        };
        Relationships: [];
      };
      admins: {
        Row: {
          user_id: string;
        };
        ComputedFields: never;
        Insert: {
          user_id: string;
        };
        Update: {
          user_id?: string;
        };
        Relationships: [];
      };
      ads: {
        Row: {
          created_at: string;
          description: string;
          expires_at: string | null;
          id: string;
          link: string;
          media_type: string;
          sort_order: number;
          status: string;
          title: string;
          url: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          description?: string;
          expires_at?: string | null;
          id?: string;
          link?: string;
          media_type?: string;
          sort_order?: number;
          status?: string;
          title?: string;
          url: string;
        };
        Update: {
          created_at?: string;
          description?: string;
          expires_at?: string | null;
          id?: string;
          link?: string;
          media_type?: string;
          sort_order?: number;
          status?: string;
          title?: string;
          url?: string;
        };
        Relationships: [];
      };
      claims: {
        Row: {
          created_at: string;
          delivered_at: string | null;
          id: string;
          member_name: string;
          member_phone: string;
          points: number;
          reward_id: string | null;
          reward_title: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          delivered_at?: string | null;
          id?: string;
          member_name: string;
          member_phone: string;
          points: number;
          reward_id?: string | null;
          reward_title: string;
          status?: string;
        };
        Update: {
          created_at?: string;
          delivered_at?: string | null;
          id?: string;
          member_name?: string;
          member_phone?: string;
          points?: number;
          reward_id?: string | null;
          reward_title?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'claims_reward_id_fkey';
            columns: ['reward_id'];
            isOneToOne: false;
            referencedRelation: 'rewards';
            referencedColumns: ['id'];
          },
        ];
      };
      contacts: {
        Row: {
          created_at: string;
          name: string;
          owner_phone: string;
          phone: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          name?: string;
          owner_phone: string;
          phone: string;
        };
        Update: {
          created_at?: string;
          name?: string;
          owner_phone?: string;
          phone?: string;
        };
        Relationships: [];
      };
      draw_entries: {
        Row: {
          joined_at: string;
          name: string;
          phone: string;
          points_paid: number;
          round_id: string;
        };
        ComputedFields: never;
        Insert: {
          joined_at?: string;
          name?: string;
          phone: string;
          points_paid?: number;
          round_id: string;
        };
        Update: {
          joined_at?: string;
          name?: string;
          phone?: string;
          points_paid?: number;
          round_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'draw_entries_round_id_fkey';
            columns: ['round_id'];
            isOneToOne: false;
            referencedRelation: 'draw_rounds';
            referencedColumns: ['id'];
          },
        ];
      };
      draw_rounds: {
        Row: {
          countdown_minutes: number;
          created_at: string;
          deduct_points: boolean;
          draw_at: string | null;
          drawn_at: string | null;
          id: string;
          min_participants: number;
          points: number;
          reward_id: string;
          reward_title: string;
          sponsor_name: string;
          status: string;
          winners_count: number;
          _draw_route: Json | null;
        };
        ComputedFields: '_draw_route';
        Insert: {
          countdown_minutes?: number;
          created_at?: string;
          deduct_points?: boolean;
          draw_at?: string | null;
          drawn_at?: string | null;
          id?: string;
          min_participants?: number;
          points?: number;
          reward_id: string;
          reward_title?: string;
          sponsor_name?: string;
          status?: string;
          winners_count?: number;
        };
        Update: {
          countdown_minutes?: number;
          created_at?: string;
          deduct_points?: boolean;
          draw_at?: string | null;
          drawn_at?: string | null;
          id?: string;
          min_participants?: number;
          points?: number;
          reward_id?: string;
          reward_title?: string;
          sponsor_name?: string;
          status?: string;
          winners_count?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'draw_rounds_reward_id_fkey';
            columns: ['reward_id'];
            isOneToOne: false;
            referencedRelation: 'rewards';
            referencedColumns: ['id'];
          },
        ];
      };
      draw_winners: {
        Row: {
          claimed_at: string | null;
          name: string;
          phone: string;
          prize_code: string;
          prize_link: string;
          rank: number;
          round_id: string;
        };
        ComputedFields: never;
        Insert: {
          claimed_at?: string | null;
          name?: string;
          phone: string;
          prize_code?: string;
          prize_link?: string;
          rank: number;
          round_id: string;
        };
        Update: {
          claimed_at?: string | null;
          name?: string;
          phone?: string;
          prize_code?: string;
          prize_link?: string;
          rank?: number;
          round_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'draw_winners_round_id_fkey';
            columns: ['round_id'];
            isOneToOne: false;
            referencedRelation: 'draw_rounds';
            referencedColumns: ['id'];
          },
        ];
      };
      member_sessions: {
        Row: {
          created_at: string;
          last_used: string;
          phone: string;
          token_hash: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          last_used?: string;
          phone: string;
          token_hash: string;
        };
        Update: {
          created_at?: string;
          last_used?: string;
          phone?: string;
          token_hash?: string;
        };
        Relationships: [];
      };
      members: {
        Row: {
          avatar: string;
          ban_reason: string;
          banned_until: string | null;
          created_at: string;
          failed_logins: number;
          governorate: string;
          id: string;
          invited_by: string | null;
          is_new: boolean;
          locked_until: string | null;
          name: string;
          phone: string;
          pin_hash: string | null;
          points: number;
          registered_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          avatar?: string;
          ban_reason?: string;
          banned_until?: string | null;
          created_at?: string;
          failed_logins?: number;
          governorate?: string;
          id?: string;
          invited_by?: string | null;
          is_new?: boolean;
          locked_until?: string | null;
          name: string;
          phone: string;
          pin_hash?: string | null;
          points?: number;
          registered_at?: string | null;
        };
        Update: {
          avatar?: string;
          ban_reason?: string;
          banned_until?: string | null;
          created_at?: string;
          failed_logins?: number;
          governorate?: string;
          id?: string;
          invited_by?: string | null;
          is_new?: boolean;
          locked_until?: string | null;
          name?: string;
          phone?: string;
          pin_hash?: string | null;
          points?: number;
          registered_at?: string | null;
        };
        Relationships: [];
      };
      push_tokens: {
        Row: {
          created_at: string;
          last_seen: string;
          phone: string;
          platform: string;
          token: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          last_seen?: string;
          phone: string;
          platform: string;
          token: string;
        };
        Update: {
          created_at?: string;
          last_seen?: string;
          phone?: string;
          platform?: string;
          token?: string;
        };
        Relationships: [];
      };
      referral_signups: {
        Row: {
          awarded: number;
          created_at: string;
          inviter_phone: string;
          ip_hash: string;
          new_phone: string;
        };
        ComputedFields: never;
        Insert: {
          awarded?: number;
          created_at?: string;
          inviter_phone: string;
          ip_hash: string;
          new_phone: string;
        };
        Update: {
          awarded?: number;
          created_at?: string;
          inviter_phone?: string;
          ip_hash?: string;
          new_phone?: string;
        };
        Relationships: [];
      };
      reward_secrets: {
        Row: {
          prize_codes: string;
          prize_link: string;
          reward_id: string;
        };
        ComputedFields: never;
        Insert: {
          prize_codes?: string;
          prize_link?: string;
          reward_id: string;
        };
        Update: {
          prize_codes?: string;
          prize_link?: string;
          reward_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'reward_secrets_reward_id_fkey';
            columns: ['reward_id'];
            isOneToOne: true;
            referencedRelation: 'rewards';
            referencedColumns: ['id'];
          },
        ];
      };
      rewards: {
        Row: {
          countdown_minutes: number;
          created_at: string;
          deduct_points: boolean;
          description: string;
          id: string;
          min_participants: number;
          points: number;
          sort_order: number;
          sponsor_name: string;
          title: string;
          winners_count: number;
        };
        ComputedFields: never;
        Insert: {
          countdown_minutes?: number;
          created_at?: string;
          deduct_points?: boolean;
          description?: string;
          id?: string;
          min_participants?: number;
          points: number;
          sort_order?: number;
          sponsor_name?: string;
          title: string;
          winners_count?: number;
        };
        Update: {
          countdown_minutes?: number;
          created_at?: string;
          deduct_points?: boolean;
          description?: string;
          id?: string;
          min_participants?: number;
          points?: number;
          sort_order?: number;
          sponsor_name?: string;
          title?: string;
          winners_count?: number;
        };
        Relationships: [];
      };
      settings: {
        Row: {
          key: string;
          value: NonNullable<Json>;
        };
        ComputedFields: never;
        Insert: {
          key: string;
          value: NonNullable<Json>;
        };
        Update: {
          key?: string;
          value?: NonNullable<Json>;
        };
        Relationships: [];
      };
      user_notifications: {
        Row: {
          body: string;
          created_at: string;
          data: NonNullable<Json>;
          id: string;
          kind: string;
          phone: string;
          push: boolean;
          pushed_at: string | null;
          read_at: string | null;
          title: string;
        };
        ComputedFields: never;
        Insert: {
          body?: string;
          created_at?: string;
          data?: NonNullable<Json>;
          id?: string;
          kind: string;
          phone: string;
          push?: boolean;
          pushed_at?: string | null;
          read_at?: string | null;
          title: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          data?: NonNullable<Json>;
          id?: string;
          kind?: string;
          phone?: string;
          push?: boolean;
          pushed_at?: string | null;
          read_at?: string | null;
          title?: string;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      _account_payload: { Args: { p_phone: string; p_token: string }; Returns: Json };
      _countdown_text: { Args: { p_minutes: number }; Returns: string };
      _draw_countdown: { Args: Record<PropertyKey, never>; Returns: string };
      _draw_item: {
        Args: {
          p_me: string;
          p_round: Omit<
            Database['public']['Tables']['draw_rounds']['Row'],
            Database['public']['Tables']['draw_rounds']['ComputedFields']
          >;
        };
        Returns: Json;
      };
      _draw_results_for: { Args: Record<PropertyKey, never>; Returns: string };
      _draw_route: {
        Args: {
          p_round: Omit<
            Database['public']['Tables']['draw_rounds']['Row'],
            Database['public']['Tables']['draw_rounds']['ComputedFields']
          >;
        };
        Returns: Json;
      };
      _ensure_round: {
        Args: { p_reward_id: string };
        Returns: {
          countdown_minutes: number;
          created_at: string;
          deduct_points: boolean;
          draw_at: string | null;
          drawn_at: string | null;
          id: string;
          min_participants: number;
          points: number;
          reward_id: string;
          reward_title: string;
          sponsor_name: string;
          status: string;
          winners_count: number;
        };
        SetofOptions: {
          from: '*';
          to: 'draw_rounds';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      _ip_hash: { Args: Record<PropertyKey, never>; Returns: string };
      _new_session: { Args: { p_phone: string }; Returns: string };
      _notify: {
        Args: {
          p_body: string;
          p_data?: Json;
          p_kind: string;
          p_phone: string;
          p_push?: boolean;
          p_title: string;
        };
        Returns: undefined;
      };
      _points_today: { Args: { p_phone: string }; Returns: number };
      _require_me: { Args: { p_phone: string }; Returns: undefined };
      _run_draw: { Args: { p_round_id: string }; Returns: undefined };
      _session_phone: { Args: Record<PropertyKey, never>; Returns: string };
      _setting_int: { Args: { p_default: number; p_key: string }; Returns: number };
      account_status: { Args: { p_phone: string }; Returns: Json };
      add_members: { Args: { p_contacts: Json; p_sender_phone: string }; Returns: Json };
      add_members__impl: { Args: { p_contacts: Json; p_sender_phone: string }; Returns: Json };
      admin_draw_action: { Args: { p_action: string; p_reward_id: string }; Returns: Json };
      admin_draws: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_member_action: {
        Args: { p_action: string; p_days?: number; p_phone: string; p_reason?: string };
        Returns: Json;
      };
      admin_registered: {
        Args: { p_gov?: string; p_limit?: number; p_offset?: number; p_search?: string };
        Returns: Json;
      };
      admin_reset_pin: { Args: { p_phone: string }; Returns: undefined };
      admin_share_stats: { Args: Record<PropertyKey, never>; Returns: Json };
      change_pin: { Args: { p_new: string; p_old: string; p_phone: string }; Returns: undefined };
      check_phones: { Args: { p_phones: string[] }; Returns: string[] };
      claim_pin: { Args: { p_phone: string; p_pin: string }; Returns: Json };
      claim_reward: { Args: { p_phone: string; p_reward_id: string }; Returns: Json };
      claim_reward__impl: { Args: { p_phone: string; p_reward_id: string }; Returns: Json };
      community_stats: { Args: Record<PropertyKey, never>; Returns: Json };
      dispatch_push: { Args: Record<PropertyKey, never>; Returns: boolean };
      draw_join: { Args: { p_phone: string; p_reward_id: string }; Returns: Json };
      draws_overview: { Args: Record<PropertyKey, never>; Returns: Json };
      get_my_points: { Args: { p_phone: string }; Returns: number };
      get_my_points__impl: { Args: { p_phone: string }; Returns: number };
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
      login_account: { Args: { p_phone: string; p_pin: string }; Returns: Json };
      logout_session: { Args: Record<PropertyKey, never>; Returns: undefined };
      mark_notifications_read: { Args: { p_ids?: string[]; p_phone: string }; Returns: number };
      my_claims: {
        Args: { p_phone: string };
        Returns: {
          created_at: string;
          id: string;
          points: number;
          reward_title: string;
          status: string;
        }[];
      };
      my_claims__impl: {
        Args: { p_phone: string };
        Returns: {
          created_at: string;
          id: string;
          points: number;
          reward_title: string;
          status: string;
        }[];
      };
      my_contacts_sent: { Args: { p_phone: string }; Returns: Json };
      my_draws: { Args: { p_phone: string }; Returns: Json };
      my_notifications: { Args: { p_limit?: number; p_phone: string }; Returns: Json };
      my_prize: { Args: { p_round_id: string }; Returns: Json };
      my_share_stats: { Args: { p_phone: string }; Returns: Json };
      my_tree: { Args: { p_phone: string }; Returns: Json };
      register_account: {
        Args: {
          p_invited_by: string;
          p_name: string;
          p_phone: string;
          p_pin: string;
          p_ref_phone?: string;
        };
        Returns: Json;
      };
      register_push_token: {
        Args: { p_phone: string; p_platform: string; p_token: string };
        Returns: undefined;
      };
      register_user: {
        Args: { p_invited_by?: string; p_name: string; p_phone: string };
        Returns: number;
      };
      run_due_draws: { Args: Record<PropertyKey, never>; Returns: number };
      set_my_avatar: { Args: { p_avatar: string; p_phone: string }; Returns: Json };
      track_open: {
        Args: { p_ad_id: string; p_device: string; p_ref_phone: string };
        Returns: Json;
      };
      unregister_push_token: { Args: { p_token: string }; Returns: undefined };
      update_my_profile: {
        Args: { p_governorate: string; p_name: string; p_phone: string };
        Returns: Json;
      };
    };
    Enums: {
      [_ in never]: never;
    };
    CompositeTypes: {
      [_ in never]: never;
    };
  };
};

type DatabaseWithoutInternals = Omit<Database, '__InternalSupabase'>;

type DefaultSchema = DatabaseWithoutInternals[Extract<keyof Database, 'public'>];

export type Tables<
  DefaultSchemaTableNameOrOptions extends
    | keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
        DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? (DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'] &
      DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Views'])[TableName] extends {
      Row: infer R;
    }
    ? R
    : never
  : DefaultSchemaTableNameOrOptions extends keyof (DefaultSchema['Tables'] & DefaultSchema['Views'])
    ? (DefaultSchema['Tables'] & DefaultSchema['Views'])[DefaultSchemaTableNameOrOptions] extends {
        Row: infer R;
      }
      ? R
      : never
    : never;

export type TablesInsert<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Insert: infer I;
    }
    ? I
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Insert: infer I;
      }
      ? I
      : never
    : never;

export type TablesUpdate<
  DefaultSchemaTableNameOrOptions extends
    keyof DefaultSchema['Tables'] | { schema: keyof DatabaseWithoutInternals },
  TableName extends (DefaultSchemaTableNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables']
    : never) = never,
> = DefaultSchemaTableNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaTableNameOrOptions['schema']]['Tables'][TableName] extends {
      Update: infer U;
    }
    ? U
    : never
  : DefaultSchemaTableNameOrOptions extends keyof DefaultSchema['Tables']
    ? DefaultSchema['Tables'][DefaultSchemaTableNameOrOptions] extends {
        Update: infer U;
      }
      ? U
      : never
    : never;

export type Enums<
  DefaultSchemaEnumNameOrOptions extends
    keyof DefaultSchema['Enums'] | { schema: keyof DatabaseWithoutInternals },
  EnumName extends (DefaultSchemaEnumNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums']
    : never) = never,
> = DefaultSchemaEnumNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[DefaultSchemaEnumNameOrOptions['schema']]['Enums'][EnumName]
  : DefaultSchemaEnumNameOrOptions extends keyof DefaultSchema['Enums']
    ? DefaultSchema['Enums'][DefaultSchemaEnumNameOrOptions]
    : never;

export type CompositeTypes<
  PublicCompositeTypeNameOrOptions extends
    keyof DefaultSchema['CompositeTypes'] | { schema: keyof DatabaseWithoutInternals },
  CompositeTypeName extends (PublicCompositeTypeNameOrOptions extends {
    schema: keyof DatabaseWithoutInternals;
  }
    ? keyof DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes']
    : never) = never,
> = PublicCompositeTypeNameOrOptions extends { schema: keyof DatabaseWithoutInternals }
  ? DatabaseWithoutInternals[PublicCompositeTypeNameOrOptions['schema']]['CompositeTypes'][CompositeTypeName]
  : PublicCompositeTypeNameOrOptions extends keyof DefaultSchema['CompositeTypes']
    ? DefaultSchema['CompositeTypes'][PublicCompositeTypeNameOrOptions]
    : never;

export const Constants = {
  public: {
    Enums: {},
  },
} as const;
