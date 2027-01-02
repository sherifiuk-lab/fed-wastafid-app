-- Baseline schema contract (HANDOFF §6). Run with: supabase test db
begin;
create extension if not exists pgtap with schema extensions;
set search_path = public, extensions;

select plan(29);

-- Tables -------------------------------------------------------------
select tables_are('public', array[
  'admins', 'members', 'member_sessions', 'contacts', 'ads', 'ad_opens', 'referral_signups',
  'rewards', 'reward_secrets', 'draw_rounds', 'draw_entries', 'draw_winners', 'claims',
  'admin_notifications', 'settings',
  -- phase 6
  'user_notifications', 'push_tokens',
  -- advertisers and reward creators
  'reward_requests', 'ad_upload_tickets', 'community_counters', 'ad_stats',
  -- engagement round
  'daily_checkins', 'follows', 'coupons', 'coupon_redemptions',
  -- lighter traffic
  'online_devices',
  -- categories and advertiser requests
  'ad_categories', 'advertiser_requests',
  -- delegated permissions and share points
  'delegates', 'share_awards',
  -- one daily cap for contacts too
  'contact_awards',
  -- one device per prize / coupon round
  'device_uses',
  -- «ميلادي» phase 1
  'presence_days', 'birthday_gifts',
  'challenge_awards', 'streak_freezes', 'birthday_cheers', 'birthday_wishes',
  -- «نقاطي» and member follows
  'points_ledger', 'member_follows', 'member_blocks', 'follow_notices',
  -- notifications v2
  'member_notification_prefs', 'followback_reminders',
  -- «خواطر»
  'daily_questions', 'daily_question_notices', 'one_time_notices', 'monetize_budget_log', 'posts', 'post_reactions', 'post_reads', 'post_comments', 'comment_likes', 'post_reports',
  -- «مستواك»
  'activity_days', 'activity_devices', 'member_levels', 'hours_kept', 'hours_rounds',
  -- «🎵 أضف صوت»
  'sounds', 'prize_claims', 'draw_rule_ok', 'member_nets',
  -- «تحقيق الربح»
  'wallet_profiles', 'wallet_tx', 'payout_requests',
  -- wrong PINs per network
  'login_failures',
  -- per-network limits on the public counters
  'rate_hits',
  -- last month's stars per governorate
  'follow_stars',
  -- crash reports from the app
  'client_errors',
  -- which version each device runs
  'app_versions',
  -- «✨ صورة بالذكاء الاصطناعي»
  'ai_image_tickets',
  -- points for «خواطر»
  'khawater_awards',
  -- who shared each «خاطرة»
  'post_shares',
  -- «حالات»
  'stories', 'story_views', 'story_reports',
  -- «البث المباشر»
  'bad_words', 'guard_log', 'live_shares', 'journeys', 'daily_pushes', 'khawater_days', 'media_files', 'media_scans', 'media_sweeps',
  'live_streams', 'live_viewers', 'live_comments', 'live_reports', 'live_tickets',
  'live_reactions', 'live_plans', 'live_plan_reminders', 'live_speakers', 'live_draws', 'live_polls', 'live_poll_votes'
], 'public tables match HANDOFF §6.1 (+ notifications)');

select is(
  (select count(*)::int from pg_class
    where relnamespace = 'public'::regnamespace and relkind = 'r' and not relrowsecurity),
  0, 'every public table has RLS enabled');

