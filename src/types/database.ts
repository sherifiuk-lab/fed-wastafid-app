export type Json = string | number | boolean | null | { [key: string]: Json | undefined } | Json[];

export type Database = {
  public: {
    Tables: {
      activity_days: {
        Row: {
          ad_seconds: number;
          app_seconds: number;
          day: string;
          last_ping_at: string | null;
          phone: string;
        };
        ComputedFields: never;
        Insert: {
          ad_seconds?: number;
          app_seconds?: number;
          day: string;
          last_ping_at?: string | null;
          phone: string;
        };
        Update: {
          ad_seconds?: number;
          app_seconds?: number;
          day?: string;
          last_ping_at?: string | null;
          phone?: string;
        };
        Relationships: [];
      };
      activity_devices: {
        Row: {
          bound_at: string;
          device_id: string;
          phone: string;
        };
        ComputedFields: never;
        Insert: {
          bound_at?: string;
          device_id: string;
          phone: string;
        };
        Update: {
          bound_at?: string;
          device_id?: string;
          phone?: string;
        };
        Relationships: [];
      };
      ad_categories: {
        Row: {
          color: string;
          created_at: string;
          created_by: string | null;
          id: string;
          name: string;
          sort_order: number;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          color?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name: string;
          sort_order?: number;
          status?: string;
        };
        Update: {
          color?: string;
          created_at?: string;
          created_by?: string | null;
          id?: string;
          name?: string;
          sort_order?: number;
          status?: string;
        };
        Relationships: [];
      };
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
      ad_stats: {
        Row: {
          ad_id: string;
          updated_at: string;
          views: number;
        };
        ComputedFields: never;
        Insert: {
          ad_id: string;
          updated_at?: string;
          views?: number;
        };
        Update: {
          ad_id?: string;
          updated_at?: string;
          views?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'ad_stats_ad_id_fkey';
            columns: ['ad_id'];
            isOneToOne: true;
            referencedRelation: 'ads';
            referencedColumns: ['id'];
          },
        ];
      };
      ad_upload_tickets: {
        Row: {
          bytes: number | null;
          created_at: string;
          looks: number;
          mime: string | null;
          path: string;
          phone: string;
          refused_at: string | null;
          uploaded_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          bytes?: number | null;
          created_at?: string;
          looks?: number;
          mime?: string | null;
          path: string;
          phone: string;
          refused_at?: string | null;
          uploaded_at?: string | null;
        };
        Update: {
          bytes?: number | null;
          created_at?: string;
          looks?: number;
          mime?: string | null;
          path?: string;
          phone?: string;
          refused_at?: string | null;
          uploaded_at?: string | null;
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
          category_id: string | null;
          created_at: string;
          description: string;
          expires_at: string | null;
          governorate: string;
          id: string;
          link: string;
          media_type: string;
          owner_phone: string | null;
          poster_url: string;
          review_note: string;
          sort_order: number;
          status: string;
          title: string;
          url: string;
        };
        ComputedFields: never;
        Insert: {
          category_id?: string | null;
          created_at?: string;
          description?: string;
          expires_at?: string | null;
          governorate?: string;
          id?: string;
          link?: string;
          media_type?: string;
          owner_phone?: string | null;
          poster_url?: string;
          review_note?: string;
          sort_order?: number;
          status?: string;
          title?: string;
          url: string;
        };
        Update: {
          category_id?: string | null;
          created_at?: string;
          description?: string;
          expires_at?: string | null;
          governorate?: string;
          id?: string;
          link?: string;
          media_type?: string;
          owner_phone?: string | null;
          poster_url?: string;
          review_note?: string;
          sort_order?: number;
          status?: string;
          title?: string;
          url?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'ads_category_id_fkey';
            columns: ['category_id'];
            isOneToOne: false;
            referencedRelation: 'ad_categories';
            referencedColumns: ['id'];
          },
        ];
      };
      advertiser_requests: {
        Row: {
          category_id: string | null;
          contact_phone: string;
          created_at: string;
          decided_at: string | null;
          id: string;
          name: string;
          new_category: string;
          phone: string;
          review_note: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          category_id?: string | null;
          contact_phone: string;
          created_at?: string;
          decided_at?: string | null;
          id?: string;
          name: string;
          new_category?: string;
          phone: string;
          review_note?: string;
          status?: string;
        };
        Update: {
          category_id?: string | null;
          contact_phone?: string;
          created_at?: string;
          decided_at?: string | null;
          id?: string;
          name?: string;
          new_category?: string;
          phone?: string;
          review_note?: string;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'advertiser_requests_category_id_fkey';
            columns: ['category_id'];
            isOneToOne: false;
            referencedRelation: 'ad_categories';
            referencedColumns: ['id'];
          },
        ];
      };
      ai_image_tickets: {
        Row: {
          claimed_at: string | null;
          created_at: string;
          done_at: string | null;
          id: string;
          kind: string;
          phone: string;
        };
        ComputedFields: never;
        Insert: {
          claimed_at?: string | null;
          created_at?: string;
          done_at?: string | null;
          id?: string;
          kind: string;
          phone: string;
        };
        Update: {
          claimed_at?: string | null;
          created_at?: string;
          done_at?: string | null;
          id?: string;
          kind?: string;
          phone?: string;
        };
        Relationships: [];
      };
      app_versions: {
        Row: {
          app: string;
          device: string;
          first_at: string;
          last_at: string;
          member_id: string | null;
          platform: string;
          version: string;
        };
        ComputedFields: never;
        Insert: {
          app?: string;
          device: string;
          first_at?: string;
          last_at?: string;
          member_id?: string | null;
          platform?: string;
          version?: string;
        };
        Update: {
          app?: string;
          device?: string;
          first_at?: string;
          last_at?: string;
          member_id?: string | null;
          platform?: string;
          version?: string;
        };
        Relationships: [];
      };
      bad_words: {
        Row: {
          created_at: string;
          norm: string;
          word: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          norm: string;
          word: string;
        };
        Update: {
          created_at?: string;
          norm?: string;
          word?: string;
        };
        Relationships: [];
      };
      birthday_cheers: {
        Row: {
          created_at: string;
          day: string;
          phone: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          day: string;
          phone: string;
        };
        Update: {
          created_at?: string;
          day?: string;
          phone?: string;
        };
        Relationships: [];
      };
      birthday_gifts: {
        Row: {
          awarded: number;
          created_at: string;
          phone: string;
          year: number;
        };
        ComputedFields: never;
        Insert: {
          awarded: number;
          created_at?: string;
          phone: string;
          year: number;
        };
        Update: {
          awarded?: number;
          created_at?: string;
          phone?: string;
          year?: number;
        };
        Relationships: [];
      };
      birthday_wishes: {
        Row: {
          phone: string;
          updated_at: string;
          wish: string;
        };
        ComputedFields: never;
        Insert: {
          phone: string;
          updated_at?: string;
          wish: string;
        };
        Update: {
          phone?: string;
          updated_at?: string;
          wish?: string;
        };
        Relationships: [];
      };
      challenge_awards: {
        Row: {
          awarded: number;
          created_at: string;
          month: string;
          phone: string;
        };
        ComputedFields: never;
        Insert: {
          awarded?: number;
          created_at?: string;
          month: string;
          phone: string;
        };
        Update: {
          awarded?: number;
          created_at?: string;
          month?: string;
          phone?: string;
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
      client_errors: {
        Row: {
          at: string;
          id: number;
          member_id: string | null;
          message: string;
          page: string;
          platform: string;
          stack: string;
          version: string;
        };
        ComputedFields: never;
        Insert: {
          at?: string;
          id?: never;
          member_id?: string | null;
          message?: string;
          page?: string;
          platform?: string;
          stack?: string;
          version?: string;
        };
        Update: {
          at?: string;
          id?: never;
          member_id?: string | null;
          message?: string;
          page?: string;
          platform?: string;
          stack?: string;
          version?: string;
        };
        Relationships: [];
      };
      comment_likes: {
        Row: {
          comment_id: string;
          created_at: string;
          kind: string;
          phone: string;
        };
        ComputedFields: never;
        Insert: {
          comment_id: string;
          created_at?: string;
          kind?: string;
          phone: string;
        };
        Update: {
          comment_id?: string;
          created_at?: string;
          kind?: string;
          phone?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'comment_likes_comment_id_fkey';
            columns: ['comment_id'];
            isOneToOne: false;
            referencedRelation: 'post_comments';
            referencedColumns: ['id'];
          },
        ];
      };
      community_counters: {
        Row: {
          id: number;
          members: number;
          registered: number;
          updated_at: string;
          visits: number;
        };
        ComputedFields: never;
        Insert: {
          id?: number;
          members?: number;
          registered?: number;
          updated_at?: string;
          visits?: number;
        };
        Update: {
          id?: number;
          members?: number;
          registered?: number;
          updated_at?: string;
          visits?: number;
        };
        Relationships: [];
      };
      contact_awards: {
        Row: {
          added: number;
          awarded: number;
          day: string;
          sender_phone: string;
        };
        ComputedFields: never;
        Insert: {
          added?: number;
          awarded?: number;
          day: string;
          sender_phone: string;
        };
        Update: {
          added?: number;
          awarded?: number;
          day?: string;
          sender_phone?: string;
        };
        Relationships: [];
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
      coupon_redemptions: {
        Row: {
          code: string;
          coupon_id: string;
          created_at: string;
          delivered_by: string | null;
          gift: boolean;
          id: string;
          phone: string;
          points: number;
          rated_at: string | null;
          rating: number | null;
          round: number;
          stream_id: string | null;
          used_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          code: string;
          coupon_id: string;
          created_at?: string;
          delivered_by?: string | null;
          gift?: boolean;
          id?: string;
          phone: string;
          points: number;
          rated_at?: string | null;
          rating?: number | null;
          round?: number;
          stream_id?: string | null;
          used_at?: string | null;
        };
        Update: {
          code?: string;
          coupon_id?: string;
          created_at?: string;
          delivered_by?: string | null;
          gift?: boolean;
          id?: string;
          phone?: string;
          points?: number;
          rated_at?: string | null;
          rating?: number | null;
          round?: number;
          stream_id?: string | null;
          used_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'coupon_redemptions_coupon_id_fkey';
            columns: ['coupon_id'];
            isOneToOne: false;
            referencedRelation: 'coupons';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'coupon_redemptions_stream_id_fkey';
            columns: ['stream_id'];
            isOneToOne: false;
            referencedRelation: 'live_streams';
            referencedColumns: ['id'];
          },
        ];
      };
      coupons: {
        Row: {
          ad_id: string | null;
          created_at: string;
          description: string;
          expires_at: string | null;
          governorate: string;
          id: string;
          owner_phone: string | null;
          points_cost: number;
          quantity: number;
          remaining: number;
          review_note: string;
          round: number;
          status: string;
          title: string;
          was_published: boolean;
        };
        ComputedFields: never;
        Insert: {
          ad_id?: string | null;
          created_at?: string;
          description?: string;
          expires_at?: string | null;
          governorate?: string;
          id?: string;
          owner_phone?: string | null;
          points_cost: number;
          quantity: number;
          remaining: number;
          review_note?: string;
          round?: number;
          status?: string;
          title: string;
          was_published?: boolean;
        };
        Update: {
          ad_id?: string | null;
          created_at?: string;
          description?: string;
          expires_at?: string | null;
          governorate?: string;
          id?: string;
          owner_phone?: string | null;
          points_cost?: number;
          quantity?: number;
          remaining?: number;
          review_note?: string;
          round?: number;
          status?: string;
          title?: string;
          was_published?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: 'coupons_ad_id_fkey';
            columns: ['ad_id'];
            isOneToOne: false;
            referencedRelation: 'ads';
            referencedColumns: ['id'];
          },
        ];
      };
      daily_checkins: {
        Row: {
          awarded: number;
          day: string;
          phone: string;
          streak: number;
        };
        ComputedFields: never;
        Insert: {
          awarded?: number;
          day: string;
          phone: string;
          streak: number;
        };
        Update: {
          awarded?: number;
          day?: string;
          phone?: string;
          streak?: number;
        };
        Relationships: [];
      };
      daily_pushes: {
        Row: {
          day: string;
          kind: string;
          phone: string;
        };
        ComputedFields: never;
        Insert: {
          day: string;
          kind: string;
          phone: string;
        };
        Update: {
          day?: string;
          kind?: string;
          phone?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'daily_pushes_phone_fkey';
            columns: ['phone'];
            isOneToOne: false;
            referencedRelation: 'members';
            referencedColumns: ['phone'];
          },
        ];
      };
      daily_question_notices: {
        Row: {
          created_at: string;
          day: string;
          question_id: string | null;
          sent: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          day: string;
          question_id?: string | null;
          sent?: number;
        };
        Update: {
          created_at?: string;
          day?: string;
          question_id?: string | null;
          sent?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'daily_question_notices_question_id_fkey';
            columns: ['question_id'];
            isOneToOne: false;
            referencedRelation: 'daily_questions';
            referencedColumns: ['id'];
          },
        ];
      };
      daily_questions: {
        Row: {
          active: boolean;
          body: string;
          created_at: string;
          id: string;
          show_on: string | null;
          sort: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          active?: boolean;
          body: string;
          created_at?: string;
          id?: string;
          show_on?: string | null;
          sort?: number;
          updated_at?: string;
        };
        Update: {
          active?: boolean;
          body?: string;
          created_at?: string;
          id?: string;
          show_on?: string | null;
          sort?: number;
          updated_at?: string;
        };
        Relationships: [];
      };
      delegates: {
        Row: {
          created_at: string;
          granted_by: string;
          id: string;
          member_phone: string;
          permission: string;
          scope_phone: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          granted_by?: string;
          id?: string;
          member_phone: string;
          permission: string;
          scope_phone?: string | null;
        };
        Update: {
          created_at?: string;
          granted_by?: string;
          id?: string;
          member_phone?: string;
          permission?: string;
          scope_phone?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'delegates_member_phone_fkey';
            columns: ['member_phone'];
            isOneToOne: false;
            referencedRelation: 'members';
            referencedColumns: ['phone'];
          },
          {
            foreignKeyName: 'delegates_scope_phone_fkey';
            columns: ['scope_phone'];
            isOneToOne: false;
            referencedRelation: 'members';
            referencedColumns: ['phone'];
          },
        ];
      };
      device_uses: {
        Row: {
          created_at: string;
          device_id: string;
          kind: string;
          phone: string;
          target: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          device_id: string;
          kind: string;
          phone: string;
          target: string;
        };
        Update: {
          created_at?: string;
          device_id?: string;
          kind?: string;
          phone?: string;
          target?: string;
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
          cash: boolean;
          code_from: number;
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
          _draw_takes: boolean | null;
        };
        ComputedFields: '_draw_route' | '_draw_takes';
        Insert: {
          cash?: boolean;
          code_from?: number;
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
          cash?: boolean;
          code_from?: number;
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
      draw_rule_ok: {
        Row: {
          at: string;
          phone: string;
        };
        ComputedFields: never;
        Insert: {
          at?: string;
          phone: string;
        };
        Update: {
          at?: string;
          phone?: string;
        };
        Relationships: [];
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
      follow_notices: {
        Row: {
          followee: string;
          follower: string;
        };
        ComputedFields: never;
        Insert: {
          followee: string;
          follower: string;
        };
        Update: {
          followee?: string;
          follower?: string;
        };
        Relationships: [];
      };
      follow_stars: {
        Row: {
          followers: number;
          governorate: string;
          month: string;
          phone: string;
        };
        ComputedFields: never;
        Insert: {
          followers: number;
          governorate: string;
          month: string;
          phone: string;
        };
        Update: {
          followers?: number;
          governorate?: string;
          month?: string;
          phone?: string;
        };
        Relationships: [];
      };
      followback_reminders: {
        Row: {
          phone: string;
          sent_at: string;
        };
        ComputedFields: never;
        Insert: {
          phone: string;
          sent_at?: string;
        };
        Update: {
          phone?: string;
          sent_at?: string;
        };
        Relationships: [];
      };
      follows: {
        Row: {
          advertiser_phone: string;
          created_at: string;
          follower_phone: string;
        };
        ComputedFields: never;
        Insert: {
          advertiser_phone: string;
          created_at?: string;
          follower_phone: string;
        };
        Update: {
          advertiser_phone?: string;
          created_at?: string;
          follower_phone?: string;
        };
        Relationships: [];
      };
      guard_log: {
        Row: {
          created_at: string;
          id: number;
          kind: string;
          phone: string | null;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          id?: never;
          kind: string;
          phone?: string | null;
        };
        Update: {
          created_at?: string;
          id?: never;
          kind?: string;
          phone?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'guard_log_phone_fkey';
            columns: ['phone'];
            isOneToOne: false;
            referencedRelation: 'members';
            referencedColumns: ['phone'];
          },
        ];
      };
      hours_kept: {
        Row: {
          day: string;
          day_seconds: number;
          phone: string;
          seconds: number;
          until_day: string;
        };
        ComputedFields: never;
        Insert: {
          day: string;
          day_seconds?: number;
          phone: string;
          seconds: number;
          until_day: string;
        };
        Update: {
          day?: string;
          day_seconds?: number;
          phone?: string;
          seconds?: number;
          until_day?: string;
        };
        Relationships: [];
      };
      hours_rounds: {
        Row: {
          base_day: string | null;
          base_seconds: number;
          met_day: string | null;
          phone: string;
          round: number;
          told_last: boolean;
          told_week: boolean;
          until_day: string | null;
        };
        ComputedFields: never;
        Insert: {
          base_day?: string | null;
          base_seconds?: number;
          met_day?: string | null;
          phone: string;
          round?: number;
          told_last?: boolean;
          told_week?: boolean;
          until_day?: string | null;
        };
        Update: {
          base_day?: string | null;
          base_seconds?: number;
          met_day?: string | null;
          phone?: string;
          round?: number;
          told_last?: boolean;
          told_week?: boolean;
          until_day?: string | null;
        };
        Relationships: [];
      };
      journeys: {
        Row: {
          done: string[];
          finished_at: string | null;
          gift: number;
          phone: string;
          started_on: string;
        };
        ComputedFields: never;
        Insert: {
          done?: string[];
          finished_at?: string | null;
          gift?: number;
          phone: string;
          started_on: string;
        };
        Update: {
          done?: string[];
          finished_at?: string | null;
          gift?: number;
          phone?: string;
          started_on?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'journeys_phone_fkey';
            columns: ['phone'];
            isOneToOne: true;
            referencedRelation: 'members';
            referencedColumns: ['phone'];
          },
        ];
      };
      khawater_awards: {
        Row: {
          awarded: number;
          created_at: string;
          item_id: string;
          kind: string;
          phone: string;
        };
        ComputedFields: never;
        Insert: {
          awarded?: number;
          created_at?: string;
          item_id: string;
          kind: string;
          phone: string;
        };
        Update: {
          awarded?: number;
          created_at?: string;
          item_id?: string;
          kind?: string;
          phone?: string;
        };
        Relationships: [];
      };
      khawater_days: {
        Row: {
          day: string;
          kind: string;
          n: number;
          phone: string;
        };
        ComputedFields: never;
        Insert: {
          day: string;
          kind: string;
          n?: number;
          phone: string;
        };
        Update: {
          day?: string;
          kind?: string;
          n?: number;
          phone?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'khawater_days_phone_fkey';
            columns: ['phone'];
            isOneToOne: false;
            referencedRelation: 'members';
            referencedColumns: ['phone'];
          },
        ];
      };
      live_comments: {
        Row: {
          body: string;
          created_at: string;
          hidden_at: string | null;
          id: number;
          phone: string;
          stream_id: string;
        };
        ComputedFields: never;
        Insert: {
          body: string;
          created_at?: string;
          hidden_at?: string | null;
          id?: never;
          phone: string;
          stream_id: string;
        };
        Update: {
          body?: string;
          created_at?: string;
          hidden_at?: string | null;
          id?: never;
          phone?: string;
          stream_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'live_comments_phone_fkey';
            columns: ['phone'];
            isOneToOne: false;
            referencedRelation: 'members';
            referencedColumns: ['phone'];
          },
          {
            foreignKeyName: 'live_comments_stream_id_fkey';
            columns: ['stream_id'];
            isOneToOne: false;
            referencedRelation: 'live_streams';
            referencedColumns: ['id'];
          },
        ];
      };
      live_draws: {
        Row: {
          round_id: string;
          stream_id: string;
        };
        ComputedFields: never;
        Insert: {
          round_id: string;
          stream_id: string;
        };
        Update: {
          round_id?: string;
          stream_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'live_draws_round_id_fkey';
            columns: ['round_id'];
            isOneToOne: false;
            referencedRelation: 'draw_rounds';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'live_draws_stream_id_fkey';
            columns: ['stream_id'];
            isOneToOne: false;
            referencedRelation: 'live_streams';
            referencedColumns: ['id'];
          },
        ];
      };
      live_plan_reminders: {
        Row: {
          phone: string;
          plan_id: string;
        };
        ComputedFields: never;
        Insert: {
          phone: string;
          plan_id: string;
        };
        Update: {
          phone?: string;
          plan_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'live_plan_reminders_phone_fkey';
            columns: ['phone'];
            isOneToOne: false;
            referencedRelation: 'members';
            referencedColumns: ['phone'];
          },
          {
            foreignKeyName: 'live_plan_reminders_plan_id_fkey';
            columns: ['plan_id'];
            isOneToOne: false;
            referencedRelation: 'live_plans';
            referencedColumns: ['id'];
          },
        ];
      };
      live_plans: {
        Row: {
          closed_at: string | null;
          created_at: string;
          host: string;
          id: string;
          starts_at: string;
          title: string;
          told_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          closed_at?: string | null;
          created_at?: string;
          host: string;
          id?: string;
          starts_at: string;
          title?: string;
          told_at?: string | null;
        };
        Update: {
          closed_at?: string | null;
          created_at?: string;
          host?: string;
          id?: string;
          starts_at?: string;
          title?: string;
          told_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'live_plans_host_fkey';
            columns: ['host'];
            isOneToOne: false;
            referencedRelation: 'members';
            referencedColumns: ['phone'];
          },
        ];
      };
      live_poll_votes: {
        Row: {
          choice: number;
          phone: string;
          poll_id: string;
        };
        ComputedFields: never;
        Insert: {
          choice: number;
          phone: string;
          poll_id: string;
        };
        Update: {
          choice?: number;
          phone?: string;
          poll_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'live_poll_votes_phone_fkey';
            columns: ['phone'];
            isOneToOne: false;
            referencedRelation: 'members';
            referencedColumns: ['phone'];
          },
          {
            foreignKeyName: 'live_poll_votes_poll_id_fkey';
            columns: ['poll_id'];
            isOneToOne: false;
            referencedRelation: 'live_polls';
            referencedColumns: ['id'];
          },
        ];
      };
      live_polls: {
        Row: {
          closed_at: string | null;
          created_at: string;
          id: string;
          options: string[];
          question: string;
          removed_at: string | null;
          stream_id: string;
        };
        ComputedFields: never;
        Insert: {
          closed_at?: string | null;
          created_at?: string;
          id?: string;
          options: string[];
          question: string;
          removed_at?: string | null;
          stream_id: string;
        };
        Update: {
          closed_at?: string | null;
          created_at?: string;
          id?: string;
          options?: string[];
          question?: string;
          removed_at?: string | null;
          stream_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'live_polls_stream_id_fkey';
            columns: ['stream_id'];
            isOneToOne: false;
            referencedRelation: 'live_streams';
            referencedColumns: ['id'];
          },
        ];
      };
      live_reactions: {
        Row: {
          kind: string;
          n: number;
          stream_id: string;
        };
        ComputedFields: never;
        Insert: {
          kind: string;
          n?: number;
          stream_id: string;
        };
        Update: {
          kind?: string;
          n?: number;
          stream_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'live_reactions_stream_id_fkey';
            columns: ['stream_id'];
            isOneToOne: false;
            referencedRelation: 'live_streams';
            referencedColumns: ['id'];
          },
        ];
      };
      live_reports: {
        Row: {
          created_at: string;
          reason: string;
          reporter: string;
          stream_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          reason?: string;
          reporter: string;
          stream_id: string;
        };
        Update: {
          created_at?: string;
          reason?: string;
          reporter?: string;
          stream_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'live_reports_reporter_fkey';
            columns: ['reporter'];
            isOneToOne: false;
            referencedRelation: 'members';
            referencedColumns: ['phone'];
          },
          {
            foreignKeyName: 'live_reports_stream_id_fkey';
            columns: ['stream_id'];
            isOneToOne: false;
            referencedRelation: 'live_streams';
            referencedColumns: ['id'];
          },
        ];
      };
      live_shares: {
        Row: {
          created_at: string;
          phone: string;
          stream_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          phone: string;
          stream_id: string;
        };
        Update: {
          created_at?: string;
          phone?: string;
          stream_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'live_shares_phone_fkey';
            columns: ['phone'];
            isOneToOne: false;
            referencedRelation: 'members';
            referencedColumns: ['phone'];
          },
          {
            foreignKeyName: 'live_shares_stream_id_fkey';
            columns: ['stream_id'];
            isOneToOne: false;
            referencedRelation: 'live_streams';
            referencedColumns: ['id'];
          },
        ];
      };
      live_speakers: {
        Row: {
          phone: string;
          rev: number;
          sfu_session: string;
          status: string;
          stream_id: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          phone: string;
          rev?: number;
          sfu_session?: string;
          status: string;
          stream_id: string;
          updated_at?: string;
        };
        Update: {
          phone?: string;
          rev?: number;
          sfu_session?: string;
          status?: string;
          stream_id?: string;
          updated_at?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'live_speakers_phone_fkey';
            columns: ['phone'];
            isOneToOne: false;
            referencedRelation: 'members';
            referencedColumns: ['phone'];
          },
          {
            foreignKeyName: 'live_speakers_stream_id_fkey';
            columns: ['stream_id'];
            isOneToOne: false;
            referencedRelation: 'live_streams';
            referencedColumns: ['id'];
          },
        ];
      };
      live_streams: {
        Row: {
          again_at: string | null;
          bad_looks: number;
          clips: number;
          coupon_id: string | null;
          coupon_until: string | null;
          created_at: string;
          draw_on: boolean;
          ended_at: string | null;
          ended_by: string | null;
          gifted_at: string | null;
          goal_at: string | null;
          goal_base: number;
          goal_coupon: string | null;
          goal_n: number | null;
          host: string;
          id: string;
          last_seen_at: string;
          mids: NonNullable<Json>;
          note: string;
          peak: number;
          rev: number;
          reward_id: string | null;
          sfu_session: string;
          started_at: string | null;
          status: string;
          title: string;
          told_at: string | null;
          _live_again_from: string | null;
          _live_draw_ready: boolean | null;
          _live_goal_check: {
            again_at: string | null;
            bad_looks: number;
            clips: number;
            coupon_id: string | null;
            coupon_until: string | null;
            created_at: string;
            draw_on: boolean;
            ended_at: string | null;
            ended_by: string | null;
            gifted_at: string | null;
            goal_at: string | null;
            goal_base: number;
            goal_coupon: string | null;
            goal_n: number | null;
            host: string;
            id: string;
            last_seen_at: string;
            mids: NonNullable<Json>;
            note: string;
            peak: number;
            rev: number;
            reward_id: string | null;
            sfu_session: string;
            started_at: string | null;
            status: string;
            title: string;
            told_at: string | null;
          } | null;
          _live_seconds: number | null;
        };
        ComputedFields:
          '_live_again_from' | '_live_draw_ready' | '_live_goal_check' | '_live_seconds';
        Insert: {
          again_at?: string | null;
          bad_looks?: number;
          clips?: number;
          coupon_id?: string | null;
          coupon_until?: string | null;
          created_at?: string;
          draw_on?: boolean;
          ended_at?: string | null;
          ended_by?: string | null;
          gifted_at?: string | null;
          goal_at?: string | null;
          goal_base?: number;
          goal_coupon?: string | null;
          goal_n?: number | null;
          host: string;
          id?: string;
          last_seen_at?: string;
          mids?: NonNullable<Json>;
          note?: string;
          peak?: number;
          rev?: number;
          reward_id?: string | null;
          sfu_session?: string;
          started_at?: string | null;
          status?: string;
          title?: string;
          told_at?: string | null;
        };
        Update: {
          again_at?: string | null;
          bad_looks?: number;
          clips?: number;
          coupon_id?: string | null;
          coupon_until?: string | null;
          created_at?: string;
          draw_on?: boolean;
          ended_at?: string | null;
          ended_by?: string | null;
          gifted_at?: string | null;
          goal_at?: string | null;
          goal_base?: number;
          goal_coupon?: string | null;
          goal_n?: number | null;
          host?: string;
          id?: string;
          last_seen_at?: string;
          mids?: NonNullable<Json>;
          note?: string;
          peak?: number;
          rev?: number;
          reward_id?: string | null;
          sfu_session?: string;
          started_at?: string | null;
          status?: string;
          title?: string;
          told_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'live_streams_coupon_id_fkey';
            columns: ['coupon_id'];
            isOneToOne: false;
            referencedRelation: 'coupons';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'live_streams_goal_coupon_fkey';
            columns: ['goal_coupon'];
            isOneToOne: false;
            referencedRelation: 'coupons';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'live_streams_host_fkey';
            columns: ['host'];
            isOneToOne: false;
            referencedRelation: 'members';
            referencedColumns: ['phone'];
          },
          {
            foreignKeyName: 'live_streams_reward_id_fkey';
            columns: ['reward_id'];
            isOneToOne: false;
            referencedRelation: 'rewards';
            referencedColumns: ['id'];
          },
        ];
      };
      live_tickets: {
        Row: {
          expires_at: string;
          id: string;
          kind: string;
          phone: string | null;
          stream_id: string;
          used_at: string | null;
        };
        ComputedFields: never;
        Insert: {
          expires_at?: string;
          id?: string;
          kind: string;
          phone?: string | null;
          stream_id: string;
          used_at?: string | null;
        };
        Update: {
          expires_at?: string;
          id?: string;
          kind?: string;
          phone?: string | null;
          stream_id?: string;
          used_at?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'live_tickets_phone_fkey';
            columns: ['phone'];
            isOneToOne: false;
            referencedRelation: 'members';
            referencedColumns: ['phone'];
          },
          {
            foreignKeyName: 'live_tickets_stream_id_fkey';
            columns: ['stream_id'];
            isOneToOne: false;
            referencedRelation: 'live_streams';
            referencedColumns: ['id'];
          },
        ];
      };
      live_viewers: {
        Row: {
          joined_at: string;
          kicked: boolean;
          last_at: string;
          phone: string;
          points: number;
          reacted_at: string | null;
          seconds: number;
          stream_id: string;
          tap_steps: number;
          taps: number;
          watch_steps: number;
        };
        ComputedFields: never;
        Insert: {
          joined_at?: string;
          kicked?: boolean;
          last_at?: string;
          phone: string;
          points?: number;
          reacted_at?: string | null;
          seconds?: number;
          stream_id: string;
          tap_steps?: number;
          taps?: number;
          watch_steps?: number;
        };
        Update: {
          joined_at?: string;
          kicked?: boolean;
          last_at?: string;
          phone?: string;
          points?: number;
          reacted_at?: string | null;
          seconds?: number;
          stream_id?: string;
          tap_steps?: number;
          taps?: number;
          watch_steps?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'live_viewers_phone_fkey';
            columns: ['phone'];
            isOneToOne: false;
            referencedRelation: 'members';
            referencedColumns: ['phone'];
          },
          {
            foreignKeyName: 'live_viewers_stream_id_fkey';
            columns: ['stream_id'];
            isOneToOne: false;
            referencedRelation: 'live_streams';
            referencedColumns: ['id'];
          },
        ];
      };
      login_failures: {
        Row: {
          at: string;
          id: number;
          ip_hash: string;
        };
        ComputedFields: never;
        Insert: {
          at?: string;
          id?: never;
          ip_hash: string;
        };
        Update: {
          at?: string;
          id?: never;
          ip_hash?: string;
        };
        Relationships: [];
      };
      media_files: {
        Row: {
          bytes: number;
          path: string;
          scan_id: string;
          uploaded_at: string;
        };
        ComputedFields: never;
        Insert: {
          bytes: number;
          path: string;
          scan_id: string;
          uploaded_at: string;
        };
        Update: {
          bytes?: number;
          path?: string;
          scan_id?: string;
          uploaded_at?: string;
        };
        Relationships: [];
      };
      media_scans: {
        Row: {
          created_at: string;
          finished_at: string | null;
          id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          finished_at?: string | null;
          id?: string;
        };
        Update: {
          created_at?: string;
          finished_at?: string | null;
          id?: string;
        };
        Relationships: [];
      };
      media_sweeps: {
        Row: {
          bytes: number;
          created_at: string;
          files: number;
          id: string;
        };
        ComputedFields: never;
        Insert: {
          bytes?: number;
          created_at?: string;
          files?: number;
          id?: string;
        };
        Update: {
          bytes?: number;
          created_at?: string;
          files?: number;
          id?: string;
        };
        Relationships: [];
      };
      member_blocks: {
        Row: {
          blocked: string;
          blocker: string;
          created_at: string;
        };
        ComputedFields: never;
        Insert: {
          blocked: string;
          blocker: string;
          created_at?: string;
        };
        Update: {
          blocked?: string;
          blocker?: string;
          created_at?: string;
        };
        Relationships: [];
      };
      member_follows: {
        Row: {
          created_at: string;
          followee: string;
          follower: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          followee: string;
          follower: string;
        };
        Update: {
          created_at?: string;
          followee?: string;
          follower?: string;
        };
        Relationships: [];
      };
      member_levels: {
        Row: {
          emoji: string;
          level: number;
          min_followers: number;
          min_hours: number;
          name: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          emoji?: string;
          level: number;
          min_followers?: number;
          min_hours?: number;
          name: string;
          updated_at?: string;
        };
        Update: {
          emoji?: string;
          level?: number;
          min_followers?: number;
          min_hours?: number;
          name?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      member_nets: {
        Row: {
          ip_hash: string;
          last_at: string;
          phone: string;
        };
        ComputedFields: never;
        Insert: {
          ip_hash: string;
          last_at?: string;
          phone: string;
        };
        Update: {
          ip_hash?: string;
          last_at?: string;
          phone?: string;
        };
        Relationships: [];
      };
      member_notification_prefs: {
        Row: {
          muted: string[];
          phone: string;
          quiet_from: number;
          quiet_on: boolean;
          quiet_to: number;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          muted?: string[];
          phone: string;
          quiet_from?: number;
          quiet_on?: boolean;
          quiet_to?: number;
          updated_at?: string;
        };
        Update: {
          muted?: string[];
          phone?: string;
          quiet_from?: number;
          quiet_on?: boolean;
          quiet_to?: number;
          updated_at?: string;
        };
        Relationships: [];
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
          advertiser_category_id: string | null;
          area: string;
          avatar: string;
          avatar_hd: string;
          ban_reason: string;
          banned_until: string | null;
          birth_day: number | null;
          birth_month: number | null;
          birth_year: number | null;
          birthday_set_at: string | null;
          can_advertise: boolean;
          can_create_coupons: boolean;
          can_create_rewards: boolean;
          contact_whatsapp: string;
          created_at: string;
          failed_logins: number;
          governorate: string;
          hide_phone: boolean;
          id: string;
          invited_by: string | null;
          inviter_phone: string | null;
          is_new: boolean;
          links: NonNullable<Json>;
          locked_until: string | null;
          name: string;
          phone: string;
          pin_hash: string | null;
          points: number;
          presence_reminder: boolean;
          registered_at: string | null;
          share_birthday: boolean;
          show_birthday_badge: boolean;
          show_online: boolean;
        };
        ComputedFields: never;
        Insert: {
          advertiser_category_id?: string | null;
          area?: string;
          avatar?: string;
          avatar_hd?: string;
          ban_reason?: string;
          banned_until?: string | null;
          birth_day?: number | null;
          birth_month?: number | null;
          birth_year?: number | null;
          birthday_set_at?: string | null;
          can_advertise?: boolean;
          can_create_coupons?: boolean;
          can_create_rewards?: boolean;
          contact_whatsapp?: string;
          created_at?: string;
          failed_logins?: number;
          governorate?: string;
          hide_phone?: boolean;
          id?: string;
          invited_by?: string | null;
          inviter_phone?: never;
          is_new?: boolean;
          links?: NonNullable<Json>;
          locked_until?: string | null;
          name: string;
          phone: string;
          pin_hash?: string | null;
          points?: number;
          presence_reminder?: boolean;
          registered_at?: string | null;
          share_birthday?: boolean;
          show_birthday_badge?: boolean;
          show_online?: boolean;
        };
        Update: {
          advertiser_category_id?: string | null;
          area?: string;
          avatar?: string;
          avatar_hd?: string;
          ban_reason?: string;
          banned_until?: string | null;
          birth_day?: number | null;
          birth_month?: number | null;
          birth_year?: number | null;
          birthday_set_at?: string | null;
          can_advertise?: boolean;
          can_create_coupons?: boolean;
          can_create_rewards?: boolean;
          contact_whatsapp?: string;
          created_at?: string;
          failed_logins?: number;
          governorate?: string;
          hide_phone?: boolean;
          id?: string;
          invited_by?: string | null;
          inviter_phone?: never;
          is_new?: boolean;
          links?: NonNullable<Json>;
          locked_until?: string | null;
          name?: string;
          phone?: string;
          pin_hash?: string | null;
          points?: number;
          presence_reminder?: boolean;
          registered_at?: string | null;
          share_birthday?: boolean;
          show_birthday_badge?: boolean;
          show_online?: boolean;
        };
        Relationships: [
          {
            foreignKeyName: 'members_advertiser_category_id_fkey';
            columns: ['advertiser_category_id'];
            isOneToOne: false;
            referencedRelation: 'ad_categories';
            referencedColumns: ['id'];
          },
        ];
      };
      monetize_budget_log: {
        Row: {
          at: string;
          budget: number;
          id: number;
        };
        ComputedFields: never;
        Insert: {
          at?: string;
          budget: number;
          id?: number;
        };
        Update: {
          at?: string;
          budget?: number;
          id?: number;
        };
        Relationships: [];
      };
      one_time_notices: {
        Row: {
          created_at: string;
          key: string;
          sent: number;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          key: string;
          sent?: number;
        };
        Update: {
          created_at?: string;
          key?: string;
          sent?: number;
        };
        Relationships: [];
      };
      online_devices: {
        Row: {
          device_id: string;
          seen_at: string;
        };
        ComputedFields: never;
        Insert: {
          device_id: string;
          seen_at?: string;
        };
        Update: {
          device_id?: string;
          seen_at?: string;
        };
        Relationships: [];
      };
      payout_requests: {
        Row: {
          account: string;
          amount: number;
          created_at: string;
          decided_at: string | null;
          full_name: string;
          id: string;
          method: string;
          note: string | null;
          phone: string;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          account: string;
          amount: number;
          created_at?: string;
          decided_at?: string | null;
          full_name: string;
          id?: string;
          method: string;
          note?: string | null;
          phone: string;
          status?: string;
        };
        Update: {
          account?: string;
          amount?: number;
          created_at?: string;
          decided_at?: string | null;
          full_name?: string;
          id?: string;
          method?: string;
          note?: string | null;
          phone?: string;
          status?: string;
        };
        Relationships: [];
      };
      points_ledger: {
        Row: {
          balance: number;
          created_at: string;
          delta: number;
          id: number;
          phone: string;
          reason: string;
        };
        ComputedFields: never;
        Insert: {
          balance: number;
          created_at?: string;
          delta: number;
          id?: number;
          phone: string;
          reason?: string;
        };
        Update: {
          balance?: number;
          created_at?: string;
          delta?: number;
          id?: number;
          phone?: string;
          reason?: string;
        };
        Relationships: [];
      };
      post_comments: {
        Row: {
          author: string;
          body: string;
          created_at: string;
          edited_at: string | null;
          hidden_at: string | null;
          id: string;
          parent_id: string | null;
          post_id: string;
          private_to: string | null;
        };
        ComputedFields: never;
        Insert: {
          author: string;
          body: string;
          created_at?: string;
          edited_at?: string | null;
          hidden_at?: string | null;
          id?: string;
          parent_id?: string | null;
          post_id: string;
          private_to?: string | null;
        };
        Update: {
          author?: string;
          body?: string;
          created_at?: string;
          edited_at?: string | null;
          hidden_at?: string | null;
          id?: string;
          parent_id?: string | null;
          post_id?: string;
          private_to?: string | null;
        };
        Relationships: [
          {
            foreignKeyName: 'post_comments_parent_id_fkey';
            columns: ['parent_id'];
            isOneToOne: false;
            referencedRelation: 'post_comments';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'post_comments_post_id_fkey';
            columns: ['post_id'];
            isOneToOne: false;
            referencedRelation: 'posts';
            referencedColumns: ['id'];
          },
        ];
      };
      post_reactions: {
        Row: {
          created_at: string;
          kind: string;
          phone: string;
          post_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          kind: string;
          phone: string;
          post_id: string;
        };
        Update: {
          created_at?: string;
          kind?: string;
          phone?: string;
          post_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'post_reactions_post_id_fkey';
            columns: ['post_id'];
            isOneToOne: false;
            referencedRelation: 'posts';
            referencedColumns: ['id'];
          },
        ];
      };
      post_reads: {
        Row: {
          created_at: string;
          phone: string;
          post_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          phone: string;
          post_id: string;
        };
        Update: {
          created_at?: string;
          phone?: string;
          post_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'post_reads_post_id_fkey';
            columns: ['post_id'];
            isOneToOne: false;
            referencedRelation: 'posts';
            referencedColumns: ['id'];
          },
        ];
      };
      post_reports: {
        Row: {
          comment_id: string | null;
          created_at: string;
          id: string;
          post_id: string | null;
          reason: string;
          reporter: string;
        };
        ComputedFields: never;
        Insert: {
          comment_id?: string | null;
          created_at?: string;
          id?: string;
          post_id?: string | null;
          reason?: string;
          reporter: string;
        };
        Update: {
          comment_id?: string | null;
          created_at?: string;
          id?: string;
          post_id?: string | null;
          reason?: string;
          reporter?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'post_reports_comment_id_fkey';
            columns: ['comment_id'];
            isOneToOne: false;
            referencedRelation: 'post_comments';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'post_reports_post_id_fkey';
            columns: ['post_id'];
            isOneToOne: false;
            referencedRelation: 'posts';
            referencedColumns: ['id'];
          },
        ];
      };
      post_shares: {
        Row: {
          apps: NonNullable<Json>;
          created_at: string;
          last_at: string;
          phone: string;
          post_id: string;
          times: number;
        };
        ComputedFields: never;
        Insert: {
          apps?: NonNullable<Json>;
          created_at?: string;
          last_at?: string;
          phone: string;
          post_id: string;
          times?: number;
        };
        Update: {
          apps?: NonNullable<Json>;
          created_at?: string;
          last_at?: string;
          phone?: string;
          post_id?: string;
          times?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'post_shares_post_id_fkey';
            columns: ['post_id'];
            isOneToOne: false;
            referencedRelation: 'posts';
            referencedColumns: ['id'];
          },
        ];
      };
      posts: {
        Row: {
          author: string;
          bg: string | null;
          body: string;
          created_at: string;
          edited_at: string | null;
          goes_told_at: string | null;
          hidden_at: string | null;
          id: string;
          image_h: number;
          image_url: string;
          image_w: number;
          kept: boolean;
          link_url: string;
          live_stats: Json | null;
          mood: string | null;
          pinned_at: string | null;
          question_id: string | null;
          reel_poster: string;
          reel_type: string;
          reel_url: string;
          share_image: string;
          views: number;
          visibility: string;
          _post_due_at: string | null;
          _post_goes_at: string | null;
        };
        ComputedFields: '_post_due_at' | '_post_goes_at';
        Insert: {
          author: string;
          bg?: string | null;
          body: string;
          created_at?: string;
          edited_at?: string | null;
          goes_told_at?: string | null;
          hidden_at?: string | null;
          id?: string;
          image_h?: number;
          image_url?: string;
          image_w?: number;
          kept?: boolean;
          link_url?: string;
          live_stats?: Json | null;
          mood?: string | null;
          pinned_at?: string | null;
          question_id?: string | null;
          reel_poster?: string;
          reel_type?: string;
          reel_url?: string;
          share_image?: string;
          views?: number;
          visibility?: string;
        };
        Update: {
          author?: string;
          bg?: string | null;
          body?: string;
          created_at?: string;
          edited_at?: string | null;
          goes_told_at?: string | null;
          hidden_at?: string | null;
          id?: string;
          image_h?: number;
          image_url?: string;
          image_w?: number;
          kept?: boolean;
          link_url?: string;
          live_stats?: Json | null;
          mood?: string | null;
          pinned_at?: string | null;
          question_id?: string | null;
          reel_poster?: string;
          reel_type?: string;
          reel_url?: string;
          share_image?: string;
          views?: number;
          visibility?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'posts_question_id_fkey';
            columns: ['question_id'];
            isOneToOne: false;
            referencedRelation: 'daily_questions';
            referencedColumns: ['id'];
          },
        ];
      };
      presence_days: {
        Row: {
          counted: boolean;
          day: string;
          last_ping_at: string | null;
          phone: string;
          seconds: number;
          streak: number;
        };
        ComputedFields: never;
        Insert: {
          counted?: boolean;
          day: string;
          last_ping_at?: string | null;
          phone: string;
          seconds?: number;
          streak?: number;
        };
        Update: {
          counted?: boolean;
          day?: string;
          last_ping_at?: string | null;
          phone?: string;
          seconds?: number;
          streak?: number;
        };
        Relationships: [];
      };
      prize_claims: {
        Row: {
          account: string;
          account_key: string;
          decided_at: string | null;
          full_name: string;
          method: string;
          name: string;
          phone: string;
          reason: string;
          reminded_at: string | null;
          reviewed_at: string | null;
          round_id: string;
          sent_at: string | null;
          status: string;
        };
        ComputedFields: never;
        Insert: {
          account?: string;
          account_key?: string;
          decided_at?: string | null;
          full_name?: string;
          method?: string;
          name?: string;
          phone: string;
          reason?: string;
          reminded_at?: string | null;
          reviewed_at?: string | null;
          round_id: string;
          sent_at?: string | null;
          status?: string;
        };
        Update: {
          account?: string;
          account_key?: string;
          decided_at?: string | null;
          full_name?: string;
          method?: string;
          name?: string;
          phone?: string;
          reason?: string;
          reminded_at?: string | null;
          reviewed_at?: string | null;
          round_id?: string;
          sent_at?: string | null;
          status?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'prize_claims_round_id_fkey';
            columns: ['round_id'];
            isOneToOne: false;
            referencedRelation: 'draw_rounds';
            referencedColumns: ['id'];
          },
        ];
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
      rate_hits: {
        Row: {
          hits: number;
          ip_hash: string;
          kind: string;
          minute: string;
        };
        ComputedFields: never;
        Insert: {
          hits?: number;
          ip_hash: string;
          kind: string;
          minute: string;
        };
        Update: {
          hits?: number;
          ip_hash?: string;
          kind?: string;
          minute?: string;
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
      reward_requests: {
        Row: {
          ad_id: string | null;
          contact_email: string;
          countdown_minutes: number;
          created_at: string;
          deduct_points: boolean;
          description: string;
          id: string;
          live_only: boolean;
          min_participants: number;
          owner_phone: string;
          points: number;
          prize_codes: string;
          prize_link: string;
          review_note: string;
          reviewed_at: string | null;
          reward_id: string | null;
          sponsor_name: string;
          status: string;
          title: string;
          winners_count: number;
        };
        ComputedFields: never;
        Insert: {
          ad_id?: string | null;
          contact_email?: string;
          countdown_minutes?: number;
          created_at?: string;
          deduct_points?: boolean;
          description?: string;
          id?: string;
          live_only?: boolean;
          min_participants?: number;
          owner_phone: string;
          points: number;
          prize_codes?: string;
          prize_link?: string;
          review_note?: string;
          reviewed_at?: string | null;
          reward_id?: string | null;
          sponsor_name?: string;
          status?: string;
          title: string;
          winners_count?: number;
        };
        Update: {
          ad_id?: string | null;
          contact_email?: string;
          countdown_minutes?: number;
          created_at?: string;
          deduct_points?: boolean;
          description?: string;
          id?: string;
          live_only?: boolean;
          min_participants?: number;
          owner_phone?: string;
          points?: number;
          prize_codes?: string;
          prize_link?: string;
          review_note?: string;
          reviewed_at?: string | null;
          reward_id?: string | null;
          sponsor_name?: string;
          status?: string;
          title?: string;
          winners_count?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'reward_requests_ad_id_fkey';
            columns: ['ad_id'];
            isOneToOne: false;
            referencedRelation: 'ads';
            referencedColumns: ['id'];
          },
          {
            foreignKeyName: 'reward_requests_reward_id_fkey';
            columns: ['reward_id'];
            isOneToOne: false;
            referencedRelation: 'rewards';
            referencedColumns: ['id'];
          },
        ];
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
          ad_id: string | null;
          cash: boolean;
          contact_email: string;
          countdown_minutes: number;
          created_at: string;
          deduct_points: boolean;
          description: string;
          id: string;
          live_only: boolean;
          min_participants: number;
          owner_phone: string | null;
          points: number;
          sort_order: number;
          sponsor_name: string;
          title: string;
          winners_count: number;
        };
        ComputedFields: never;
        Insert: {
          ad_id?: string | null;
          cash?: boolean;
          contact_email?: string;
          countdown_minutes?: number;
          created_at?: string;
          deduct_points?: boolean;
          description?: string;
          id?: string;
          live_only?: boolean;
          min_participants?: number;
          owner_phone?: string | null;
          points: number;
          sort_order?: number;
          sponsor_name?: string;
          title: string;
          winners_count?: number;
        };
        Update: {
          ad_id?: string | null;
          cash?: boolean;
          contact_email?: string;
          countdown_minutes?: number;
          created_at?: string;
          deduct_points?: boolean;
          description?: string;
          id?: string;
          live_only?: boolean;
          min_participants?: number;
          owner_phone?: string | null;
          points?: number;
          sort_order?: number;
          sponsor_name?: string;
          title?: string;
          winners_count?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'rewards_ad_id_fkey';
            columns: ['ad_id'];
            isOneToOne: false;
            referencedRelation: 'ads';
            referencedColumns: ['id'];
          },
        ];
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
      share_awards: {
        Row: {
          awarded: number;
          created_at: string;
          item_id: string;
          kind: string;
          phone: string;
        };
        ComputedFields: never;
        Insert: {
          awarded?: number;
          created_at?: string;
          item_id: string;
          kind: string;
          phone: string;
        };
        Update: {
          awarded?: number;
          created_at?: string;
          item_id?: string;
          kind?: string;
          phone?: string;
        };
        Relationships: [];
      };
      sounds: {
        Row: {
          artist: string;
          builtin: string | null;
          category: string;
          created_at: string;
          credit: string;
          duration_ms: number;
          hidden: boolean;
          id: string;
          title: string;
          url: string;
        };
        ComputedFields: never;
        Insert: {
          artist?: string;
          builtin?: string | null;
          category: string;
          created_at?: string;
          credit?: string;
          duration_ms: number;
          hidden?: boolean;
          id?: string;
          title: string;
          url: string;
        };
        Update: {
          artist?: string;
          builtin?: string | null;
          category?: string;
          created_at?: string;
          credit?: string;
          duration_ms?: number;
          hidden?: boolean;
          id?: string;
          title?: string;
          url?: string;
        };
        Relationships: [];
      };
      stories: {
        Row: {
          author: string;
          caption: string;
          created_at: string;
          expires_at: string;
          height: number;
          hidden_at: string | null;
          id: string;
          media_type: string;
          media_url: string;
          pinned_at: string | null;
          post_id: string | null;
          poster_url: string;
          width: number;
        };
        ComputedFields: never;
        Insert: {
          author: string;
          caption?: string;
          created_at?: string;
          expires_at?: string;
          height?: number;
          hidden_at?: string | null;
          id?: string;
          media_type: string;
          media_url: string;
          pinned_at?: string | null;
          post_id?: string | null;
          poster_url?: string;
          width?: number;
        };
        Update: {
          author?: string;
          caption?: string;
          created_at?: string;
          expires_at?: string;
          height?: number;
          hidden_at?: string | null;
          id?: string;
          media_type?: string;
          media_url?: string;
          pinned_at?: string | null;
          post_id?: string | null;
          poster_url?: string;
          width?: number;
        };
        Relationships: [
          {
            foreignKeyName: 'stories_author_fkey';
            columns: ['author'];
            isOneToOne: false;
            referencedRelation: 'members';
            referencedColumns: ['phone'];
          },
          {
            foreignKeyName: 'stories_post_id_fkey';
            columns: ['post_id'];
            isOneToOne: false;
            referencedRelation: 'posts';
            referencedColumns: ['id'];
          },
        ];
      };
      story_reports: {
        Row: {
          created_at: string;
          reason: string;
          reporter: string;
          story_id: string;
        };
        ComputedFields: never;
        Insert: {
          created_at?: string;
          reason?: string;
          reporter: string;
          story_id: string;
        };
        Update: {
          created_at?: string;
          reason?: string;
          reporter?: string;
          story_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'story_reports_reporter_fkey';
            columns: ['reporter'];
            isOneToOne: false;
            referencedRelation: 'members';
            referencedColumns: ['phone'];
          },
          {
            foreignKeyName: 'story_reports_story_id_fkey';
            columns: ['story_id'];
            isOneToOne: false;
            referencedRelation: 'stories';
            referencedColumns: ['id'];
          },
        ];
      };
      story_views: {
        Row: {
          phone: string;
          seen_at: string;
          story_id: string;
        };
        ComputedFields: never;
        Insert: {
          phone: string;
          seen_at?: string;
          story_id: string;
        };
        Update: {
          phone?: string;
          seen_at?: string;
          story_id?: string;
        };
        Relationships: [
          {
            foreignKeyName: 'story_views_phone_fkey';
            columns: ['phone'];
            isOneToOne: false;
            referencedRelation: 'members';
            referencedColumns: ['phone'];
          },
          {
            foreignKeyName: 'story_views_story_id_fkey';
            columns: ['story_id'];
            isOneToOne: false;
            referencedRelation: 'stories';
            referencedColumns: ['id'];
          },
        ];
      };
      streak_freezes: {
        Row: {
          day: string;
          month: string;
          phone: string;
        };
        ComputedFields: never;
        Insert: {
          day: string;
          month: string;
          phone: string;
        };
        Update: {
          day?: string;
          month?: string;
          phone?: string;
        };
        Relationships: [];
      };
      user_notifications: {
        Row: {
          body: string;
          counted: boolean;
          created_at: string;
          data: NonNullable<Json>;
          id: string;
          kind: string;
          opened_at: string | null;
          phone: string;
          push: boolean;
          push_at: string | null;
          pushed_at: string | null;
          read_at: string | null;
          title: string;
        };
        ComputedFields: never;
        Insert: {
          body?: string;
          counted?: boolean;
          created_at?: string;
          data?: NonNullable<Json>;
          id?: string;
          kind: string;
          opened_at?: string | null;
          phone: string;
          push?: boolean;
          push_at?: string | null;
          pushed_at?: string | null;
          read_at?: string | null;
          title: string;
        };
        Update: {
          body?: string;
          counted?: boolean;
          created_at?: string;
          data?: NonNullable<Json>;
          id?: string;
          kind?: string;
          opened_at?: string | null;
          phone?: string;
          push?: boolean;
          push_at?: string | null;
          pushed_at?: string | null;
          read_at?: string | null;
          title?: string;
        };
        Relationships: [];
      };
      wallet_profiles: {
        Row: {
          account: string;
          confirmed_at: string | null;
          created_at: string;
          full_name: string;
          method: string;
          national_id: string | null;
          phone: string;
          updated_at: string;
        };
        ComputedFields: never;
        Insert: {
          account: string;
          confirmed_at?: string | null;
          created_at?: string;
          full_name: string;
          method: string;
          national_id?: string | null;
          phone: string;
          updated_at?: string;
        };
        Update: {
          account?: string;
          confirmed_at?: string | null;
          created_at?: string;
          full_name?: string;
          method?: string;
          national_id?: string | null;
          phone?: string;
          updated_at?: string;
        };
        Relationships: [];
      };
      wallet_tx: {
        Row: {
          amount: number;
          available_at: string;
          created_at: string;
          id: number;
          kind: string;
          payout_id: string | null;
          phone: string;
          points: number;
        };
        ComputedFields: never;
        Insert: {
          amount: number;
          available_at?: string;
          created_at?: string;
          id?: number;
          kind: string;
          payout_id?: string | null;
          phone: string;
          points?: number;
        };
        Update: {
          amount?: number;
          available_at?: string;
          created_at?: string;
          id?: number;
          kind?: string;
          payout_id?: string | null;
          phone?: string;
          points?: number;
        };
        Relationships: [];
      };
    };
    Views: {
      [_ in never]: never;
    };
    Functions: {
      _account_payload: { Args: { p_phone: string; p_token: string }; Returns: Json };
      _ai_images_today: { Args: { p_phone: string }; Returns: number };
      _approve_reward_request: { Args: { p_id: string }; Returns: string };
      _ar_count: {
        Args: { n: number; p_few: string; p_many: string; p_one: string; p_two: string };
        Returns: string;
      };
      _bad_word: { Args: { p_text: string }; Returns: string };
      _cairo_day_start: { Args: Record<PropertyKey, never>; Returns: string };
      _cairo_month_start: { Args: Record<PropertyKey, never>; Returns: string };
      _cairo_today: { Args: Record<PropertyKey, never>; Returns: string };
      _can_deliver: { Args: { p_owner: string; p_phone: string }; Returns: boolean };
      _category_color: { Args: { p_n: number }; Returns: string };
      _category_for: {
        Args: { p_category_id: string; p_new: string; p_phone: string };
        Returns: string;
      };
      _check_reward_edit: {
        Args: {
          p_description: string;
          p_min: number;
          p_points: number;
          p_reward_id: string;
          p_title: string;
          p_winners: number;
        };
        Returns: undefined;
      };
      _claim_device: {
        Args: { p_device: string; p_kind: string; p_phone: string; p_target: string };
        Returns: undefined;
      };
      _clean_links: { Args: { p_links: Json }; Returns: Json };
      _clean_words: { Args: { p_text: string }; Returns: undefined };
      _comment_seen: {
        Args: {
          c: Omit<
            Database['public']['Tables']['post_comments']['Row'],
            Database['public']['Tables']['post_comments']['ComputedFields']
          >;
          p_me: string;
          p_post_author: string;
        };
        Returns: boolean;
      };
      _convertible_points: { Args: { p_phone: string }; Returns: number };
      _countdown_text: { Args: { p_minutes: number }; Returns: string };
      _counted_today: { Args: { p_phone: string }; Returns: number };
      _coupon_waiting: { Args: { p_id: string }; Returns: boolean };
      _day_tip: { Args: { p_phone: string }; Returns: Json };
      _deliver_redemption: { Args: { p_id: string }; Returns: Json };
      _deliverer_name: { Args: { p_by: string }; Returns: string };
      _device_phones: {
        Args: { p_devices: string[] };
        Returns: {
          device: string;
          phone: string;
        }[];
      };
      _doubled: { Args: { p_base: number; p_cap: number; p_factor: number }; Returns: number };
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
      _draw_takes: {
        Args: {
          p_round: Omit<
            Database['public']['Tables']['draw_rounds']['Row'],
            Database['public']['Tables']['draw_rounds']['ComputedFields']
          >;
        };
        Returns: boolean;
      };
      _ensure_round: {
        Args: { p_reward_id: string };
        Returns: {
          cash: boolean;
          code_from: number;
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
      _erase_member: { Args: { p_phone: string }; Returns: undefined };
      _follow_badge: { Args: { p_phone: string }; Returns: string };
      _hours_round: { Args: { p_phone: string; p_rules: Json }; Returns: Json };
      _ip_hash: { Args: Record<PropertyKey, never>; Returns: string };
      _journey_state: { Args: { p_phone: string }; Returns: Json };
      _journey_steps: {
        Args: { p_phone: string };
        Returns: {
          key: string;
          n: number;
          need: number;
          ord: number;
        }[];
      };
      _khawater_award: {
        Args: { p_kind: string; p_phone: string; p_post: string };
        Returns: number;
      };
      _khawater_count: {
        Args: { p_add: boolean; p_kind: string; p_phone: string };
        Returns: undefined;
      };
      _khawater_max: { Args: { p_kind: string }; Returns: number };
      _last_month_start: { Args: Record<PropertyKey, never>; Returns: string };
      _level_card: { Args: { p_level: number }; Returns: Json };
      _level_for: { Args: { p_followers: number; p_hours: number }; Returns: number };
      _linked_accounts: { Args: { p_phone: string }; Returns: Json };
      _live_again_from: {
        Args: {
          p_s: Omit<
            Database['public']['Tables']['live_streams']['Row'],
            Database['public']['Tables']['live_streams']['ComputedFields']
          >;
        };
        Returns: string;
      };
      _live_can_host: { Args: { p_phone: string }; Returns: boolean };
      _live_count: { Args: { p_stream: string }; Returns: number };
      _live_draw_ready: {
        Args: {
          p_stream: Omit<
            Database['public']['Tables']['live_streams']['Row'],
            Database['public']['Tables']['live_streams']['ComputedFields']
          >;
        };
        Returns: boolean;
      };
      _live_extra: {
        Args: {
          p_me: string;
          p_s: Omit<
            Database['public']['Tables']['live_streams']['Row'],
            Database['public']['Tables']['live_streams']['ComputedFields']
          >;
        };
        Returns: Json;
      };
      _live_goal_check: {
        Args: {
          p_s: Omit<
            Database['public']['Tables']['live_streams']['Row'],
            Database['public']['Tables']['live_streams']['ComputedFields']
          >;
        };
        Returns: {
          again_at: string | null;
          bad_looks: number;
          clips: number;
          coupon_id: string | null;
          coupon_until: string | null;
          created_at: string;
          draw_on: boolean;
          ended_at: string | null;
          ended_by: string | null;
          gifted_at: string | null;
          goal_at: string | null;
          goal_base: number;
          goal_coupon: string | null;
          goal_n: number | null;
          host: string;
          id: string;
          last_seen_at: string;
          mids: NonNullable<Json>;
          note: string;
          peak: number;
          rev: number;
          reward_id: string | null;
          sfu_session: string;
          started_at: string | null;
          status: string;
          title: string;
          told_at: string | null;
        };
        SetofOptions: {
          from: 'live_streams';
          to: 'live_streams';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      _live_here: { Args: { p_phone: string; p_stream: string }; Returns: boolean };
      _live_me: { Args: { p_phone: string }; Returns: undefined };
      _live_mine: {
        Args: { p_phone: string; p_stream: string };
        Returns: {
          again_at: string | null;
          bad_looks: number;
          clips: number;
          coupon_id: string | null;
          coupon_until: string | null;
          created_at: string;
          draw_on: boolean;
          ended_at: string | null;
          ended_by: string | null;
          gifted_at: string | null;
          goal_at: string | null;
          goal_base: number;
          goal_coupon: string | null;
          goal_n: number | null;
          host: string;
          id: string;
          last_seen_at: string;
          mids: NonNullable<Json>;
          note: string;
          peak: number;
          rev: number;
          reward_id: string | null;
          sfu_session: string;
          started_at: string | null;
          status: string;
          title: string;
          told_at: string | null;
        };
        SetofOptions: {
          from: '*';
          to: 'live_streams';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      _live_month_used: { Args: Record<PropertyKey, never>; Returns: number };
      _live_own_coupon: { Args: { p_coupon: string; p_phone: string }; Returns: boolean };
      _live_own_reward: { Args: { p_phone: string; p_reward: string }; Returns: boolean };
      _live_pay: { Args: { p_phone: string; p_stream: string }; Returns: undefined };
      _live_plans: { Args: { p_me: string }; Returns: Json };
      _live_points_today: { Args: { p_phone: string }; Returns: number };
      _live_seconds: {
        Args: {
          p_s: Omit<
            Database['public']['Tables']['live_streams']['Row'],
            Database['public']['Tables']['live_streams']['ComputedFields']
          >;
        };
        Returns: number;
      };
      _live_speak_room: { Args: { p_but: string; p_stream: string }; Returns: undefined };
      _live_stats: { Args: { p_stream: string }; Returns: Json };
      _live_sweep: { Args: Record<PropertyKey, never>; Returns: undefined };
      _live_taps: { Args: { p_stream: string }; Returns: number };
      _live_ticket: { Args: { p_kind: string; p_stream: string }; Returns: string };
      _live_top: { Args: { p_limit: number; p_me: string; p_stream: string }; Returns: Json };
      _live_visible: { Args: { p_host: string; p_me: string }; Returns: boolean };
      _live_voice_ticket: {
        Args: { p_kind: string; p_phone: string; p_stream: string };
        Returns: string;
      };
      _live_winners: { Args: { p_stream: string }; Returns: Json };
      _make_friends: { Args: { p_a: string; p_b: string }; Returns: undefined };
      _media_base: { Args: Record<PropertyKey, never>; Returns: string };
      _media_cleanup_on: { Args: Record<PropertyKey, never>; Returns: boolean };
      _media_left_behind: {
        Args: Record<PropertyKey, never>;
        Returns: {
          bytes: number;
          path: string;
        }[];
      };
      _media_path: { Args: { p_url: string }; Returns: string };
      _media_posts_go: { Args: Record<PropertyKey, never>; Returns: number };
      _media_scan_start: { Args: { p_site?: string }; Returns: string };
      _media_sweep_start: { Args: { p_site?: string }; Returns: string };
      _media_tell: { Args: Record<PropertyKey, never>; Returns: number };
      _media_trial: {
        Args: { p_ahead?: number; p_photo_days?: number; p_video_days?: number };
        Returns: {
          files: number;
          items: number;
          mb: number;
          what: string;
        }[];
      };
      _media_used: {
        Args: Record<PropertyKey, never>;
        Returns: {
          path: string;
        }[];
      };
      _member_card: { Args: { p_me: string; p_phone: string }; Returns: Json };
      _member_devices: { Args: { p_phone: string }; Returns: string[] };
      _member_level: { Args: { p_phone: string }; Returns: Json };
      _member_monetize_rules: { Args: { p_phone: string }; Returns: Json };
      _member_nets_cleanup: { Args: Record<PropertyKey, never>; Returns: undefined };
      _missed: { Args: { p_phone: string; p_since: string }; Returns: string };
      _monetize_room: { Args: { p_phone: string }; Returns: Json };
      _monetize_rules: { Args: Record<PropertyKey, never>; Returns: Json };
      _month_base: { Args: { p_month: string }; Returns: number };
      _month_bounds: {
        Args: { p_month: string };
        Returns: {
          ends: string;
          starts: string;
        }[];
      };
      _month_carried_in: { Args: { p_month: string }; Returns: number };
      _month_converted: { Args: { p_month: string }; Returns: number };
      _needs_approval: { Args: Record<PropertyKey, never>; Returns: boolean };
      _new_session: { Args: { p_phone: string }; Returns: string };
      _next_birthday: { Args: { p_day: number; p_from: string; p_month: number }; Returns: string };
      _note_net: { Args: { p_phone: string }; Returns: undefined };
      _notif_category: { Args: { p_data: Json; p_kind: string }; Returns: string };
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
      _notify_followers: {
        Args: { p_body: string; p_owner: string; p_route: string; p_title: string };
        Returns: undefined;
      };
      _online_member_ids: { Args: { p_viewer: string }; Returns: Json };
      _pay_clean: { Args: { p: string }; Returns: string };
      _pay_key: { Args: { p: string }; Returns: string };
      _plain: { Args: { p_text: string }; Returns: string };
      _platform_kind: { Args: { p_platform: string }; Returns: string };
      _points_on: { Args: { p_key: string }; Returns: boolean };
      _points_reason: { Args: { p_insert: boolean; p_new_member: boolean }; Returns: string };
      _points_sources: { Args: Record<PropertyKey, never>; Returns: Json };
      _points_today: { Args: { p_phone: string }; Returns: number };
      _post_bg: { Args: { p_bg: string; p_body: string }; Returns: string };
      _post_card: {
        Args: {
          p: Omit<
            Database['public']['Tables']['posts']['Row'],
            Database['public']['Tables']['posts']['ComputedFields']
          >;
          p_me: string;
        };
        Returns: Json;
      };
      _post_due_at: {
        Args: {
          p: Omit<
            Database['public']['Tables']['posts']['Row'],
            Database['public']['Tables']['posts']['ComputedFields']
          >;
        };
        Returns: string;
      };
      _post_goes_at: {
        Args: {
          p: Omit<
            Database['public']['Tables']['posts']['Row'],
            Database['public']['Tables']['posts']['ComputedFields']
          >;
        };
        Returns: string;
      };
      _post_image_ok: { Args: { p_phone: string; p_url: string }; Returns: boolean };
      _post_link_ok: { Args: { p_url: string }; Returns: boolean };
      _post_mood: { Args: { p_mood: string }; Returns: string };
      _post_visible: {
        Args: {
          p: Omit<
            Database['public']['Tables']['posts']['Row'],
            Database['public']['Tables']['posts']['ComputedFields']
          >;
          p_me: string;
        };
        Returns: boolean;
      };
      _poster_url_ok: {
        Args: { p_ad_id: string; p_phone: string; p_url: string };
        Returns: boolean;
      };
      _prize_code: { Args: Record<PropertyKey, never>; Returns: string };
      _prune_notifications: { Args: Record<PropertyKey, never>; Returns: undefined };
      _push_class: { Args: { p_data: Json; p_kind: string }; Returns: string };
      _question_for: { Args: { p_day: string }; Returns: string };
      _rate_ok: { Args: { p_cap: number; p_kind: string }; Returns: boolean };
      _reaction_emoji: { Args: { p_kind: string }; Returns: string };
      _refresh_follow_stars: { Args: Record<PropertyKey, never>; Returns: undefined };
      _require_advertiser: { Args: { p_phone: string }; Returns: undefined };
      _require_coupon_maker: { Args: { p_phone: string }; Returns: undefined };
      _require_me: { Args: { p_phone: string }; Returns: undefined };
      _require_own_ad: { Args: { p_ad_id: string; p_phone: string }; Returns: undefined };
      _reward_has_entrants: { Args: { p_reward_id: string }; Returns: boolean };
      _run_draw: { Args: { p_round_id: string }; Returns: undefined };
      _same_account: {
        Args: { p_phone: string };
        Returns: {
          kind: string;
          phone: string;
        }[];
      };
      _seconds_since: {
        Args: { p_from: string; p_less: number; p_phone: string };
        Returns: number;
      };
      _session_phone: { Args: Record<PropertyKey, never>; Returns: string };
      _setting_int: { Args: { p_default: number; p_key: string }; Returns: number };
      _short_name: { Args: { p_phone: string }; Returns: string };
      _stories_cleanup: { Args: Record<PropertyKey, never>; Returns: number };
      _story_author: { Args: { p_phone: string }; Returns: Json };
      _story_hours: { Args: Record<PropertyKey, never>; Returns: number };
      _story_item: {
        Args: {
          p_me: string;
          s: Omit<
            Database['public']['Tables']['stories']['Row'],
            Database['public']['Tables']['stories']['ComputedFields']
          >;
        };
        Returns: Json;
      };
      _story_media_ok: { Args: { p_phone: string; p_url: string }; Returns: boolean };
      _story_visible: {
        Args: {
          p_me: string;
          s: Omit<
            Database['public']['Tables']['stories']['Row'],
            Database['public']['Tables']['stories']['ComputedFields']
          >;
        };
        Returns: boolean;
      };
      _upload_cap: { Args: Record<PropertyKey, never>; Returns: number };
      _upload_ticket_ok: { Args: { p_name: string }; Returns: boolean };
      _visible_post: {
        Args: { p_phone: string; p_post: string };
        Returns: {
          author: string;
          bg: string | null;
          body: string;
          created_at: string;
          edited_at: string | null;
          goes_told_at: string | null;
          hidden_at: string | null;
          id: string;
          image_h: number;
          image_url: string;
          image_w: number;
          kept: boolean;
          link_url: string;
          live_stats: Json | null;
          mood: string | null;
          pinned_at: string | null;
          question_id: string | null;
          reel_poster: string;
          reel_type: string;
          reel_url: string;
          share_image: string;
          views: number;
          visibility: string;
        };
        SetofOptions: {
          from: '*';
          to: 'posts';
          isOneToOne: true;
          isSetofReturn: false;
        };
      };
      _watching_prize: { Args: { p_phone: string; p_reward: string }; Returns: boolean };
      _wave_delay: { Args: { p_n: number; p_total: number }; Returns: string };
      _wave_members: {
        Args: { p_skip_owner: string };
        Returns: {
          n: number;
          phone: string;
          total: number;
        }[];
      };
      account_status: { Args: { p_phone: string }; Returns: Json };
      activity_ping: {
        Args: { p_ad: number; p_app: number; p_device: string; p_phone: string };
        Returns: Json;
      };
      activity_ping_v2: {
        Args: { p_ad: number; p_app: number; p_device: string; p_phone: string };
        Returns: Json;
      };
      add_members: { Args: { p_contacts: Json; p_sender_phone: string }; Returns: Json };
      add_members__impl: { Args: { p_contacts: Json; p_sender_phone: string }; Returns: Json };
      admin_add_sound: {
        Args: {
          p_artist: string;
          p_category: string;
          p_credit?: string;
          p_duration_ms: number;
          p_title: string;
          p_url: string;
        };
        Returns: string;
      };
      admin_adjust_points: {
        Args: { p_delta: number; p_phone: string; p_reason: string };
        Returns: number;
      };
      admin_advertisers: {
        Args: { p_limit?: number; p_offset?: number; p_search?: string };
        Returns: Json;
      };
      admin_app_usage: {
        Args: { p_kind?: string; p_limit?: number; p_offset?: number; p_search?: string };
        Returns: Json;
      };
      admin_bad_word_remove: { Args: { p_word: string }; Returns: undefined };
      admin_bad_word_try: { Args: { p_text: string }; Returns: string };
      admin_bad_words_add: { Args: { p_words: string }; Returns: number };
      admin_birthday_stats: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_broadcast: { Args: { p_body: string; p_title: string }; Returns: number };
      admin_broadcast_v2: {
        Args: { p_advertiser_id?: string; p_body: string; p_title: string };
        Returns: number;
      };
      admin_broadcast_v3: {
        Args: {
          p_advertiser_id?: string;
          p_body: string;
          p_button?: string;
          p_button_label?: string;
          p_button_url?: string;
          p_on_home?: boolean;
          p_title: string;
        };
        Returns: number;
      };
      admin_coupon_new_round: {
        Args: { p_expires_at: string; p_id: string; p_quantity: number };
        Returns: Json;
      };
      admin_coupon_stats: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_daily_questions: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_decide_payout: {
        Args: { p_id: string; p_note: string; p_paid: boolean };
        Returns: Json;
      };
      admin_delete_coupon: { Args: { p_id: string }; Returns: Json };
      admin_delete_coupon_v2: { Args: { p_id: string; p_refund: boolean }; Returns: Json };
      admin_delete_level: { Args: { p_level: number }; Returns: undefined };
      admin_delete_post: { Args: { p_post: string }; Returns: undefined };
      admin_delete_question: { Args: { p_id: string }; Returns: Json };
      admin_delete_sound: { Args: { p_sound: string }; Returns: undefined };
      admin_deliver_coupon: { Args: { p_redemption_id: string }; Returns: Json };
      admin_deliver_coupons: { Args: { p_redemption_ids: string[] }; Returns: Json };
      admin_draw_action: { Args: { p_action: string; p_reward_id: string }; Returns: Json };
      admin_draws: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_fraud_signals: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_grant_permission: {
        Args: { p_permission: string; p_phone: string };
        Returns: undefined;
      };
      admin_guard: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_hide_comment: { Args: { p_comment: string; p_hide: boolean }; Returns: Json };
      admin_hide_post: { Args: { p_hide: boolean; p_post: string }; Returns: Json };
      admin_hide_sound: { Args: { p_hide: boolean; p_sound: string }; Returns: undefined };
      admin_hide_story: { Args: { p_hide: boolean; p_story: string }; Returns: Json };
      admin_keep_post: { Args: { p_keep: boolean; p_post: string }; Returns: undefined };
      admin_level_settings: {
        Args: { p_ad_cap_minutes: number; p_app_cap_minutes: number; p_enabled: boolean };
        Returns: undefined;
      };
      admin_levels: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_list_delegates: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_live: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_live_set: {
        Args: { p_minutes: number; p_on: boolean; p_viewers: number };
        Returns: undefined;
      };
      admin_live_stop: { Args: { p_stream: string }; Returns: string };
      admin_member_action: {
        Args: { p_action: string; p_days?: number; p_phone: string; p_reason?: string };
        Returns: Json;
      };
      admin_member_avatars: { Args: { p_ids: string[] }; Returns: Json };
      admin_monetize: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_monetize_fair_settings: {
        Args: {
          p_cooldown_days: number;
          p_max_followers: number;
          p_max_hours: number;
          p_max_points: number;
          p_person_month_cap: number;
        };
        Returns: Json;
      };
      admin_monetize_settings: {
        Args: {
          p_block_piasters: number;
          p_block_points: number;
          p_enabled: boolean;
          p_min_followers: number;
          p_min_hours: number;
          p_min_points: number;
          p_month_budget: number;
          p_wait_days: number;
        };
        Returns: Json;
      };
      admin_notify_member: {
        Args: { p_body: string; p_phone: string; p_title: string };
        Returns: boolean;
      };
      admin_online_members: { Args: { p_minutes?: number }; Returns: Json };
      admin_pin_post: { Args: { p_pin: boolean; p_post: string }; Returns: Json };
      admin_pin_story: { Args: { p_pin: boolean; p_story: string }; Returns: Json };
      admin_post_info: { Args: { p_post: string }; Returns: Json };
      admin_posts: { Args: { p_filter?: string }; Returns: Json };
      admin_prize_action: {
        Args: { p_action: string; p_phone: string; p_reason?: string; p_round_id: string };
        Returns: Json;
      };
      admin_prizes: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_push_stats: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_registered: {
        Args: { p_gov?: string; p_limit?: number; p_offset?: number; p_search?: string };
        Returns: Json;
      };
      admin_request_sound: { Args: { p_ext: string }; Returns: string };
      admin_request_upload: { Args: { p_ext: string }; Returns: string };
      admin_reset_birthday: { Args: { p_phone: string }; Returns: Json };
      admin_reset_level_device: { Args: { p_phone: string }; Returns: undefined };
      admin_reset_pin: { Args: { p_phone: string }; Returns: undefined };
      admin_return_stats: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_review_advertiser_request: {
        Args: { p_approve: boolean; p_id: string; p_note?: string };
        Returns: undefined;
      };
      admin_review_reward_request: {
        Args: { p_approve: boolean; p_id: string; p_note?: string };
        Returns: Json;
      };
      admin_revoke_permission: {
        Args: { p_permission: string; p_phone: string };
        Returns: undefined;
      };
      admin_save_level: {
        Args: {
          p_emoji: string;
          p_level: number;
          p_min_followers: number;
          p_min_hours: number;
          p_name: string;
        };
        Returns: undefined;
      };
      admin_save_question: {
        Args: { p_active?: boolean; p_body: string; p_id: string; p_show_on?: string };
        Returns: Json;
      };
      admin_set_member_roles: {
        Args: { p_advertise: boolean; p_phone: string; p_rewards: boolean };
        Returns: Json;
      };
      admin_set_member_roles_v2: {
        Args: { p_advertise: boolean; p_coupons: boolean; p_phone: string; p_rewards: boolean };
        Returns: Json;
      };
      admin_set_story_hours: { Args: { p_hours: number }; Returns: Json };
      admin_share_stats: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_skip_question: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_sounds: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_stories: { Args: { p_filter?: string }; Returns: Json };
      admin_story_settings: { Args: Record<PropertyKey, never>; Returns: Json };
      admin_two_devices: { Args: Record<PropertyKey, never>; Returns: Json };
      ads_feed: { Args: Record<PropertyKey, never>; Returns: Json };
      ads_feed_v2: { Args: Record<PropertyKey, never>; Returns: Json };
      ads_feed_v3: { Args: Record<PropertyKey, never>; Returns: Json };
      ads_feed_v4: { Args: Record<PropertyKey, never>; Returns: Json };
      advertiser_avatars: { Args: { p_ids: string[] }; Returns: Json };
      advertiser_delete_ad: { Args: { p_id: string; p_phone: string }; Returns: undefined };
      advertiser_edit_coupon: {
        Args: {
          p_ad_id: string;
          p_description: string;
          p_expires_at: string;
          p_governorate: string;
          p_id: string;
          p_phone: string;
          p_points: number;
          p_quantity: number;
          p_title: string;
        };
        Returns: Json;
      };
      advertiser_grant_delegate: {
        Args: { p_permission: string; p_phone: string; p_target: string };
        Returns: undefined;
      };
      advertiser_list_delegates: { Args: { p_phone: string }; Returns: Json };
      advertiser_profile: { Args: { p_id: string }; Returns: Json };
      advertiser_profile_v2: { Args: { p_id: string }; Returns: Json };
      advertiser_profile_v3: { Args: { p_id: string }; Returns: Json };
      advertiser_revoke_delegate: {
        Args: { p_permission: string; p_phone: string; p_target: string };
        Returns: undefined;
      };
      advertiser_save_ad: {
        Args: {
          p_description: string;
          p_expires_at: string;
          p_id: string;
          p_link: string;
          p_media_type: string;
          p_phone: string;
          p_title: string;
          p_url: string;
        };
        Returns: Json;
      };
      advertiser_save_ad_v2: {
        Args: {
          p_category_id: string;
          p_description: string;
          p_expires_at: string;
          p_governorate: string;
          p_id: string;
          p_link: string;
          p_media_type: string;
          p_new_category: string;
          p_phone: string;
          p_title: string;
          p_url: string;
        };
        Returns: Json;
      };
      advertiser_save_ad_v3: {
        Args: {
          p_category_id: string;
          p_description: string;
          p_expires_at: string;
          p_governorate: string;
          p_id: string;
          p_link: string;
          p_media_type: string;
          p_new_category: string;
          p_phone: string;
          p_poster_url: string;
          p_title: string;
          p_url: string;
        };
        Returns: Json;
      };
      advertiser_submit_coupon: {
        Args: {
          p_description: string;
          p_expires_at: string;
          p_phone: string;
          p_points: number;
          p_quantity: number;
          p_title: string;
        };
        Returns: Json;
      };
      advertiser_submit_coupon_v2: {
        Args: {
          p_ad_id: string;
          p_description: string;
          p_expires_at: string;
          p_phone: string;
          p_points: number;
          p_quantity: number;
          p_title: string;
        };
        Returns: Json;
      };
      advertiser_submit_coupon_v3: {
        Args: {
          p_ad_id: string;
          p_description: string;
          p_expires_at: string;
          p_governorate: string;
          p_phone: string;
          p_points: number;
          p_quantity: number;
          p_title: string;
        };
        Returns: Json;
      };
      ai_image_done: { Args: { p_ticket: string }; Returns: boolean };
      ai_image_quota: { Args: { p_phone: string }; Returns: Json };
      ai_image_ticket: { Args: { p_kind?: string; p_phone: string }; Returns: Json };
      birthday_stats: { Args: { p_phone: string }; Returns: Json };
      block_member: { Args: { p_on?: boolean; p_phone: string; p_target: string }; Returns: Json };
      budget_board: { Args: { p_phone: string }; Returns: Json };
      change_pin: { Args: { p_new: string; p_old: string; p_phone: string }; Returns: undefined };
      check_phones: { Args: { p_phones: string[] }; Returns: string[] };
      cheer_birthdays: { Args: { p_phone: string }; Returns: Json };
      claim_ai_image: { Args: { p_ticket: string }; Returns: string };
      claim_birthday_gift: { Args: { p_phone: string }; Returns: Json };
      claim_live_ticket: { Args: { p_ticket: string }; Returns: Json };
      claim_media_upload: {
        Args: { p_bytes: number; p_mime: string; p_path: string };
        Returns: boolean;
      };
      claim_pin: { Args: { p_phone: string; p_pin: string }; Returns: Json };
      claim_reward: { Args: { p_phone: string; p_reward_id: string }; Returns: Json };
      claim_reward__impl: { Args: { p_phone: string; p_reward_id: string }; Returns: Json };
      comment_delete: { Args: { p_comment: string; p_phone: string }; Returns: Json };
      comment_like: { Args: { p_comment: string; p_on?: boolean; p_phone: string }; Returns: Json };
      comment_react: {
        Args: { p_comment: string; p_kind: string; p_on?: boolean; p_phone: string };
        Returns: Json;
      };
      comment_update: {
        Args: { p_body: string; p_comment: string; p_phone: string };
        Returns: Json;
      };
      community_stats: { Args: Record<PropertyKey, never>; Returns: Json };
      confirm_coupon_code: { Args: { p_code: string; p_phone: string }; Returns: Json };
      coupons_feed: { Args: Record<PropertyKey, never>; Returns: Json };
      daily_checkin: { Args: { p_phone: string }; Returns: Json };
      daily_question: { Args: { p_phone: string }; Returns: Json };
      delegate_coupons: { Args: { p_phone: string }; Returns: Json };
      delete_my_account: { Args: { p_phone: string; p_pin: string }; Returns: Json };
      deliver_coupon: { Args: { p_phone: string; p_redemption_id: string }; Returns: Json };
      dispatch_push: { Args: Record<PropertyKey, never>; Returns: boolean };
      draw_join: { Args: { p_phone: string; p_reward_id: string }; Returns: Json };
      draw_join_v2: {
        Args: { p_device: string; p_phone: string; p_reward_id: string };
        Returns: Json;
      };
      draw_participants: {
        Args: { p_limit?: number; p_offset?: number; p_phone: string; p_round_id: string };
        Returns: Json;
      };
      draw_rule: { Args: { p_agree?: boolean; p_phone: string }; Returns: boolean };
      draws_overview: { Args: Record<PropertyKey, never>; Returns: Json };
      follow_advertiser: {
        Args: { p_follow: boolean; p_id: string; p_phone: string };
        Returns: Json;
      };
      follow_leaderboard: { Args: { p_phone: string; p_scope?: string }; Returns: Json };
      follow_many: { Args: { p_phone: string; p_targets: string[] }; Returns: Json };
      follow_member: { Args: { p_on?: boolean; p_phone: string; p_target: string }; Returns: Json };
      follow_suggestions: { Args: { p_phone: string }; Returns: Json };
      friends_birthdays: { Args: { p_phone: string }; Returns: Json };
      get_my_points: { Args: { p_phone: string }; Returns: number };
      get_my_points__impl: { Args: { p_phone: string }; Returns: number };
      home_faces: { Args: { p_phone: string }; Returns: Json };
      is_admin: { Args: Record<PropertyKey, never>; Returns: boolean };
      journey_gift: { Args: { p_phone: string }; Returns: Json };
      khawater_can: { Args: { p_kind: string; p_phone: string }; Returns: undefined };
      leaderboard: { Args: { p_governorate?: string }; Returns: Json };
      live_again: { Args: { p_phone: string; p_stream: string }; Returns: undefined };
      live_clip: {
        Args: {
          p_h: number;
          p_phone: string;
          p_poster?: string;
          p_stream: string;
          p_url: string;
          p_w: number;
        };
        Returns: string;
      };
      live_clip_comments: { Args: { p_phone: string; p_post: string }; Returns: Json };
      live_comment: {
        Args: { p_body: string; p_phone: string; p_stream: string };
        Returns: undefined;
      };
      live_coupon_timer: {
        Args: { p_minutes: number; p_phone: string; p_stream: string };
        Returns: undefined;
      };
      live_draw: { Args: { p_phone: string; p_stream: string }; Returns: Json };
      live_draw_now: { Args: { p_phone: string; p_stream: string }; Returns: undefined };
      live_end: { Args: { p_phone: string; p_stream: string }; Returns: undefined };
      live_fans: { Args: { p_phone: string; p_stream: string }; Returns: Json };
      live_gift: {
        Args: { p_coupon: string; p_n: number; p_phone: string; p_stream: string };
        Returns: number;
      };
      live_goal: {
        Args: { p_coupon: string; p_n: number; p_phone: string; p_stream: string };
        Returns: undefined;
      };
      live_hear_ticket: {
        Args: { p_member: string; p_phone: string; p_stream: string };
        Returns: string;
      };
      live_hide_comment: { Args: { p_comment: number; p_phone: string }; Returns: undefined };
      live_history: { Args: { p_phone: string }; Returns: Json };
      live_host_ticket: { Args: { p_phone: string; p_stream: string }; Returns: string };
      live_join: { Args: { p_phone: string; p_stream: string }; Returns: Json };
      live_kick: {
        Args: { p_member: string; p_phone: string; p_stream: string };
        Returns: undefined;
      };
      live_look_ticket: { Args: { p_phone: string; p_stream: string }; Returns: string };
      live_looked: { Args: { p_bad: boolean; p_ticket: string }; Returns: string };
      live_my_rewards: { Args: { p_phone: string }; Returns: Json };
      live_now: { Args: { p_phone: string }; Returns: Json };
      live_pin_coupon: {
        Args: { p_coupon: string; p_phone: string; p_stream: string };
        Returns: undefined;
      };
      live_pin_note: {
        Args: { p_phone: string; p_stream: string; p_text: string };
        Returns: undefined;
      };
      live_pin_reward: {
        Args: { p_phone: string; p_reward: string; p_stream: string };
        Returns: undefined;
      };
      live_plan_cancel: { Args: { p_phone: string; p_plan: string }; Returns: undefined };
      live_plan_create: {
        Args: { p_at: string; p_phone: string; p_title: string };
        Returns: string;
      };
      live_poll: {
        Args: { p_options: string[]; p_phone: string; p_question: string; p_stream: string };
        Returns: string;
      };
      live_poll_close: { Args: { p_phone: string; p_stream: string }; Returns: undefined };
      live_poll_remove: { Args: { p_phone: string; p_stream: string }; Returns: undefined };
      live_poll_vote: {
        Args: { p_choice: number; p_phone: string; p_poll: string };
        Returns: undefined;
      };
      live_published: {
        Args: { p_mids: Json; p_session: string; p_ticket: string };
        Returns: undefined;
      };
      live_react: {
        Args: { p_kind: string; p_n: number; p_phone: string; p_stream: string };
        Returns: undefined;
      };
      live_remind: { Args: { p_on: boolean; p_phone: string; p_plan: string }; Returns: undefined };
      live_report: {
        Args: { p_phone: string; p_reason: string; p_stream: string };
        Returns: undefined;
      };
      live_share_card: { Args: { p_stream: string }; Returns: Json };
      live_shared: { Args: { p_phone: string; p_stream: string }; Returns: undefined };
      live_show_draw: {
        Args: { p_on: boolean; p_phone: string; p_stream: string };
        Returns: undefined;
      };
      live_speak_ask: {
        Args: { p_on: boolean; p_phone: string; p_stream: string };
        Returns: undefined;
      };
      live_speak_host: {
        Args: { p_member: string; p_phone: string; p_stream: string; p_yes: boolean };
        Returns: undefined;
      };
      live_speak_list: { Args: { p_phone: string; p_stream: string }; Returns: Json };
      live_speak_ticket: { Args: { p_phone: string; p_stream: string }; Returns: string };
      live_spoke: { Args: { p_session: string; p_ticket: string }; Returns: undefined };
      live_start: { Args: { p_phone: string; p_title: string }; Returns: Json };
      live_state: { Args: { p_after?: number; p_phone: string; p_stream: string }; Returns: Json };
      live_summary: { Args: { p_phone: string; p_stream: string }; Returns: Json };
      log_app_open: {
        Args: { p_app: string; p_device: string; p_platform: string; p_version: string };
        Returns: undefined;
      };
      log_client_error: {
        Args: {
          p_message: string;
          p_page: string;
          p_platform: string;
          p_stack: string;
          p_version: string;
        };
        Returns: undefined;
      };
      login_account: { Args: { p_phone: string; p_pin: string }; Returns: Json };
      logout_session: { Args: Record<PropertyKey, never>; Returns: undefined };
      mark_hours_rounds: { Args: Record<PropertyKey, never>; Returns: number };
      mark_notifications_read: { Args: { p_ids?: string[]; p_phone: string }; Returns: number };
      media_look: { Args: { p_path: string }; Returns: string };
      media_refused: { Args: { p_path: string }; Returns: undefined };
      media_scan_page: {
        Args: { p_done: boolean; p_files: Json; p_ticket: string };
        Returns: undefined;
      };
      media_sweep_step: { Args: { p_done?: string[]; p_ticket: string }; Returns: string[] };
      member_edit_reward: {
        Args: {
          p_ad_id: string;
          p_codes: string;
          p_countdown: number;
          p_description: string;
          p_email: string;
          p_id: string;
          p_link: string;
          p_min: number;
          p_phone: string;
          p_points: number;
          p_title: string;
          p_winners: number;
        };
        Returns: Json;
      };
      member_edit_reward_v2: {
        Args: {
          p_ad_id: string;
          p_codes: string;
          p_countdown: number;
          p_description: string;
          p_email: string;
          p_id: string;
          p_link: string;
          p_live_only: boolean;
          p_min: number;
          p_phone: string;
          p_points: number;
          p_title: string;
          p_winners: number;
        };
        Returns: Json;
      };
      member_follow_list: {
        Args: { p_kind: string; p_offset?: number; p_phone: string; p_target: string };
        Returns: Json;
      };
      member_photo: { Args: { p_id: string }; Returns: string };
      member_profile: { Args: { p_phone: string; p_target: string }; Returns: Json };
      member_submit_reward: {
        Args: {
          p_codes: string;
          p_countdown: number;
          p_deduct: boolean;
          p_description: string;
          p_email?: string;
          p_link: string;
          p_min: number;
          p_phone: string;
          p_points: number;
          p_title: string;
          p_winners: number;
        };
        Returns: Json;
      };
      member_submit_reward_v2: {
        Args: {
          p_ad_id: string;
          p_codes: string;
          p_countdown: number;
          p_deduct: boolean;
          p_description: string;
          p_email: string;
          p_link: string;
          p_min: number;
          p_phone: string;
          p_points: number;
          p_title: string;
          p_winners: number;
        };
        Returns: Json;
      };
      member_submit_reward_v3: {
        Args: {
          p_ad_id: string;
          p_codes: string;
          p_countdown: number;
          p_deduct: boolean;
          p_description: string;
          p_email: string;
          p_link: string;
          p_live_only: boolean;
          p_min: number;
          p_phone: string;
          p_points: number;
          p_title: string;
          p_winners: number;
        };
        Returns: Json;
      };
      my_ad_followers: { Args: { p_phone: string }; Returns: Json };
      my_ads: { Args: { p_phone: string }; Returns: Json };
      my_ads_v2: { Args: { p_phone: string }; Returns: Json };
      my_ads_v3: { Args: { p_phone: string }; Returns: Json };
      my_advertiser_request: { Args: { p_phone: string }; Returns: Json };
      my_birthday: { Args: { p_phone: string }; Returns: Json };
      my_cash_prizes: { Args: { p_phone: string }; Returns: Json };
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
      my_coupon_buyers: { Args: { p_coupon_id: string; p_phone: string }; Returns: Json };
      my_coupon_offers: { Args: { p_phone: string }; Returns: Json };
      my_coupon_offers_v2: { Args: { p_phone: string }; Returns: Json };
      my_coupon_report: { Args: { p_phone: string }; Returns: Json };
      my_coupons: { Args: { p_phone: string }; Returns: Json };
      my_coupons_v2: { Args: { p_phone: string }; Returns: Json };
      my_day: { Args: { p_phone: string }; Returns: Json };
      my_draws: { Args: { p_phone: string }; Returns: Json };
      my_followback: { Args: { p_phone: string }; Returns: Json };
      my_follower_count: { Args: { p_phone: string }; Returns: number };
      my_follows: { Args: { p_phone: string }; Returns: Json };
      my_khawater_award: {
        Args: { p_kind: string; p_phone: string; p_post: string };
        Returns: Json;
      };
      my_level: { Args: { p_phone: string }; Returns: Json };
      my_live_activity: { Args: { p_phone: string }; Returns: Json };
      my_notification_prefs: { Args: { p_phone: string }; Returns: Json };
      my_notifications: { Args: { p_limit?: number; p_phone: string }; Returns: Json };
      my_photo_data: { Args: { p_phone: string }; Returns: Json };
      my_photo_is_old: { Args: { p_phone: string }; Returns: boolean };
      my_points_ledger: {
        Args: { p_before?: number; p_limit?: number; p_phone: string };
        Returns: Json;
      };
      my_prize: { Args: { p_round_id: string }; Returns: Json };
      my_profile: { Args: { p_phone: string }; Returns: Json };
      my_reward_requests: { Args: { p_phone: string }; Returns: Json };
      my_reward_requests_v2: { Args: { p_phone: string }; Returns: Json };
      my_reward_results: { Args: { p_phone: string }; Returns: Json };
      my_roles: { Args: { p_phone: string }; Returns: Json };
      my_share_card: { Args: { p_phone: string }; Returns: Json };
      my_share_stats: { Args: { p_phone: string }; Returns: Json };
      my_tree: { Args: { p_phone: string }; Returns: Json };
      my_wallet: { Args: { p_phone: string }; Returns: Json };
      peek_coupon_code: { Args: { p_code: string; p_phone: string }; Returns: Json };
      ping_online: { Args: { p_device: string }; Returns: undefined };
      points_sources: { Args: Record<PropertyKey, never>; Returns: Json };
      post_comment: {
        Args: { p_body: string; p_parent?: string; p_phone: string; p_post: string };
        Returns: Json;
      };
      post_comment_v2: {
        Args: {
          p_body: string;
          p_parent?: string;
          p_phone: string;
          p_post: string;
          p_private?: boolean;
        };
        Returns: Json;
      };
      post_create: {
        Args: {
          p_bg?: string;
          p_body: string;
          p_mood?: string;
          p_phone: string;
          p_question?: string;
          p_visibility?: string;
        };
        Returns: Json;
      };
      post_create_link: {
        Args: {
          p_body?: string;
          p_link: string;
          p_mood?: string;
          p_phone: string;
          p_question?: string;
          p_visibility?: string;
        };
        Returns: Json;
      };
      post_create_v2: {
        Args: {
          p_bg?: string;
          p_body: string;
          p_image?: string;
          p_image_h?: number;
          p_image_w?: number;
          p_mood?: string;
          p_phone: string;
          p_question?: string;
          p_visibility?: string;
        };
        Returns: Json;
      };
      post_delete: { Args: { p_phone: string; p_post: string }; Returns: Json };
      post_detail: { Args: { p_phone: string; p_post: string }; Returns: Json };
      post_mark_read: { Args: { p_phone: string; p_post: string }; Returns: Json };
      post_people: { Args: { p_kind?: string; p_phone: string; p_post: string }; Returns: Json };
      post_react: {
        Args: { p_kind: string; p_on?: boolean; p_phone: string; p_post: string };
        Returns: Json;
      };
      post_report: {
        Args: { p_comment?: string; p_phone: string; p_post?: string; p_reason?: string };
        Returns: Json;
      };
      post_set_share_image: {
        Args: { p_phone: string; p_post: string; p_url: string };
        Returns: undefined;
      };
      post_share_award: { Args: { p_phone: string; p_post: string }; Returns: Json };
      post_share_award_v2: {
        Args: { p_app: string; p_phone: string; p_post: string };
        Returns: Json;
      };
      post_share_card: { Args: { p_post: string }; Returns: Json };
      post_update: {
        Args: {
          p_bg?: string;
          p_body: string;
          p_mood?: string;
          p_phone: string;
          p_post: string;
          p_visibility: string;
        };
        Returns: Json;
      };
      post_views_add: { Args: { p_phone: string; p_views: Json }; Returns: Json };
      posts_feed: {
        Args: {
          p_author?: string;
          p_before?: string;
          p_limit?: number;
          p_phone: string;
          p_scope?: string;
        };
        Returns: Json;
      };
      posts_pinned: { Args: { p_phone: string }; Returns: Json };
      presence_leaderboard: { Args: { p_phone: string }; Returns: Json };
      presence_leaderboard_v2: { Args: { p_phone: string; p_scope?: string }; Returns: Json };
      presence_ping: {
        Args: { p_device: string; p_phone: string; p_seconds: number };
        Returns: Json;
      };
      prize_contact: { Args: { p_round_id: string }; Returns: Json };
      prize_send: {
        Args: {
          p_account: string;
          p_confirm: boolean;
          p_full_name: string;
          p_method: string;
          p_phone: string;
          p_round_id: string;
        };
        Returns: Json;
      };
      public_member_card: { Args: { p_id: string }; Returns: Json };
      push_opened: { Args: { p_id: string; p_phone: string }; Returns: undefined };
      push_unread_counts: {
        Args: { p_phones: string[] };
        Returns: {
          phone: string;
          unread: number;
        }[];
      };
      rate_coupon: {
        Args: { p_good: boolean; p_phone: string; p_redemption_id: string };
        Returns: Json;
      };
      record_ad_view: { Args: { p_ad_id: string }; Returns: undefined };
      record_visit: { Args: Record<PropertyKey, never>; Returns: undefined };
      redeem_coupon: { Args: { p_coupon_id: string; p_phone: string }; Returns: Json };
      redeem_coupon_v2: {
        Args: { p_coupon_id: string; p_device: string; p_phone: string };
        Returns: Json;
      };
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
      remove_follower: { Args: { p_phone: string; p_target: string }; Returns: Json };
      request_ad_upload: { Args: { p_ext: string; p_phone: string }; Returns: string };
      request_advertiser: {
        Args: {
          p_category_id: string;
          p_contact_phone: string;
          p_name: string;
          p_new_category: string;
          p_phone: string;
        };
        Returns: Json;
      };
      request_avatar_upload: { Args: { p_ext: string; p_phone: string }; Returns: string };
      request_post_photo: { Args: { p_phone: string }; Returns: string };
      request_story_media: { Args: { p_ext: string; p_phone: string }; Returns: string };
      run_due_draws: { Args: Record<PropertyKey, never>; Returns: number };
      send_birthday_greetings: { Args: Record<PropertyKey, never>; Returns: number };
      send_convert_reminders: { Args: Record<PropertyKey, never>; Returns: number };
      send_daily_push: { Args: { p_now?: string }; Returns: number };
      send_daily_question_notice: { Args: { p_force?: boolean }; Returns: number };
      send_followback_reminders: { Args: Record<PropertyKey, never>; Returns: number };
      send_live_reminders: { Args: Record<PropertyKey, never>; Returns: number };
      send_photo_refresh_notice: { Args: { p_force?: boolean }; Returns: number };
      send_presence_reminders: { Args: Record<PropertyKey, never>; Returns: number };
      set_birthday_prefs: {
        Args: { p_phone: string; p_reminder?: boolean; p_share?: boolean };
        Returns: Json;
      };
      set_birthday_prefs_v2: {
        Args: { p_badge?: boolean; p_phone: string; p_reminder?: boolean; p_share?: boolean };
        Returns: Json;
      };
      set_birthday_wish: { Args: { p_phone: string; p_wish: string }; Returns: Json };
      set_my_area: { Args: { p_area: string; p_phone: string }; Returns: undefined };
      set_my_avatar: { Args: { p_avatar: string; p_phone: string }; Returns: Json };
      set_my_avatar_v2: {
        Args: { p_avatar: string; p_avatar_hd: string; p_phone: string };
        Returns: Json;
      };
      set_my_avatar_v3: {
        Args: { p_phone: string; p_url: string; p_url_hd?: string };
        Returns: Json;
      };
      set_my_birthday: {
        Args: { p_day: number; p_month: number; p_phone: string; p_year?: number };
        Returns: Json;
      };
      set_notification_prefs: {
        Args: {
          p_muted: string[];
          p_phone: string;
          p_quiet_from: number;
          p_quiet_on: boolean;
          p_quiet_to: number;
        };
        Returns: Json;
      };
      set_show_online: { Args: { p_on: boolean; p_phone: string }; Returns: boolean };
      share_item: { Args: { p_id: string; p_kind: string; p_phone: string }; Returns: Json };
      sounds_list: { Args: Record<PropertyKey, never>; Returns: Json };
      stories_feed: { Args: { p_phone: string }; Returns: Json };
      story_create: {
        Args: {
          p_caption?: string;
          p_h?: number;
          p_phone: string;
          p_post?: boolean;
          p_poster?: string;
          p_type: string;
          p_url: string;
          p_w?: number;
        };
        Returns: Json;
      };
      story_delete: { Args: { p_phone: string; p_story: string }; Returns: undefined };
      story_report: {
        Args: { p_phone: string; p_reason?: string; p_story: string };
        Returns: undefined;
      };
      story_seen: { Args: { p_phone: string; p_story: string }; Returns: undefined };
      story_viewers: { Args: { p_phone: string; p_story: string }; Returns: Json };
      track_open: {
        Args: { p_ad_id: string; p_device: string; p_ref_phone: string };
        Returns: Json;
      };
      unregister_push_token: { Args: { p_token: string }; Returns: undefined };
      update_my_profile: {
        Args: { p_governorate: string; p_name: string; p_phone: string };
        Returns: Json;
      };
      update_my_profile_v2: {
        Args: {
          p_contact_whatsapp: string;
          p_governorate: string;
          p_hide_phone: boolean;
          p_links: Json;
          p_name: string;
          p_phone: string;
        };
        Returns: Json;
      };
      wallet_convert: { Args: { p_phone: string }; Returns: Json };
      wallet_withdraw: {
        Args: {
          p_account: string;
          p_confirm?: boolean;
          p_full_name: string;
          p_method: string;
          p_national_id: string;
          p_phone: string;
        };
        Returns: Json;
      };
      web_push_key: { Args: Record<PropertyKey, never>; Returns: string };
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
