# Hvilken fil gælder? — genereret oversigt

**Rediger ikke denne fil i hånden.** Kør `npm run db:sql-index`.

`supabase/migrations/` er det der kører i produktion — det er rækkefølgen
`supabase db push` udfører. `supabase/sql/` er et arkiv af løse scripts, hvor
samme funktion kan optræde i flere filer i flere generationer.

Tabellen nedenfor siger, for hver funktion, hvilken migration der gælder, og
hvilken arkivfil (hvis nogen) der er identisk med den. Sammenligningen er på
funktionens krop, normaliseret på samme måde som Postgres gemmer den, så den
kan efterprøves direkte mod den kørende database.

## Tal

| | Antal |
|---|---|
| Funktioner i migrations (= i drift) | 251 |
| ...med en identisk fil i `supabase/sql/` | 210 |
| ...hvor ingen arkivfil matcher (alle er forældede) | 17 |
| ...som slet ikke findes i arkivet | 24 |
| Funktioner kun i arkivet (aldrig deployet herfra) | 1 |

## Funktioner i drift

| Funktion | Gældende migration | Identisk arkivfil | Forældede kopier |
|---|---|---|---|
| `_admin_audit_log` | `00000000000000_baseline_schema.sql` | `_p3a.sql`<br>`admin_security_phase3.sql`<br>`admin_security_phase3_deploy.sql` | — |
| `_admin_deleted_notices` | `20261224095623_admin_ser_og_sletter_alt.sql` | `admin_ser_og_sletter_alt.sql` | — |
| `_americano_entity_finished_at` | `00000000000000_baseline_schema.sql` | `americano_liga_completed_at.sql` | — |
| `_americano_insert_plan` | `20261224134055_americano_gaar_ikke_i_staa.sql` | `americano_gaar_ikke_i_staa.sql` | — |
| `_americano_is_host` | `20261224134055_americano_gaar_ikke_i_staa.sql` | `americano_gaar_ikke_i_staa.sql` | — |
| `_americano_next_round` | `20261224134055_americano_gaar_ikke_i_staa.sql` | `americano_gaar_ikke_i_staa.sql` | — |
| `_americano_plan_ok` | `20261224134055_americano_gaar_ikke_i_staa.sql` | `americano_gaar_ikke_i_staa.sql` | — |
| `_americano_standing` | `20261224134055_americano_gaar_ikke_i_staa.sql` | `americano_gaar_ikke_i_staa.sql` | — |
| `_americano_total_rounds` | `20261224134055_americano_gaar_ikke_i_staa.sql` | `americano_gaar_ikke_i_staa.sql` | — |
| `_create_notification_core` | `20261223232050_afbud_ventelister_og_lukkede_kampe.sql` | `afbud_ventelister_og_lukkede_kampe.sql` | 2 |
| `_growth_user_qualified` | `00000000000000_baseline_schema.sql` | `growth_campaign_first_200.sql` | — |
| `_insert_system_notification` | `00000000000000_baseline_schema.sql` | — | — |
| `_league_add_match` | `20261224161741_liga_og_2v2_gaar_ikke_i_staa.sql` | `liga_og_2v2_gaar_ikke_i_staa.sql` | — |
| `_league_change_result` | `20261224161741_liga_og_2v2_gaar_ikke_i_staa.sql` | `liga_og_2v2_gaar_ikke_i_staa.sql` | — |
| `_league_complete` | `20261224161741_liga_og_2v2_gaar_ikke_i_staa.sql` | `liga_og_2v2_gaar_ikke_i_staa.sql` | — |
| `_league_entity_finished_at` | `00000000000000_baseline_schema.sql` | `americano_liga_completed_at.sql` | — |
| `_league_is_host` | `20261224161741_liga_og_2v2_gaar_ikke_i_staa.sql` | `liga_og_2v2_gaar_ikke_i_staa.sql` | — |
| `_league_new_notices` | `20261224161741_liga_og_2v2_gaar_ikke_i_staa.sql` | `liga_og_2v2_gaar_ikke_i_staa.sql` | — |
| `_league_next_round` | `20261224161741_liga_og_2v2_gaar_ikke_i_staa.sql` | `liga_og_2v2_gaar_ikke_i_staa.sql` | — |
| `_league_notify` | `20261224161741_liga_og_2v2_gaar_ikke_i_staa.sql` | `liga_og_2v2_gaar_ikke_i_staa.sql` | — |
| `_league_pair` | `20261224161741_liga_og_2v2_gaar_ikke_i_staa.sql` | `liga_og_2v2_gaar_ikke_i_staa.sql` | — |
| `_league_player_ids` | `20261224161741_liga_og_2v2_gaar_ikke_i_staa.sql` | `liga_og_2v2_gaar_ikke_i_staa.sql` | — |
| `_league_round_count` | `20261224161741_liga_og_2v2_gaar_ikke_i_staa.sql` | `liga_og_2v2_gaar_ikke_i_staa.sql` | — |
| `_league_score_error` | `20261223084415_admin_ret_liga_flere_saet.sql` | `admin_ret_liga_flere_saet.sql` | — |
| `_league_score_winner_first` | `20261224161741_liga_og_2v2_gaar_ikke_i_staa.sql` | `liga_og_2v2_gaar_ikke_i_staa.sql` | — |
| `_league_standing` | `20261224161741_liga_og_2v2_gaar_ikke_i_staa.sql` | `liga_og_2v2_gaar_ikke_i_staa.sql` | — |
| `_league_stop_team` | `20261224161741_liga_og_2v2_gaar_ikke_i_staa.sql` | `liga_og_2v2_gaar_ikke_i_staa.sql` | — |
| `_league_swiss_round` | `20261224161741_liga_og_2v2_gaar_ikke_i_staa.sql` | `liga_og_2v2_gaar_ikke_i_staa.sql` | — |
| `_league_system` | `20261224161741_liga_og_2v2_gaar_ikke_i_staa.sql` | `liga_og_2v2_gaar_ikke_i_staa.sql` | — |
| `_match_notice` | `20261224000525_kampchat_i_beskeder_og_faerre_mails.sql` | `kampchat_i_beskeder_og_faerre_mails.sql` | 1 |
| `_match_when_text` | `20261223232050_afbud_ventelister_og_lukkede_kampe.sql` | `afbud_ventelister_og_lukkede_kampe.sql` | — |
| `_notification_call_guard` | `20261222195133_notifikationer_bremse_pr_besked.sql` | `notifikationer_bremse_pr_besked.sql` | — |
| `_notify_match_waitlist` | `20261223232050_afbud_ventelister_og_lukkede_kampe.sql` | `afbud_ventelister_og_lukkede_kampe.sql` | — |
| `_padel_set_finished` | `20261225230748_saet_for_saet.sql` | `saet_for_saet.sql` | — |
| `_remind_day_after` | `20261225145714_notifikationer_sendes_af_databasen.sql` | `push_outbox.sql` | — |
| `_remind_day_before` | `20261225145714_notifikationer_sendes_af_databasen.sql` | `push_outbox.sql` | — |
| `_remove_player_keep_played` | `20261224161741_liga_og_2v2_gaar_ikke_i_staa.sql` | `liga_og_2v2_gaar_ikke_i_staa.sql` | 1 |
| `_result_error_entity_completed_at` | `00000000000000_baseline_schema.sql` | `americano_liga_completed_at.sql` | 2 |
| `_rpc_rate_limit_or_raise` | `00000000000000_baseline_schema.sql` | `security_hardening_phase2.sql` | — |
| `_skip_duplicate_entity_notification` | `00000000000000_baseline_schema.sql` | — | — |
| `_skip_duplicate_match_notification` | `00000000000000_baseline_schema.sql` | — | — |
| `_team_name_without_player` | `20261224004631_slettet_spiller_beholder_kampe.sql` | `slettet_spiller_beholder_kampe.sql` | — |
| `add_americano_players` | `20261224112018_americano_gaester_og_runder.sql` | `americano_gaester_og_runder.sql` | — |
| `add_match_guest` | `20261224161741_liga_og_2v2_gaar_ikke_i_staa.sql` | `liga_og_2v2_gaar_ikke_i_staa.sql` | — |
| `admin_adjust_americano_elo` | `00000000000000_baseline_schema.sql` | `admin_adjust_americano_elo.sql` | — |
| `admin_adjust_elo` | `20261222205236_elo_fast_startvaerdi_og_dansk_dato.sql` | `elo_fast_startvaerdi_og_dansk_dato.sql` | 8 |
| `admin_audit_log_recent` | `00000000000000_baseline_schema.sql` | `_p3a.sql`<br>`admin_security_phase3.sql`<br>`admin_security_phase3_deploy.sql` | — |
| `admin_clear_pin_session` | `00000000000000_baseline_schema.sql` | `admin_pin_guard.sql` | — |
| `admin_correct_americano_tournament` | `00000000000000_baseline_schema.sql` | — | 3 |
| `admin_correct_league_match` | `20261224161741_liga_og_2v2_gaar_ikke_i_staa.sql` | `liga_og_2v2_gaar_ikke_i_staa.sql` | 4 |
| `admin_correct_match_result_and_recalc_elo` | `20261225220856_uafgjort_og_tid.sql` | `uafgjort_og_tid.sql` | 3 |
| `admin_delete_americano` | `20261224095623_admin_ser_og_sletter_alt.sql` | `admin_ser_og_sletter_alt.sql` | 1 |
| `admin_delete_league` | `20261224095623_admin_ser_og_sletter_alt.sql` | `admin_ser_og_sletter_alt.sql` | — |
| `admin_delete_match` | `20261224095623_admin_ser_og_sletter_alt.sql` | `admin_ser_og_sletter_alt.sql` | 1 |
| `admin_delete_user` | `20261224094844_slettet_spiller_admin_og_ledig_plads.sql` | `slettet_spiller_admin_og_ledig_plads.sql` | 6 |
| `admin_draw_growth_campaign` | `00000000000000_baseline_schema.sql` | `growth_campaign_admin_draw.sql` | — |
| `admin_get_dm_messages_between` | `00000000000000_baseline_schema.sql` | `admin_dm_report_context.sql` | — |
| `admin_get_growth_campaign_draw_status` | `00000000000000_baseline_schema.sql` | `growth_campaign_admin_draw.sql` | — |
| `admin_list_admin_ids` | `00000000000000_baseline_schema.sql` | `admin_list_admin_ids.sql`<br>`security_hardening_phase2.sql` | — |
| `admin_list_americano` | `20261224095623_admin_ser_og_sletter_alt.sql` | `admin_ser_og_sletter_alt.sql` | — |
| `admin_list_growth_campaign_entries` | `00000000000000_baseline_schema.sql` | `growth_campaign_first_200.sql` | — |
| `admin_mail_return_stats` | `20260924171250_app_return_tracking.sql` | `app_return_tracking.sql` | — |
| `admin_open_result_error_reports_count` | `00000000000000_baseline_schema.sql` | `feature_result_error_reports.sql` | — |
| `admin_open_user_reports_count` | `00000000000000_baseline_schema.sql` | `user_blocks_and_reports.sql`<br>`user_report_admin_notify.sql` | — |
| `admin_pin_status` | `00000000000000_baseline_schema.sql` | `admin_pin_guard.sql` | — |
| `admin_players_who_played` | `20261224095623_admin_ser_og_sletter_alt.sql` | `admin_ser_og_sletter_alt.sql` | — |
| `admin_profiles_with_email` | `00000000000000_baseline_schema.sql` | `pentest_pii_lockdown.sql` | — |
| `admin_restore_deleted_profile` | `00000000000000_baseline_schema.sql` | `_p3b.sql`<br>`admin_security_phase3_deploy.sql`<br>`admin_security_phase3_rpc.sql` | — |
| `admin_set_phone_verification_exempt` | `00000000000000_baseline_schema.sql` | `phone_exempt_skip_onboarding.sql` | 3 |
| `admin_setup_pin` | `00000000000000_baseline_schema.sql` | `security_hardening_match_writes_and_admin_pin.sql` | 4 |
| `admin_verify_pin` | `00000000000000_baseline_schema.sql` | `_p3a.sql`<br>`admin_pin_shorter_session.sql`<br>`admin_security_phase3_deploy.sql` | 1 |
| `americano_internal_tournament_creator` | `00000000000000_baseline_schema.sql` | `americano_rls_visibility.sql`<br>`americano_schema.sql` | — |
| `americano_internal_tournament_status` | `00000000000000_baseline_schema.sql` | `americano_rls_visibility.sql`<br>`americano_schema.sql` | — |
| `americano_is_participant` | `00000000000000_baseline_schema.sql` | `americano_rls_visibility.sql`<br>`americano_schema.sql` | — |
| `americano_match_count_is_valid` | `00000000000000_baseline_schema.sql` | — | 1 |
| `americano_round_robin_base_rounds` | `00000000000000_baseline_schema.sql` | `americano_expected_match_count_v2.sql` | — |
| `answer_americano_seat` | `20261224112018_americano_gaester_og_runder.sql` | `americano_gaester_og_runder.sql` | — |
| `app_region_neighbours` | `20260922210546_app_region_neighbours_for_match_discovery.sql` | — | — |
| `apply_americano_elo_for_tournament` | `20261224134055_americano_gaar_ikke_i_staa.sql` | `americano_gaar_ikke_i_staa.sql` | 5 |
| `apply_elo_for_match` | `00000000000000_baseline_schema.sql` | — | 4 |
| `apply_elo_for_match_core` | `20261225220856_uafgjort_og_tid.sql` | `uafgjort_og_tid.sql` | 1 |
| `apply_elo_for_match_system` | `00000000000000_baseline_schema.sql` | — | 1 |
| `apply_glicko2_shadow_for_match` | `20261225220856_uafgjort_og_tid.sql` | `uafgjort_og_tid.sql` | 1 |
| `approve_match_join_request` | `20261222195319_gennemgang_dec2026_snydesikring.sql` | `gennemgang_dec2026_snydesikring.sql` | 3 |
| `archive_profile_before_delete` | `20261002205748_gdpr_deleted_player_minimal.sql` | `gdpr_deleted_player_minimal.sql` | — |
| `auto_confirm_expired_match_results` | `00000000000000_baseline_schema.sql` | — | 1 |
| `auto_start_full_matches` | `20261222162219_kamp_mails_og_fulde_kampe.sql` | — | — |
| `block_user` | `00000000000000_baseline_schema.sql` | `user_blocks_and_reports.sql` | — |
| `can_confirm_match_result` | `00000000000000_baseline_schema.sql` | `security_hardening_match_writes_and_admin_pin.sql` | 2 |
| `cancel_open_match` | `20261224161741_liga_og_2v2_gaar_ikke_i_staa.sql` | `liga_og_2v2_gaar_ikke_i_staa.sql` | — |
| `cancel_play_intent` | `00000000000000_baseline_schema.sql` | `play_intent_pool.sql` | — |
| `canonical_app_region` | `00000000000000_baseline_schema.sql` | — | 1 |
| `check_rate_limit` | `00000000000000_baseline_schema.sql` | — | 1 |
| `claim_email_send_slot` | `20260923103039_discovery_email_cap_one_per_day.sql` | — | — |
| `claim_push_outbox` | `20261225145714_notifikationer_sendes_af_databasen.sql` | `push_outbox.sql` | — |
| `complete_americano_tournament` | `20261224134055_americano_gaar_ikke_i_staa.sql` | `americano_gaar_ikke_i_staa.sql` | 5 |
| `complete_league` | `20261224161741_liga_og_2v2_gaar_ikke_i_staa.sql` | `liga_og_2v2_gaar_ikke_i_staa.sql` | — |
| `confirm_match_result_and_apply_elo` | `00000000000000_baseline_schema.sql` | `confirm_match_result_and_apply_elo.sql` | — |
| `create_notification_for_user` | `20261222195133_notifikationer_bremse_pr_besked.sql` | `notifikationer_bremse_pr_besked.sql` | 6 |
| `create_notifications_for_users` | `20261222195133_notifikationer_bremse_pr_besked.sql` | `notifikationer_bremse_pr_besked.sql` | 4 |
| `create_play_intent` | `00000000000000_baseline_schema.sql` | — | 2 |
| `create_rating_admin_flag` | `00000000000000_baseline_schema.sql` | `elo_guardrails_admin_flags.sql` | — |
| `delete_my_account` | `20261224094844_slettet_spiller_admin_og_ledig_plads.sql` | `slettet_spiller_admin_og_ledig_plads.sql` | 2 |
| `detect_and_flag_suspicious_2v2_match` | `00000000000000_baseline_schema.sql` | `elo_guardrails_admin_flags.sql` | — |
| `discovery_notifications_today_count` | `00000000000000_baseline_schema.sql` | `discovery_notification_limits.sql` | 1 |
| `dispatch_push_to_user` | `20260921074448_raise_pg_net_timeout_for_push_and_reminders.sql` | — | 1 |
| `dm_message_preview` | `00000000000000_baseline_schema.sql` | `dm_chat_enhancements.sql` | — |
| `dm_users_blocked` | `00000000000000_baseline_schema.sql` | `user_blocks_and_reports.sql` | — |
| `elo_to_playtomic_level` | `20260924085756_match_notify_follows_level.sql` | `match_notify_follows_level.sql` | — |
| `email_unsub_token_for` | `20260922223032_email_unsubscribe_rpcs.sql` | — | — |
| `email_unsubscribe_by_token` | `20261222162219_kamp_mails_og_fulde_kampe.sql` | — | — |
| `enforce_max_players` | `00000000000000_baseline_schema.sql` | — | — |
| `enroll_growth_campaign` | `00000000000000_baseline_schema.sql` | `security_hardening_match_writes_and_admin_pin.sql` | 1 |
| `ensure_email_unsub_token` | `20260922223016_email_unsubscribe_tokens.sql` | — | — |
| `expected_americano_match_count` | `00000000000000_baseline_schema.sql` | `americano_expected_match_count_v2.sql` | — |
| `expected_americano_match_count_legacy` | `00000000000000_baseline_schema.sql` | `americano_expected_match_count_v2.sql` | — |
| `expire_abandoned_in_progress_matches` | `20261225220856_uafgjort_og_tid.sql` | `uafgjort_og_tid.sql` | 3 |
| `expire_stale_play_intents` | `20261225145714_notifikationer_sendes_af_databasen.sql` | `push_outbox.sql` | 1 |
| `expire_unstarted_matches` | `20261222193001_start_kamp_og_faa_mails.sql` | `start_kamp_og_faa_mails.sql` | 1 |
| `expire_unstarted_matches_notify` | `20261222193001_start_kamp_og_faa_mails.sql` | `start_kamp_og_faa_mails.sql` | — |
| `fetch_match_message_counts` | `00000000000000_baseline_schema.sql` | `fetch_match_message_counts_participants_only.sql`<br>`fetch_match_message_counts_rpc.sql` | — |
| `format_padel_level` | `00000000000000_baseline_schema.sql` | `canonical_app_region_notify_fix.sql` | — |
| `get_discovery_digest_candidates` | `20260923213710_discovery_daily_digest.sql` | `discovery_daily_digest.sql` | — |
| `get_due_match_emails` | `20261225153034_mail_ved_kampforslag_og_anmodning.sql` | `mail_ved_kampforslag_og_anmodning.sql` | 3 |
| `get_due_reactivation_nudges` | `20260924173215_reactivation_only_when_new.sql` | `reactivation_only_when_new.sql` | 1 |
| `get_due_reminders` | `20261225230748_saet_for_saet.sql` | `saet_for_saet.sql` | 4 |
| `get_growth_campaign_public` | `00000000000000_baseline_schema.sql` | `growth_campaign_admin_draw.sql` | 1 |
| `get_my_growth_campaign_status` | `00000000000000_baseline_schema.sql` | `growth_campaign_admin_draw.sql` | 1 |
| `get_winback_candidates` | `20260924171252_winback_candidates.sql` | `winback_candidates.sql` | — |
| `glicko2_shadow_update_one` | `00000000000000_baseline_schema.sql` | `elo_v2_glicko2_shadow.sql` | — |
| `guard_americano_complete_transition` | `20261224134055_americano_gaar_ikke_i_staa.sql` | `americano_gaar_ikke_i_staa.sql` | 4 |
| `guard_americano_participant_insert` | `20261224134055_americano_gaar_ikke_i_staa.sql` | `americano_gaar_ikke_i_staa.sql` | 2 |
| `guard_league_matches_client_update` | `20261222195319_gennemgang_dec2026_snydesikring.sql` | `gennemgang_dec2026_snydesikring.sql` | — |
| `guard_league_team_signup` | `20261224161741_liga_og_2v2_gaar_ikke_i_staa.sql` | `liga_og_2v2_gaar_ikke_i_staa.sql` | — |
| `guard_league_teams_client_update` | `20261222195319_gennemgang_dec2026_snydesikring.sql` | `gennemgang_dec2026_snydesikring.sql` | — |
| `guard_match_result_confirmation` | `00000000000000_baseline_schema.sql` | — | 3 |
| `guard_match_result_insert` | `20261224161741_liga_og_2v2_gaar_ikke_i_staa.sql` | `liga_og_2v2_gaar_ikke_i_staa.sql` | 1 |
| `guard_matches_client_update` | `20261225230748_saet_for_saet.sql` | `saet_for_saet.sql` | 3 |
| `handle_new_user` | `00000000000000_baseline_schema.sql` | — | — |
| `has_admin_role` | `00000000000000_baseline_schema.sql` | `_p3a.sql`<br>`add_admin_role.sql`<br>`admin_security_phase3.sql`<br>`admin_security_phase3_deploy.sql` | — |
| `has_valid_match_result_confirmation` | `00000000000000_baseline_schema.sql` | `_p3b.sql`<br>`admin_security_phase3_deploy.sql`<br>`admin_security_phase3_rpc.sql`<br>`security_hardening_phase2.sql` | 2 |
| `haversine_km` | `00000000000000_baseline_schema.sql` | `reactivation_nudges.sql` | — |
| `is_admin` | `00000000000000_baseline_schema.sql` | `_p3a.sql`<br>`admin_security_phase3.sql`<br>`admin_security_phase3_deploy.sql` | 1 |
| `is_banned` | `00000000000000_baseline_schema.sql` | `admin_ban_feature.sql` | — |
| `is_league_participant` | `00000000000000_baseline_schema.sql` | `league_team_chat.sql` | — |
| `is_user_admin_verified` | `00000000000000_baseline_schema.sql` | `security_hardening_phase2.sql` | — |
| `join_match` | `00000000000000_baseline_schema.sql` | — | — |
| `join_open_match` | `20261223232050_afbud_ventelister_og_lukkede_kampe.sql` | `afbud_ventelister_og_lukkede_kampe.sql` | 3 |
| `kampe_unread_badge_count` | `00000000000000_baseline_schema.sql` | `kampe_unread_badge_count.sql` | — |
| `kick_player_from_match` | `20261224000525_kampchat_i_beskeder_og_faerre_mails.sql` | `kampchat_i_beskeder_og_faerre_mails.sql` | 3 |
| `league_team_messages_set_league_id` | `00000000000000_baseline_schema.sql` | `league_team_chat.sql` | — |
| `leave_match` | `20261223232050_afbud_ventelister_og_lukkede_kampe.sql` | `afbud_ventelister_og_lukkede_kampe.sql` | 2 |
| `list_dm_conversation_summaries` | `00000000000000_baseline_schema.sql` | `dm_chat_enhancements.sql` | 2 |
| `list_pending_match_proposals` | `00000000000000_baseline_schema.sql` | `play_intent_pool.sql` | — |
| `log_app_return` | `20260924171250_app_return_tracking.sql` | `app_return_tracking.sql` | — |
| `makker_feed_is_active` | `20260922214627_makker_seeking_stays_on_until_turned_off.sql` | — | 2 |
| `makker_filter_availability_overlap` | `00000000000000_baseline_schema.sql` | `makker_availability_flexible.sql`<br>`makker_filter_v2.sql` | — |
| `makker_filter_court_side_ok` | `00000000000000_baseline_schema.sql` | `makker_filter_v2.sql` | — |
| `makker_filter_intent_compat_score` | `00000000000000_baseline_schema.sql` | `makker_filter_v2.sql` | — |
| `makker_filter_intent_ok` | `00000000000000_baseline_schema.sql` | `makker_filter_v2.sql` | — |
| `makker_filter_level_bounds` | `20260924073235_makker_filter_custom_level.sql` | `makker_filter_custom_level.sql` | 1 |
| `makker_filter_normalize_intent` | `00000000000000_baseline_schema.sql` | `makker_filter_v2.sql` | — |
| `makker_filter_normalize_side` | `00000000000000_baseline_schema.sql` | `makker_filter_v2.sql` | — |
| `makker_filter_partner_court_side_ok` | `00000000000000_baseline_schema.sql` | `makker_partner_court_side.sql` | — |
| `makker_filter_play_style_ok` | `00000000000000_baseline_schema.sql` | `makker_filter_v2.sql` | — |
| `makker_filter_resolve_partner_court_side` | `00000000000000_baseline_schema.sql` | `makker_partner_court_side.sql` | — |
| `mark_match_not_played` | `20261225230748_saet_for_saet.sql` | `saet_for_saet.sql` | 1 |
| `match_end_at` | `20261222162219_kamp_mails_og_fulde_kampe.sql` | — | — |
| `match_filter_level_window_from_prefs` | `00000000000000_baseline_schema.sql` | `match_filter_niveau.sql` | — |
| `match_filter_prefs_level` | `00000000000000_baseline_schema.sql` | `match_filter_niveau.sql` | — |
| `match_fits_watcher_level` | `20260924085756_match_notify_follows_level.sql` | `match_notify_follows_level.sql` | — |
| `match_level_bounds` | `20260924085756_match_notify_follows_level.sql` | `match_notify_follows_level.sql` | — |
| `match_players_fill_court_side` | `00000000000000_baseline_schema.sql` | `match_player_court_side.sql`<br>`match_player_court_side_join_fix.sql` | — |
| `match_players_free_court_side` | `00000000000000_baseline_schema.sql` | `match_player_court_side.sql`<br>`match_player_court_side_join_fix.sql` | — |
| `match_results_settle_guest_opponents` | `20261222163559_gaest_paa_kamp.sql` | — | — |
| `match_start_at` | `20261222162219_kamp_mails_og_fulde_kampe.sql` | — | — |
| `match_watcher_region` | `20260924112052_match_notify_uses_filter_region.sql` | `match_notify_uses_filter_region.sql` | — |
| `messages_enforce_dm_block` | `00000000000000_baseline_schema.sql` | `user_blocks_and_reports.sql` | — |
| `messages_guard_client_update` | `20260924215817_security_audit_sep2026.sql` | `security_audit_sep2026.sql` | — |
| `my_group_chats` | `20261224000525_kampchat_i_beskeder_og_faerre_mails.sql` | `kampchat_i_beskeder_og_faerre_mails.sql` | 1 |
| `notifications_dispatch_match_proposal` | `00000000000000_baseline_schema.sql` | — | — |
| `notifications_reset_emailed_at` | `20261222163559_gaest_paa_kamp.sql` | — | — |
| `notify_auto_confirmed_match_result` | `20261222163559_gaest_paa_kamp.sql` | — | — |
| `notify_creator_join_request` | `00000000000000_baseline_schema.sql` | — | 1 |
| `notify_distance_km` | `20261007183210_notify_within_50km.sql` | `notify_within_50km.sql` | — |
| `notify_elo_changes_for_match` | `00000000000000_baseline_schema.sql` | — | — |
| `notify_league_invite` | `00000000000000_baseline_schema.sql` | — | 1 |
| `notify_league_invite_accepted` | `00000000000000_baseline_schema.sql` | — | 1 |
| `notify_league_invite_declined` | `00000000000000_baseline_schema.sql` | — | — |
| `notify_makker_watchers` | `20261223212049_ulaeste_beskeder_gaelder_en_uge.sql` | `ulaeste_beskeder_gaelder_en_uge.sql` | 6 |
| `notify_match_creator_on_join` | `20260923162656_match_join_notification_grouped.sql` | `match_join_notification_grouped.sql` | 3 |
| `notify_match_watchers` | `20261223212049_ulaeste_beskeder_gaelder_en_uge.sql` | `ulaeste_beskeder_gaelder_en_uge.sql` | 10 |
| `notify_within_reach` | `20261007183210_notify_within_50km.sql` | `notify_within_50km.sql` | — |
| `padel_elo_to_level` | `00000000000000_baseline_schema.sql` | `match_filter_niveau.sql` | — |
| `padel_level_to_elo` | `00000000000000_baseline_schema.sql` | `match_filter_niveau.sql` | — |
| `parse_clock_time` | `00000000000000_baseline_schema.sql` | `play_intent_open_match_notify.sql`<br>`play_intent_pool.sql` | — |
| `play_intent_overlaps_match_time` | `00000000000000_baseline_schema.sql` | `play_intent_pool.sql` | 1 |
| `profiles_canonical_area` | `20261222163734_omraader_og_slet_telefonbrugere.sql` | — | — |
| `protect_elo_fields` | `20261222195319_gennemgang_dec2026_snydesikring.sql` | `gennemgang_dec2026_snydesikring.sql` | 7 |
| `public_americano_preview` | `20260925100420_americano_edit_details.sql` | `americano_edit_details.sql` | 1 |
| `public_match_preview` | `00000000000000_baseline_schema.sql` | `public_share_pages.sql` | — |
| `public_platform_stats` | `00000000000000_baseline_schema.sql` | `public_platform_stats_rpc.sql` | — |
| `public_upcoming_americano_events` | `00000000000000_baseline_schema.sql` | `_alle_fixes.sql` | 1 |
| `push_outbox_kick` | `20261225145714_notifikationer_sendes_af_databasen.sql` | `push_outbox.sql` | — |
| `push_outbox_tick` | `20261225145714_notifikationer_sendes_af_databasen.sql` | `push_outbox.sql` | — |
| `recalc_americano_elo_from_history` | `00000000000000_baseline_schema.sql` | `_p3b.sql`<br>`admin_correct_americano_and_recalc_elo.sql`<br>`admin_security_phase3_deploy.sql` | — |
| `recalc_americano_profile_stats` | `20261224134055_americano_gaar_ikke_i_staa.sql` | `americano_gaar_ikke_i_staa.sql` | 4 |
| `recalc_profile_stats_from_elo_history` | `20261222205236_elo_fast_startvaerdi_og_dansk_dato.sql` | `elo_fast_startvaerdi_og_dansk_dato.sql` | 5 |
| `record_consent_from_metadata` | `20260923112121_consent_log_records_signup_acceptance.sql` | — | — |
| `release_email_send_slot` | `20260922224600_release_email_send_slot.sql` | — | — |
| `remove_match_guest` | `20261222163559_gaest_paa_kamp.sql` | — | — |
| `report_americano_match_score` | `20261224134055_americano_gaar_ikke_i_staa.sql` | `americano_gaar_ikke_i_staa.sql` | 1 |
| `report_league_match` | `20261224161741_liga_og_2v2_gaar_ikke_i_staa.sql` | `liga_og_2v2_gaar_ikke_i_staa.sql` | — |
| `report_user` | `00000000000000_baseline_schema.sql` | — | 3 |
| `respond_to_match_proposal` | `20261225145714_notifikationer_sendes_af_databasen.sql` | `push_outbox.sql` | 1 |
| `save_match_set` | `20261225230748_saet_for_saet.sql` | `saet_for_saet.sql` | — |
| `save_push_subscription` | `20261225145714_notifikationer_sendes_af_databasen.sql` | `push_outbox.sql` | — |
| `send_test_push` | `20261225145714_notifikationer_sendes_af_databasen.sql` | `push_outbox.sql` | — |
| `set_dm_message_reaction` | `00000000000000_baseline_schema.sql` | `dm_chat_enhancements.sql` | — |
| `set_league_team_message_reaction` | `00000000000000_baseline_schema.sql` | `dm_chat_enhancements.sql` | — |
| `set_match_player_court_side` | `20261222163559_gaest_paa_kamp.sql` | — | 2 |
| `set_match_player_team` | `00000000000000_baseline_schema.sql` | `match_player_court_side.sql`<br>`set_match_player_team_rpc.sql` | 1 |
| `start_americano_tournament` | `20261224134055_americano_gaar_ikke_i_staa.sql` | `americano_gaar_ikke_i_staa.sql` | — |
| `start_full_match` | `20261222193001_start_kamp_og_faa_mails.sql` | `start_kamp_og_faa_mails.sql` | — |
| `start_league` | `20261224161741_liga_og_2v2_gaar_ikke_i_staa.sql` | `liga_og_2v2_gaar_ikke_i_staa.sql` | — |
| `stop_americano_player` | `20261224134055_americano_gaar_ikke_i_staa.sql` | `americano_gaar_ikke_i_staa.sql` | — |
| `submit_result_error_report` | `00000000000000_baseline_schema.sql` | `feature_result_error_reports.sql` | — |
| `tidy_old_notifications` | `20261225145714_notifikationer_sendes_af_databasen.sql` | `push_outbox.sql` | — |
| `trg_americano_elo_history_sync_profile` | `00000000000000_baseline_schema.sql` | `admin_adjust_americano_elo.sql`<br>`americano_elo_history_sync_profile.sql` | — |
| `trg_americano_match_recalc_stats` | `20261224134055_americano_gaar_ikke_i_staa.sql` | `americano_gaar_ikke_i_staa.sql` | 2 |
| `trg_americano_next_round` | `20261224134055_americano_gaar_ikke_i_staa.sql` | `americano_gaar_ikke_i_staa.sql` | — |
| `trg_elo_history_auto_flag_match` | `00000000000000_baseline_schema.sql` | `elo_guardrails_admin_flags.sql` | — |
| `trg_elo_history_sync_profile` | `00000000000000_baseline_schema.sql` | `_alle_fixes.sql`<br>`sync_profiles_from_elo_history.sql` | — |
| `trg_league_next_round` | `20261224161741_liga_og_2v2_gaar_ikke_i_staa.sql` | `liga_og_2v2_gaar_ikke_i_staa.sql` | — |
| `trg_match_result_rejected` | `20261224161741_liga_og_2v2_gaar_ikke_i_staa.sql` | `liga_og_2v2_gaar_ikke_i_staa.sql` | — |
| `trg_notify_americano_player_removed` | `20261225145714_notifikationer_sendes_af_databasen.sql` | `push_outbox.sql` | — |
| `trg_notify_league_team_removed` | `20261225145714_notifikationer_sendes_af_databasen.sql` | `push_outbox.sql` | — |
| `trg_push_outbox_message_added` | `20261225145714_notifikationer_sendes_af_databasen.sql` | `push_outbox.sql` | — |
| `trg_push_outbox_notification_added` | `20261225145714_notifikationer_sendes_af_databasen.sql` | `push_outbox.sql` | — |
| `trg_push_outbox_notification_renewed` | `20261225145714_notifikationer_sendes_af_databasen.sql` | `push_outbox.sql` | — |
| `trg_set_americano_elo_history_engine_meta` | `00000000000000_baseline_schema.sql` | `elo_guardrails_admin_flags.sql` | — |
| `trg_set_elo_history_engine_meta` | `00000000000000_baseline_schema.sql` | `elo_guardrails_admin_flags.sql` | — |
| `try_form_match_proposal` | `00000000000000_baseline_schema.sql` | — | 1 |
| `unblock_user` | `00000000000000_baseline_schema.sql` | `user_blocks_and_reports.sql` | — |
| `undo_americano_start` | `20261224134055_americano_gaar_ikke_i_staa.sql` | `americano_gaar_ikke_i_staa.sql` | — |
| `undo_league_start` | `20261224161741_liga_og_2v2_gaar_ikke_i_staa.sql` | `liga_og_2v2_gaar_ikke_i_staa.sql` | — |
| `undo_match_start` | `20261225230748_saet_for_saet.sql` | `saet_for_saet.sql` | 1 |
| `update_americano_details` | `20261224134055_americano_gaar_ikke_i_staa.sql` | `americano_gaar_ikke_i_staa.sql` | 1 |
| `update_match_details` | `20260925093306_update_match_details.sql` | `update_match_details.sql` | — |
| `user_is_phone_verification_exempt` | `00000000000000_baseline_schema.sql` | `user_phone_verification_exempt_rpc.sql` | — |
| `withdraw_league_team` | `20261224161741_liga_og_2v2_gaar_ikke_i_staa.sql` | `liga_og_2v2_gaar_ikke_i_staa.sql` | — |