select columns_are('public', 'members', array[
  'id', 'name', 'phone', 'invited_by', 'points', 'is_new', 'created_at', 'avatar', 'pin_hash',
  'failed_logins', 'locked_until', 'governorate', 'registered_at', 'banned_until', 'ban_reason',
  'can_advertise', 'can_create_rewards', 'advertiser_category_id', 'can_create_coupons',
  'contact_whatsapp', 'hide_phone', 'links', 'area',
  'birth_day', 'birth_month', 'birth_year', 'birthday_set_at', 'share_birthday', 'presence_reminder', 'show_birthday_badge',
  'show_online', 'avatar_hd', 'inviter_phone'
], 'members columns');
select col_default_is('public', 'members', 'points', '1', 'new members start with 1 point');
select columns_are('public', 'ads', array[
  'id', 'url', 'link', 'media_type', 'title', 'description', 'status', 'expires_at', 'sort_order', 'created_at',
  'owner_phone', 'review_note', 'category_id', 'governorate',
  -- still picture of a video ad
  'poster_url'
], 'ads columns');
select columns_are('public', 'rewards', array[
  'id', 'title', 'description', 'points', 'sort_order', 'created_at',
  'min_participants', 'winners_count', 'sponsor_name', 'deduct_points', 'countdown_minutes',
  'owner_phone', 'contact_email', 'ad_id', 'live_only', 'cash'
], 'rewards columns');
select columns_are('public', 'draw_rounds', array[
  'id', 'reward_id', 'status', 'reward_title', 'points', 'deduct_points', 'min_participants',
  'winners_count', 'sponsor_name', 'draw_at', 'drawn_at', 'created_at', 'countdown_minutes', 'code_from', 'cash'
], 'draw_rounds columns');
select col_is_unique('public', 'ad_opens', array['sharer_phone', 'ad_key', 'device_id'],
  'one open per (sharer, ad, device)');
select has_trigger('public', 'members', 'members_registered_at', 'registered_at trigger');
select has_trigger('public', 'rewards', 'rewards_sync_round', 'reward -> open round sync trigger');

