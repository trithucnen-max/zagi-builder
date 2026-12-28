# Database Schema

> Single-file SQLite persistence (`better-sqlite3`, WAL mode) managed by `DatabaseService.getInstance()` in `src/services/database/DatabaseService.ts` plus modular repositories (e.g. `PhoneScanRepository`).

## Core Tables
- **Accounts & Messaging:** `accounts`, `messages`, `contacts`, `friends`, `links`, `pinned_messages`, `starred_messages`, `friend_requests`, `message_transcripts`, `zalo_plain_id_map`
- **Multi-Channel Specific:** `telegram_peers`, `telegram_group_admins`, `telegram_update_state`, `telegram_channel_pts`, `fb_accounts`, `fb_threads`, `fb_messages`, `fb_crm_contacts`
- **CRM & Campaigns:** `crm_tags`, `crm_contact_tags`, `crm_notes`, `crm_campaigns`, `crm_campaign_contacts`, `crm_send_log`
- **Phone Scan (Multi-Channel Schema — `PhoneScanRepository.ts`):**
  - `migrateLegacySchema()` automatically adds missing columns (`channel`, `contact_uid`, `contact_name`, `contact_avatar`) when upgrading from Zagi v3 `zagi-tool.db`.
  - `phone_scan_batches`: `id, channel, name, assigned_account_id, auto_tag_ids, daily_limit, hourly_limit, priority, status, pause_reason, paused_until, queued_at, scheduled_time, skip_crm_existing, auto_workflow_id, update_zalo_alias, total_count, scanned_count, found_count, not_found_count, error_count, duplicate_count, completed_at, created_at`
  - `phone_scan_items`: `id, batch_id, channel, phone, phone_normalized, status, contact_uid, contact_name, contact_avatar, real_name, full_name_raw, error_msg, scanned_by_account_id, scanned_at, created_at` (indexed on `(batch_id, status)` and `(scanned_by_account_id, scanned_at)`)
  - `phone_scan_account_state`: `account_id (PK), bulk_mode ('bulk'|'single'), bulk_switched_at, pause_reason, paused_until, scan_daily_limit, scan_hourly_limit, updated_at`
- **Conversation Helpers:** `local_quick_messages`, `local_pinned_conversations`, `local_labels` (supports global `page_ids = ''` and orphan label visibility, case-insensitive deduplication, and cleanup on account deletion), `local_label_threads`, `app_settings`
- **Automation, AI, Plugins & MCP:** `workflows`, `workflow_run_logs`, `ai_assistants`, `ai_assistant_files`, `ai_usage_logs`, `plugins`, `mcp_connections`, `api_keys`, `webhook_subscriptions`, `webhook_deliveries`
- **ERP & Infra:** `erp_projects`, `erp_tasks`, `erp_notes`, `erp_calendar_events`, `erp_attendance`, `integrations`, `shipping_orders`, `proxies`

## Extended CRM Contact Fields (`contacts`)
- `crm_nickname`, `real_name`, `original_name`, `custom_salutation`, `gender`, `birthday`, `info_refreshed_at`
- Vietnamese smart salutation rules (`{salutation}` → `{tu_xung}`) live in `app_settings` (key `salutation_rules_json`).

## Testing SQLite in Jest
- Because `better-sqlite3` is compiled for Electron's Node ABI, Jest tests use Node's built-in `node:sqlite` (`DatabaseSync(':memory:')`) via repository adapter interfaces (see `PhoneScanDbAdapter` in `src/__tests__/phoneScan.test.ts`).