## Kun i arkivet

Disse defineres i `supabase/sql/` men af ingen migration. Enten historiske,
eller kørt manuelt uden migrationsfil — i så fald er de ikke dækket af deploy.

| Funktion | Filer |
|---|---|
| `close_americano_without_result` | `americano_uden_resultat.sql` |

## I databasen, men i ingen migration

Oejebliksbillede fra **2026-09-20** (projekt `hzmrsqrerkoftcppfklu`).
Selve listen er et haandholdt oejebliksbillede (`live-only-functions.json`).
Om hullet stadig er aabent afgoeres derimod HER, mod de migrations der findes nu.

**Hullet er lukket.** Alle 49 funktioner oprettes nu af en migration.

De blev lavet i haanden foer historikken begyndte. `00000000000000_baseline_schema.sql`
er dumpet direkte fra produktionen og daekker dem, saa en frisk database bliver
identisk med den koerende - ikke fordi nogen holder to ting i sync.

Listen staar tilbage som optegnelse over hvad der manglede.

| Funktion | Oprettes nu af |
|---|---|
| `_americano_entity_finished_at` | `00000000000000_baseline_schema.sql` |
| `_insert_system_notification` | `00000000000000_baseline_schema.sql` |
| `_league_entity_finished_at` | `00000000000000_baseline_schema.sql` |
| `_result_error_entity_completed_at` | `00000000000000_baseline_schema.sql` |
| `_rpc_rate_limit_or_raise` | `00000000000000_baseline_schema.sql` |
| `_skip_duplicate_entity_notification` | `00000000000000_baseline_schema.sql` |
| `_skip_duplicate_match_notification` | `00000000000000_baseline_schema.sql` |
| `admin_correct_americano_tournament` | `00000000000000_baseline_schema.sql` |
| `admin_correct_league_match` | `20261224161741_liga_og_2v2_gaar_ikke_i_staa.sql` |
| `admin_correct_match_result_and_recalc_elo` | `20261225220856_uafgjort_og_tid.sql` |
| `admin_delete_user` | `20261224094844_slettet_spiller_admin_og_ledig_plads.sql` |
| `admin_get_dm_messages_between` | `00000000000000_baseline_schema.sql` |
| `admin_list_admin_ids` | `00000000000000_baseline_schema.sql` |
| `admin_open_result_error_reports_count` | `00000000000000_baseline_schema.sql` |
| `admin_open_user_reports_count` | `00000000000000_baseline_schema.sql` |
| `apply_americano_elo_for_tournament` | `20261224134055_americano_gaar_ikke_i_staa.sql` |
| `apply_elo_for_match` | `00000000000000_baseline_schema.sql` |
| `apply_elo_for_match_core` | `20261225220856_uafgjort_og_tid.sql` |
| `apply_elo_for_match_system` | `00000000000000_baseline_schema.sql` |
| `apply_glicko2_shadow_for_match` | `20261225220856_uafgjort_og_tid.sql` |
| `archive_profile_before_delete` | `20261002205748_gdpr_deleted_player_minimal.sql` |
| `block_user` | `00000000000000_baseline_schema.sql` |
| `check_rate_limit` | `00000000000000_baseline_schema.sql` |
| `complete_americano_tournament` | `20261224134055_americano_gaar_ikke_i_staa.sql` |
| `create_rating_admin_flag` | `00000000000000_baseline_schema.sql` |
| `detect_and_flag_suspicious_2v2_match` | `00000000000000_baseline_schema.sql` |
| `dm_users_blocked` | `00000000000000_baseline_schema.sql` |
| `enforce_max_players` | `00000000000000_baseline_schema.sql` |
| `glicko2_shadow_update_one` | `00000000000000_baseline_schema.sql` |
| `guard_match_result_confirmation` | `00000000000000_baseline_schema.sql` |
| `handle_new_user` | `00000000000000_baseline_schema.sql` |
| `is_banned` | `00000000000000_baseline_schema.sql` |
| `is_user_admin_verified` | `00000000000000_baseline_schema.sql` |
| `join_match` | `00000000000000_baseline_schema.sql` |
| `messages_enforce_dm_block` | `00000000000000_baseline_schema.sql` |
| `notify_auto_confirmed_match_result` | `20261222163559_gaest_paa_kamp.sql` |
| `notify_elo_changes_for_match` | `00000000000000_baseline_schema.sql` |
| `public_platform_stats` | `00000000000000_baseline_schema.sql` |
| `public_upcoming_americano_events` | `00000000000000_baseline_schema.sql` |
| `recalc_americano_elo_from_history` | `00000000000000_baseline_schema.sql` |
| `recalc_americano_profile_stats` | `20261224134055_americano_gaar_ikke_i_staa.sql` |
| `recalc_profile_stats_from_elo_history` | `20261222205236_elo_fast_startvaerdi_og_dansk_dato.sql` |
| `submit_result_error_report` | `00000000000000_baseline_schema.sql` |
| `trg_americano_match_recalc_stats` | `20261224134055_americano_gaar_ikke_i_staa.sql` |
| `trg_elo_history_auto_flag_match` | `00000000000000_baseline_schema.sql` |
| `trg_elo_history_sync_profile` | `00000000000000_baseline_schema.sql` |
| `trg_set_americano_elo_history_engine_meta` | `00000000000000_baseline_schema.sql` |
| `trg_set_elo_history_engine_meta` | `00000000000000_baseline_schema.sql` |
| `unblock_user` | `00000000000000_baseline_schema.sql` |