-- Functions ----------------------------------------------------------
select functions_are('public', array[
  -- rounds of hours, a full draw
  'sounds_list', 'admin_sounds', 'admin_request_sound', 'admin_add_sound', 'admin_hide_sound', 'admin_delete_sound',
  '_draw_takes', '_hours_new_round', '_hours_round', '_seconds_since', 'mark_hours_rounds', 'send_convert_reminders',
  -- public
  'is_admin', 'account_status', 'register_account', 'register_user', 'login_account', 'claim_pin',
  'check_phones', 'track_open', 'draws_overview',
  -- member
  'get_my_points', 'add_members', 'my_share_stats', 'my_contacts_sent', 'my_tree',
  'update_my_profile', 'set_my_avatar', 'set_my_area', 'change_pin', 'logout_session', 'claim_reward', 'my_claims',
  'draw_join', 'my_draws', 'my_prize',
  -- admin
  'admin_share_stats', 'admin_registered', 'admin_member_action', 'admin_draws',
  'admin_draw_action', 'admin_reset_pin', 'admin_online_members', 'admin_member_avatars', 'admin_notify_member',
  -- internal
  '_session_phone', '_new_session', '_require_me', '_account_payload', '_setting_int', '_ip_hash',
  '_points_today', '_ensure_round', '_run_draw', '_draw_item', '_rewards_sync_round',
  '_members_registered_at', '_draw_countdown', '_draw_results_for',
  'get_my_points__impl', 'add_members__impl', 'claim_reward__impl', 'my_claims__impl',
  -- phase 4: scheduled draws
  'run_due_draws',
  -- phase 6: notifications
  '_notify', '_draw_route', '_notify_open_points', '_notify_signup_points', '_notify_draw_entry',
  '_notify_draw_status', 'dispatch_push', 'my_notifications', 'mark_notifications_read',
  'register_push_token', 'unregister_push_token',
  -- home page community numbers
  'community_stats',
  -- countdown length per reward
  '_countdown_text', '_draw_rounds_countdown_from_reward', '_draw_rounds_apply_countdown',
  '_rewards_sync_countdown', '_admin_notice_countdown',
  -- advertisers and reward creators
  '_members_count', '_needs_approval', '_require_advertiser', '_upload_ticket_ok', '_notify_ad_review',
  '_approve_reward_request', 'record_visit', 'record_ad_view', 'ads_feed', 'my_roles',
  'admin_set_member_roles', 'request_ad_upload', 'advertiser_save_ad', 'advertiser_delete_ad', 'my_ads',
  'member_submit_reward', 'my_reward_requests', 'admin_review_reward_request',
  -- engagement round
  '_prize_code', '_cairo_today', 'my_reward_results', 'prize_contact', 'daily_checkin', 'leaderboard',
  'advertiser_profile', 'follow_advertiser', '_notify_followers', '_ads_tell_followers',
  '_rewards_tell_followers', 'coupons_feed', 'redeem_coupon', 'my_coupons', 'advertiser_submit_coupon',
  'my_coupon_offers', 'confirm_coupon_code', '_notify_coupon_review', 'admin_fraud_signals',
  -- ad files on Cloudflare R2
  '_media_base', 'admin_request_upload', 'claim_media_upload',
  -- account deletion
  '_erase_member', 'delete_my_account',
  -- more notifications on the phone
  '_push_policy', '_ads_tell_everyone',
  -- lighter traffic
  'ads_feed_v2', 'advertiser_avatars', 'ping_online',
  -- icon badge
  'push_unread_counts',
  -- admin tools
  '_wave_delay', '_wave_members', 'admin_adjust_points', 'admin_broadcast',
  -- categories, advertiser requests, coupon delivery
  '_category_color', '_category_for', '_ads_activate_category', 'advertiser_save_ad_v2', 'my_ads_v2',
  'ads_feed_v3', 'request_advertiser', 'my_advertiser_request', 'admin_review_advertiser_request',
  '_require_coupon_maker', 'admin_set_member_roles_v2', '_deliver_redemption', 'admin_deliver_coupon',
  'deliver_coupon', 'my_coupon_buyers', 'admin_delete_coupon_v2', 'admin_deliver_coupons',
  -- coupon rounds, links to ads
  'admin_coupon_stats', 'admin_coupon_new_round', 'admin_delete_coupon', '_reward_request_link_ad',
  '_require_own_ad', 'advertiser_submit_coupon_v2', 'member_submit_reward_v2', 'ads_feed_v4',
  -- coupons plus, profile links, promo notices
  'my_ads_v3', 'advertiser_profile_v3', 'my_follower_count', 'admin_advertisers',
  '_can_deliver', 'delegate_coupons', 'admin_grant_permission', 'admin_revoke_permission',
  'admin_list_delegates', 'advertiser_grant_delegate', 'advertiser_revoke_delegate',
  'advertiser_list_delegates', 'share_item', 'draw_participants',
  'my_coupons_v2', 'rate_coupon', 'my_coupon_report', 'advertiser_submit_coupon_v3', '_clean_links',
  'update_my_profile_v2', 'my_profile', 'advertiser_profile_v2', 'admin_broadcast_v2',
  '_claim_device', 'draw_join_v2', 'redeem_coupon_v2',
  'set_my_birthday', 'presence_ping', 'my_birthday', 'birthday_stats',
  '_next_birthday', 'claim_birthday_gift', 'presence_leaderboard', 'set_birthday_prefs',
  'friends_birthdays', 'admin_birthday_stats', 'send_presence_reminders', 'admin_reset_birthday',
  'presence_leaderboard_v2', 'cheer_birthdays', 'set_birthday_prefs_v2', 'set_birthday_wish',
  'send_birthday_greetings', '_points_reason', '_points_ledger', 'my_points_ledger',
  '_member_card', 'follow_member', 'remove_follower', 'block_member', 'my_follows', 'follow_suggestions',
  'member_follow_list', 'member_profile', 'my_ad_followers', 'member_photo', 'set_my_avatar_v2',
  '_notif_category', '_notification_prefs', 'my_notification_prefs', 'set_notification_prefs',
  '_post_visible', '_post_bg', '_post_mood', '_post_card', '_cairo_day_start', '_visible_post', '_short_name',
  'posts_feed', 'post_create', 'post_update', 'post_delete', 'post_react', 'post_mark_read', 'post_detail',
  'post_comment', 'comment_delete', 'comment_like', 'post_people', 'post_report', 'daily_question',
  'admin_posts', 'admin_hide_post', 'admin_hide_comment',
  '_reaction_emoji', 'comment_react', 'comment_update',
  '_question_for', 'admin_daily_questions', 'admin_save_question', 'admin_delete_question', 'admin_skip_question',
  '_follow_badge', '_make_friends', '_friends_on_join', '_friends_on_referral', 'follow_many', 'public_member_card',
  'my_followback', 'send_followback_reminders', 'send_daily_question_notice', 'my_photo_is_old', 'send_photo_refresh_notice', 'follow_leaderboard', 'my_share_card',
  '_level_card', '_level_for', '_member_level', 'activity_ping', 'activity_ping_v2', '_online_member_ids', 'set_show_online', 'my_level', 'home_faces',
  'admin_levels', 'admin_save_level', 'admin_delete_level', 'admin_level_settings', 'admin_reset_level_device',
  '_monetize_rules', '_convertible_points', '_cairo_month_start', '_erase_wallet', 'my_wallet', 'wallet_convert',
  'wallet_withdraw', 'admin_monetize', 'admin_monetize_settings', 'admin_decide_payout',
  -- per-network limits on the public counters
  '_rate_ok',
  -- faster follow suggestions
  '_last_month_start', '_refresh_follow_stars',
  -- admin notice also on Home
  'admin_broadcast_v3',
  -- crash reports from the app
  'log_client_error',
  -- which version each device runs
  'log_app_open',
  -- poster pictures for video ads
  '_poster_url_ok', 'advertiser_save_ad_v3',
  -- «خواطر» with a photo
  '_post_image_ok', 'post_create_v2', 'request_post_photo',
  -- «خواطر» with a video link
  '_post_link_ok', 'post_create_link',
  '_round_cash', '_reward_cash', 'draw_rule', '_note_net', '_note_net_phone', '_note_net_device', '_member_nets_cleanup',
  '_erase_prize_data', '_pay_clean', '_pay_key', '_member_devices', '_device_phones', '_same_account', '_linked_accounts',
  'my_cash_prizes', 'prize_send', 'admin_prizes', 'admin_prize_action',
  -- «رد خاص»
  '_comment_seen', 'post_comment_v2',
  -- «شاهدها»
  'post_views_add',
  -- «✨ صورة بالذكاء الاصطناعي»
  '_ai_images_today', 'ai_image_quota', 'ai_image_ticket', 'claim_ai_image', 'ai_image_done',
  -- the owner edits a coupon or a prize
  '_coupon_waiting', 'my_coupon_offers_v2', 'advertiser_edit_coupon', '_reward_has_entrants',
  '_check_reward_edit', 'my_reward_requests_v2', 'member_edit_reward',
  '_watching_prize', 'member_submit_reward_v3', 'member_edit_reward_v2',
  -- scanning a buyer's coupon QR
  'peek_coupon_code',
  -- who handed each coupon over
  '_deliverer_name',
  -- wallet: cooldown, doubled minimums and fair use of the budget
  '_member_monetize_rules', '_doubled', '_monetize_room', 'admin_monetize_fair_settings',
  -- «مصادر النقاط» and points for «خواطر»
  '_points_sources', 'points_sources', '_points_on', '_points_gate', '_khawater_award', '_post_award',
  '_comment_award', 'post_share_award', 'post_share_award_v2', 'my_khawater_award',
  -- «خواطر» pinned by the admin
  'admin_pin_post', 'posts_pinned',
  -- «حالات»
  '_story_visible', '_story_item', '_story_media_ok', '_stories_cleanup', 'request_story_media',
  'story_create', 'stories_feed', 'story_seen', 'story_viewers', 'story_delete', 'story_report',
  'admin_stories', 'admin_hide_story',
  -- profile photos as files
  'request_avatar_upload', 'set_my_avatar_v3', 'my_photo_data',
  -- «حالات»: length, pins, reels
  '_story_hours', '_story_author', 'admin_story_settings', 'admin_set_story_hours', 'admin_pin_story',
  -- live updates through Realtime Broadcast
  '_live_broadcast',
  -- «الميزانية»: the month's budget, rolled over, open to every member
  '_log_month_budget', '_month_bounds', '_month_base', '_month_converted', '_month_carried_in',
  'budget_board',
  -- shared posts show the post itself
  '_post_share_image_reset', 'post_set_share_image', 'post_share_card',
  -- who uses the app or the site, and members on two devices
  '_platform_kind', 'admin_app_usage', 'admin_two_devices',
  -- «البث المباشر»
  '_live_points_today', '_live_pay', '_live_top', '_live_here', '_live_speak_room', '_live_voice_ticket',
  'live_fans', 'live_speak_ask', 'live_speak_host', 'live_speak_list', 'live_speak_ticket', 'live_hear_ticket', 'live_spoke',
  '_live_again_entry', '_live_again_from', '_live_coupon_reset', '_live_extra', '_live_goal_check', '_live_mark_draw', '_live_mark_sale',
  '_live_mine', '_live_own_coupon', '_live_seconds', '_live_taps', '_live_winners',
  'live_again', 'live_coupon_timer', 'live_gift', 'live_goal', 'live_history', 'live_poll', 'live_poll_close',
  'live_poll_vote', 'live_summary', 'my_live_activity',
  '_live_draw_ready', '_live_own_reward', 'live_my_rewards', 'live_pin_reward', 'live_show_draw',
  'live_draw_now', 'live_draw',
  '_push_class', '_push_cap', '_counted_today', '_ar_count', '_missed', 'send_daily_push', 'push_opened', 'web_push_key',
  'admin_push_stats', '_day_tip', '_journey_state', '_journey_steps', 'admin_return_stats', 'journey_gift', 'my_day',
  '_khawater_max', '_khawater_count', 'khawater_can', '_upload_cap', 'admin_post_info', 'admin_keep_post',
  'admin_delete_post', '_media_cleanup_on', '_post_due_at', '_post_goes_at', '_media_tell', '_media_posts_go', '_media_left_behind',
  '_media_sweep_start', 'media_sweep_step', '_prune_notifications',
  '_media_scan_start', 'media_scan_page', '_media_path', '_media_used', '_media_trial',
  '_live_me', '_live_can_host', '_live_month_used', '_live_count', '_live_sweep', '_live_visible', '_live_ticket',
  'send_live_reminders', '_live_plans', '_live_started', 'live_now', 'live_start', 'live_host_ticket', 'live_join', 'live_state', 'live_clip', 'live_comment', 'live_hide_comment',
  'live_kick', 'live_report', 'live_share_card', 'live_react', 'live_pin_note', 'live_pin_coupon', 'live_plan_create', 'live_plan_cancel', 'live_remind', 'live_end', 'claim_live_ticket', 'live_published',
  'admin_live', 'admin_live_set', 'admin_live_stop',
  -- «الحماية»
  '_plain', '_bad_word', '_clean_words', '_guard_words', 'media_look', 'media_refused', 'live_look_ticket', 'live_looked',
  'admin_guard', 'admin_bad_words_add', 'admin_bad_word_remove', 'admin_bad_word_try', 'live_poll_remove',
  'live_shared', '_live_stats', 'live_clip_comments'
], 'public functions match HANDOFF §6.2 (+ run_due_draws)');

