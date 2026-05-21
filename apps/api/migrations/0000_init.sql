CREATE TABLE `users` (
  `id` text PRIMARY KEY NOT NULL,
  `display_name` text NOT NULL,
  `avatar_url` text,
  `default_locale` text DEFAULT 'zh-TW' NOT NULL,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL
);
--> statement-breakpoint
CREATE TABLE `line_identities` (
  `id` text PRIMARY KEY NOT NULL,
  `user_id` text NOT NULL,
  `line_user_id` text NOT NULL,
  `channel` text NOT NULL,
  `raw_profile_json` text,
  `linked_at` integer NOT NULL,
  FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uniq_line_user_channel` ON `line_identities` (`line_user_id`,`channel`);
--> statement-breakpoint
CREATE INDEX `idx_line_identities_user` ON `line_identities` (`user_id`);
--> statement-breakpoint
CREATE INDEX `idx_line_identities_lineid` ON `line_identities` (`line_user_id`);
--> statement-breakpoint
CREATE TABLE `ledgers` (
  `id` text PRIMARY KEY NOT NULL,
  `name` text NOT NULL,
  `book_currency` text NOT NULL,
  `rate_source` text DEFAULT 'ecb' NOT NULL,
  `created_by` text NOT NULL,
  `version` integer DEFAULT 0 NOT NULL,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL,
  `deleted_at` integer,
  FOREIGN KEY (`created_by`) REFERENCES `users`(`id`)
);
--> statement-breakpoint
CREATE INDEX `idx_ledgers_creator` ON `ledgers` (`created_by`);
--> statement-breakpoint
CREATE TABLE `ledger_members` (
  `id` text PRIMARY KEY NOT NULL,
  `ledger_id` text NOT NULL,
  `user_id` text,
  `display_name` text NOT NULL,
  `role` text DEFAULT 'member' NOT NULL,
  `joined_at` integer NOT NULL,
  `removed_at` integer,
  FOREIGN KEY (`ledger_id`) REFERENCES `ledgers`(`id`) ON DELETE cascade,
  FOREIGN KEY (`user_id`) REFERENCES `users`(`id`)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uniq_ledger_user` ON `ledger_members` (`ledger_id`,`user_id`);
--> statement-breakpoint
CREATE INDEX `idx_members_ledger` ON `ledger_members` (`ledger_id`);
--> statement-breakpoint
CREATE TABLE `currencies_in_ledger` (
  `ledger_id` text NOT NULL,
  `currency` text NOT NULL,
  `added_at` integer NOT NULL,
  PRIMARY KEY (`ledger_id`, `currency`),
  FOREIGN KEY (`ledger_id`) REFERENCES `ledgers`(`id`) ON DELETE cascade
);
--> statement-breakpoint
CREATE TABLE `exchange_rates` (
  `id` text PRIMARY KEY NOT NULL,
  `ledger_id` text,
  `source` text NOT NULL,
  `base_currency` text NOT NULL,
  `quote_currency` text NOT NULL,
  `rate` real NOT NULL,
  `rate_date` text NOT NULL,
  `fetched_at` integer NOT NULL,
  FOREIGN KEY (`ledger_id`) REFERENCES `ledgers`(`id`) ON DELETE cascade
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uniq_exchange_rate` ON `exchange_rates` (`ledger_id`,`source`,`base_currency`,`quote_currency`,`rate_date`);
--> statement-breakpoint
CREATE INDEX `idx_rates_lookup` ON `exchange_rates` (`base_currency`,`quote_currency`,`rate_date`,`source`);
--> statement-breakpoint
CREATE TABLE `receipt_uploads` (
  `id` text PRIMARY KEY NOT NULL,
  `ledger_id` text,
  `uploaded_by` text NOT NULL,
  `r2_key` text NOT NULL,
  `content_type` text NOT NULL,
  `byte_size` integer NOT NULL,
  `status` text DEFAULT 'pending' NOT NULL,
  `parsed_json` text,
  `parse_error` text,
  `expires_at` integer NOT NULL,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL,
  FOREIGN KEY (`ledger_id`) REFERENCES `ledgers`(`id`) ON DELETE cascade,
  FOREIGN KEY (`uploaded_by`) REFERENCES `users`(`id`)
);
--> statement-breakpoint
CREATE INDEX `idx_receipts_ledger` ON `receipt_uploads` (`ledger_id`);
--> statement-breakpoint
CREATE INDEX `idx_receipts_user_status` ON `receipt_uploads` (`uploaded_by`,`status`);
--> statement-breakpoint
CREATE TABLE `expenses` (
  `id` text PRIMARY KEY NOT NULL,
  `ledger_id` text NOT NULL,
  `paid_by` text NOT NULL,
  `amount` integer NOT NULL,
  `currency` text NOT NULL,
  `amount_in_book` integer NOT NULL,
  `rate_used` real NOT NULL,
  `rate_source_used` text NOT NULL,
  `rate_date_used` text NOT NULL,
  `category` text,
  `note` text,
  `spent_at` integer NOT NULL,
  `receipt_upload_id` text,
  `split_method` text NOT NULL,
  `created_by` text NOT NULL,
  `created_at` integer NOT NULL,
  `updated_at` integer NOT NULL,
  `deleted_at` integer,
  FOREIGN KEY (`ledger_id`) REFERENCES `ledgers`(`id`) ON DELETE cascade,
  FOREIGN KEY (`paid_by`) REFERENCES `ledger_members`(`id`),
  FOREIGN KEY (`receipt_upload_id`) REFERENCES `receipt_uploads`(`id`),
  FOREIGN KEY (`created_by`) REFERENCES `users`(`id`)
);
--> statement-breakpoint
CREATE INDEX `idx_expenses_ledger_time` ON `expenses` (`ledger_id`,`spent_at`);
--> statement-breakpoint
CREATE INDEX `idx_expenses_payer` ON `expenses` (`paid_by`);
--> statement-breakpoint
CREATE TABLE `expense_shares` (
  `id` text PRIMARY KEY NOT NULL,
  `expense_id` text NOT NULL,
  `member_id` text NOT NULL,
  `share_amount` integer NOT NULL,
  `share_weight` real,
  FOREIGN KEY (`expense_id`) REFERENCES `expenses`(`id`) ON DELETE cascade,
  FOREIGN KEY (`member_id`) REFERENCES `ledger_members`(`id`)
);
--> statement-breakpoint
CREATE UNIQUE INDEX `uniq_expense_member` ON `expense_shares` (`expense_id`,`member_id`);
--> statement-breakpoint
CREATE INDEX `idx_shares_member` ON `expense_shares` (`member_id`);
--> statement-breakpoint
CREATE TABLE `settlements` (
  `id` text PRIMARY KEY NOT NULL,
  `ledger_id` text NOT NULL,
  `from_member` text NOT NULL,
  `to_member` text NOT NULL,
  `amount` integer NOT NULL,
  `currency` text NOT NULL,
  `amount_in_book` integer NOT NULL,
  `rate_used` real NOT NULL,
  `note` text,
  `settled_at` integer NOT NULL,
  `created_by` text NOT NULL,
  `created_at` integer NOT NULL,
  `deleted_at` integer,
  FOREIGN KEY (`ledger_id`) REFERENCES `ledgers`(`id`) ON DELETE cascade,
  FOREIGN KEY (`from_member`) REFERENCES `ledger_members`(`id`),
  FOREIGN KEY (`to_member`) REFERENCES `ledger_members`(`id`),
  FOREIGN KEY (`created_by`) REFERENCES `users`(`id`)
);
--> statement-breakpoint
CREATE INDEX `idx_settlements_ledger` ON `settlements` (`ledger_id`,`settled_at`);
--> statement-breakpoint
CREATE TABLE `debt_edges` (
  `id` text PRIMARY KEY NOT NULL,
  `ledger_id` text NOT NULL,
  `from_member` text NOT NULL,
  `to_member` text NOT NULL,
  `amount_in_book` integer NOT NULL,
  `computed_at` integer NOT NULL,
  `ledger_version` integer NOT NULL,
  FOREIGN KEY (`ledger_id`) REFERENCES `ledgers`(`id`) ON DELETE cascade,
  FOREIGN KEY (`from_member`) REFERENCES `ledger_members`(`id`),
  FOREIGN KEY (`to_member`) REFERENCES `ledger_members`(`id`)
);
--> statement-breakpoint
CREATE INDEX `idx_debt_edges_ledger` ON `debt_edges` (`ledger_id`,`ledger_version`);
--> statement-breakpoint
CREATE TABLE `audit_events` (
  `id` text PRIMARY KEY NOT NULL,
  `ledger_id` text NOT NULL,
  `actor_user_id` text,
  `actor_channel` text NOT NULL,
  `entity_type` text NOT NULL,
  `entity_id` text NOT NULL,
  `action` text NOT NULL,
  `before_json` text,
  `after_json` text,
  `ledger_version` integer NOT NULL,
  `created_at` integer NOT NULL,
  FOREIGN KEY (`ledger_id`) REFERENCES `ledgers`(`id`),
  FOREIGN KEY (`actor_user_id`) REFERENCES `users`(`id`)
);
--> statement-breakpoint
CREATE INDEX `idx_audit_ledger_time` ON `audit_events` (`ledger_id`,`created_at`);
--> statement-breakpoint
CREATE INDEX `idx_audit_entity` ON `audit_events` (`entity_type`,`entity_id`);
--> statement-breakpoint
CREATE TABLE `sessions` (
  `id` text PRIMARY KEY NOT NULL,
  `user_id` text NOT NULL,
  `channel` text NOT NULL,
  `user_agent` text,
  `expires_at` integer NOT NULL,
  `created_at` integer NOT NULL,
  `revoked_at` integer,
  FOREIGN KEY (`user_id`) REFERENCES `users`(`id`) ON DELETE cascade
);
--> statement-breakpoint
CREATE INDEX `idx_sessions_user` ON `sessions` (`user_id`);
--> statement-breakpoint
CREATE TABLE `bot_user_state` (
  `line_user_id` text PRIMARY KEY NOT NULL,
  `current_ledger_id` text,
  `updated_at` integer NOT NULL,
  FOREIGN KEY (`current_ledger_id`) REFERENCES `ledgers`(`id`) ON DELETE set null
);
--> statement-breakpoint
CREATE TABLE `idempotency_keys` (
  `key` text PRIMARY KEY NOT NULL,
  `user_id` text NOT NULL,
  `method` text NOT NULL,
  `path` text NOT NULL,
  `status_code` integer NOT NULL,
  `response_json` text NOT NULL,
  `created_at` integer NOT NULL,
  `expires_at` integer NOT NULL
);
--> statement-breakpoint
CREATE INDEX `idx_idem_expiry` ON `idempotency_keys` (`expires_at`);
