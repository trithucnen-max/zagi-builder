# Database Schema

> Single-file SQLite persistence (`better-sqlite3`) managed by `DatabaseService.getInstance()` in `src/services/database/DatabaseService.ts`.

## Core Tables
- **Accounts & Messaging:** `accounts`, `messages`, `contacts`, `friends`, `links`, `pinned_messages`, `starred_messages`, `friend_requests`, `message_transcripts`
- **Multi-Channel Specific:** `telegram_peers`, `telegram_group_admins`, `telegram_update_state`, `telegram_channel_pts`, `fb_accounts`, `fb_threads`, `fb_messages`, `fb_crm_contacts`
- **CRM & Campaigns:** `crm_tags`, `crm_contact_tags`, `crm_notes`, `crm_campaigns`, `crm_campaign_contacts`, `crm_send_log`
- **Conversation Helpers:** `local_quick_messages`, `local_pinned_conversations`, `local_labels`, `local_label_threads`, `app_settings`
- **Automation & AI:** `workflows`, `workflow_run_logs`, `ai_assistants`, `ai_assistant_files`, `ai_conversations`, `ai_conversation_messages`
- **ERP & Infra:** `erp_projects` (+ tasks/notes/hrm/calendar), `integrations`, `shipping_orders`, `proxies`

## `contacts` Table (Key Target for Zagi CRM Fields)
Current base columns in Deplao `v26.12.6`:
`id, owner_zalo_id, contact_id, display_name, avatar_url, phone, is_friend, contact_type, unread_count, last_message, last_message_time`

### Safe Migration Strategy for Zagi
Use idempotent `ALTER TABLE contacts ADD COLUMN ...` guards (checking `PRAGMA table_info(contacts)`) for:
- `crm_nickname TEXT DEFAULT ''` (Biệt danh CRM)
- `real_name TEXT DEFAULT ''` (Tên thật)
- `original_name TEXT DEFAULT ''` (Họ tên gốc)
- `custom_salutation TEXT DEFAULT ''` (Xưng hô tùy chỉnh)
- `gender TEXT DEFAULT ''` (Giới tính)
- `birthday TEXT DEFAULT ''` (Sinh nhật)
And store Vietnamese salutation rules (`{salutation}` → `{tu_xung}`) in `app_settings` (key `salutation_rules_json`) so zero extra migration risk occurs.