-- RPC signatures used by old clients must never change (HANDOFF §0 rule 6).
select has_function('public', 'register_account', array['text', 'text', 'text', 'text', 'text']);
select has_function('public', 'login_account', array['text', 'text']);
select has_function('public', 'track_open', array['text', 'uuid', 'text']);
select has_function('public', 'add_members', array['text', 'jsonb']);
select has_function('public', 'update_my_profile', array['text', 'text', 'text']);
select has_function('public', 'admin_registered', array['text', 'text', 'integer', 'integer']);
select has_function('public', 'admin_member_action', array['text', 'text', 'integer', 'text']);
select has_function('public', 'admin_draw_action', array['uuid', 'text']);
select has_function('public', 'draw_join', array['text', 'uuid']);
select has_function('public', 'my_prize', array['uuid']);

select is(
  (select count(*)::int from pg_proc p
    where p.pronamespace = 'public'::regnamespace and p.prosecdef
      and not exists (select 1 from unnest(coalesce(p.proconfig, '{}')) c where c like 'search_path=%')),
  0, 'every security definer function pins search_path');

-- Privileges ---------------------------------------------------------
select is(
  (select array_agg(p.proname::text order by p.proname) from pg_proc p
    where p.pronamespace = 'public'::regnamespace and has_function_privilege('anon', p.oid, 'execute')),
  array[
    '_require_me', '_upload_ticket_ok', 'account_status', 'activity_ping', 'activity_ping_v2', 'add_members', 'ads_feed', 'ads_feed_v2',
    'ads_feed_v3', 'ads_feed_v4', 'advertiser_avatars', 'advertiser_delete_ad',
    'advertiser_edit_coupon', 'advertiser_grant_delegate', 'advertiser_list_delegates', 'advertiser_profile',
    'advertiser_profile_v2', 'advertiser_profile_v3', 'advertiser_revoke_delegate',
    'advertiser_save_ad', 'advertiser_save_ad_v2', 'advertiser_save_ad_v3',
    'advertiser_submit_coupon',
    'advertiser_submit_coupon_v2', 'advertiser_submit_coupon_v3',
    'ai_image_done', 'ai_image_quota', 'ai_image_ticket', 'birthday_stats', 'block_member',
    'budget_board',
    'change_pin', 'check_phones', 'cheer_birthdays', 'claim_ai_image', 'claim_birthday_gift', 'claim_live_ticket', 'claim_media_upload',
    'claim_pin', 'claim_reward', 'comment_delete', 'comment_like', 'comment_react',
    'comment_update', 'community_stats', 'confirm_coupon_code', 'coupons_feed', 'daily_checkin',
    'daily_question', 'delegate_coupons', 'delete_my_account', 'deliver_coupon', 'draw_join',
    'draw_join_v2', 'draw_participants', 'draw_rule', 'draws_overview', 'follow_advertiser',
    'follow_leaderboard', 'follow_many', 'follow_member', 'follow_suggestions', 'friends_birthdays',
    'get_my_points', 'home_faces', 'is_admin', 'journey_gift', 'khawater_can', 'leaderboard', 'live_again', 'live_clip', 'live_clip_comments', 'live_comment', 'live_coupon_timer', 'live_draw', 'live_draw_now', 'live_end', 'live_fans', 'live_gift', 'live_goal', 'live_hear_ticket', 'live_hide_comment', 'live_history', 'live_host_ticket', 'live_join', 'live_kick', 'live_look_ticket', 'live_looked', 'live_my_rewards', 'live_now',
    'live_pin_coupon', 'live_pin_note', 'live_pin_reward', 'live_plan_cancel', 'live_plan_create', 'live_poll', 'live_poll_close', 'live_poll_remove', 'live_poll_vote',
    'live_published', 'live_react', 'live_remind', 'live_report', 'live_share_card', 'live_shared', 'live_show_draw',
    'live_speak_ask', 'live_speak_host', 'live_speak_list', 'live_speak_ticket', 'live_spoke', 'live_start', 'live_state', 'live_summary', 'log_app_open', 'log_client_error', 'login_account', 'logout_session',
    'mark_notifications_read', 'media_look', 'media_refused', 'media_scan_page', 'media_sweep_step', 'member_edit_reward', 'member_edit_reward_v2', 'member_follow_list', 'member_photo', 'member_profile', 'member_submit_reward', 'member_submit_reward_v2', 'member_submit_reward_v3',
    'my_ad_followers', 'my_ads', 'my_ads_v2', 'my_ads_v3', 'my_advertiser_request', 'my_birthday', 'my_cash_prizes',
    'my_claims', 'my_contacts_sent', 'my_coupon_buyers', 'my_coupon_offers', 'my_coupon_offers_v2', 'my_coupon_report',
    'my_coupons', 'my_coupons_v2', 'my_day', 'my_draws', 'my_followback', 'my_follower_count', 'my_follows', 'my_khawater_award', 'my_level',
    'my_live_activity', 'my_notification_prefs', 'my_notifications', 'my_photo_data', 'my_photo_is_old', 'my_points_ledger', 'my_prize', 'my_profile',
    'my_reward_requests', 'my_reward_requests_v2', 'my_reward_results', 'my_roles', 'my_share_card', 'my_share_stats',
    'my_tree', 'my_wallet', 'peek_coupon_code', 'ping_online', 'points_sources', 'post_comment', 'post_comment_v2', 'post_create', 'post_create_link', 'post_create_v2', 'post_delete', 'post_detail',
    'post_mark_read', 'post_people', 'post_react', 'post_report', 'post_set_share_image', 'post_share_award', 'post_share_award_v2', 'post_share_card', 'post_update', 'post_views_add', 'posts_feed', 'posts_pinned',
    'presence_leaderboard', 'presence_leaderboard_v2', 'presence_ping', 'prize_contact', 'prize_send',
    'public_member_card', 'push_opened', 'rate_coupon', 'record_ad_view', 'record_visit', 'redeem_coupon',
    'redeem_coupon_v2', 'register_account', 'register_push_token', 'remove_follower',
    'request_ad_upload', 'request_advertiser', 'request_avatar_upload', 'request_post_photo', 'request_story_media', 'set_birthday_prefs', 'set_birthday_prefs_v2',
    'set_birthday_wish', 'set_my_area', 'set_my_avatar', 'set_my_avatar_v2', 'set_my_avatar_v3', 'set_my_birthday',
    'set_notification_prefs', 'set_show_online', 'share_item', 'sounds_list', 'stories_feed', 'story_create', 'story_delete',
    'story_report', 'story_seen', 'story_viewers', 'track_open', 'unregister_push_token',
    'update_my_profile', 'update_my_profile_v2', 'wallet_convert', 'wallet_withdraw', 'web_push_key'
  ],
  'anon can execute exactly the public + member RPCs');

select ok(not has_function_privilege('anon', 'public._run_draw(uuid)', 'execute'),
  'internal draw runner is not callable');
select ok(not has_function_privilege('authenticated', 'public._new_session(text)', 'execute'),
  'session minting is not callable');
select ok(has_function_privilege('authenticated', 'public.admin_draws()', 'execute'),
  'admins (authenticated) can call admin RPCs');

-- Seed data ----------------------------------------------------------
select set_eq(
  $$select key from public.settings$$,
  array['push_digest_on', 'push_away_on', 'push_digest_hour', 'push_daily_max', 'push_quiet_default', 'journey_on', 'daily_tip_on', 'journey_days', 'journey_follow', 'journey_post', 'journey_comment', 'journey_story',
        'journey_draw', 'journey_invite', 'guard_words_on', 'guard_media_on', 'khawater_max_texts', 'khawater_max_photos', 'khawater_max_videos', 'media_cleanup_on', 'media_video_days', 'media_photo_days', 'admin_phone', 'public_url', 'points_per_contact', 'points_per_open',
        'points_per_signup', 'daily_points_cap', 'member_content_needs_approval',
        'advertiser_min_reward_points', 'points_per_checkin', 'streak_bonus', 'leaderboard_prize',
        'media_base_url', 'welcome_points', 'coupon_daily_limit', 'points_per_share',
        'birthday_points', 'birthday_gift_points', 'birthday_gift_min_days', 'birthday_enabled',
        'monthly_challenge_days', 'monthly_challenge_points', 'presence_daily_minutes', 'presence_points', 'presence_streak_bonus',
        'ai_images_daily_cap',
        'monetize_cooldown_days', 'monetize_max_hours', 'monetize_max_points',
        'monetize_max_followers', 'monetize_person_month_cap', 'monetize_carry_from', 'hours_rounds_from',
        'points_per_post', 'points_per_comment', 'points_per_post_share', 'khawater_daily_points_cap',
        'khawater_daily_posts_cap',
        'live_on', 'live_minutes', 'live_viewers', 'live_month_minutes',
        'live_speakers', 'points_per_live_like', 'live_taps_per_point', 'points_per_live_watch', 'live_watch_minutes',
        'live_daily_points_cap'],
  'default settings keys (HANDOFF §4)');
select is((select value from public.settings where key = 'daily_points_cap'), '20'::jsonb,
  'daily cap defaults to 20');
select ok(exists (select 1 from storage.buckets where id = 'ads' and public), 'public ads bucket');

select * from finish();
rollback;
