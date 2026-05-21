import {
  index,
  integer,
  primaryKey,
  real,
  sqliteTable,
  text,
  uniqueIndex,
} from 'drizzle-orm/sqlite-core';

export const users = sqliteTable('users', {
  id: text('id').primaryKey(),
  displayName: text('display_name').notNull(),
  avatarUrl: text('avatar_url'),
  defaultLocale: text('default_locale').notNull().default('zh-TW'),
  createdAt: integer('created_at').notNull(),
  updatedAt: integer('updated_at').notNull(),
});

export const lineIdentities = sqliteTable(
  'line_identities',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    lineUserId: text('line_user_id').notNull(),
    channel: text('channel', { enum: ['login', 'liff', 'bot'] }).notNull(),
    rawProfileJson: text('raw_profile_json'),
    linkedAt: integer('linked_at').notNull(),
  },
  (t) => ({
    uniqLineChannel: uniqueIndex('uniq_line_user_channel').on(t.lineUserId, t.channel),
    idxUser: index('idx_line_identities_user').on(t.userId),
    idxLineId: index('idx_line_identities_lineid').on(t.lineUserId),
  }),
);

export const ledgers = sqliteTable(
  'ledgers',
  {
    id: text('id').primaryKey(),
    name: text('name').notNull(),
    bookCurrency: text('book_currency').notNull(),
    rateSource: text('rate_source', {
      enum: ['manual', 'ecb', 'visa', 'mastercard', 'jcb'],
    })
      .notNull()
      .default('ecb'),
    createdBy: text('created_by')
      .notNull()
      .references(() => users.id),
    version: integer('version').notNull().default(0),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    deletedAt: integer('deleted_at'),
  },
  (t) => ({
    idxCreator: index('idx_ledgers_creator').on(t.createdBy),
  }),
);

export const ledgerMembers = sqliteTable(
  'ledger_members',
  {
    id: text('id').primaryKey(),
    ledgerId: text('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'cascade' }),
    userId: text('user_id').references(() => users.id),
    displayName: text('display_name').notNull(),
    role: text('role', { enum: ['owner', 'member'] })
      .notNull()
      .default('member'),
    joinedAt: integer('joined_at').notNull(),
    removedAt: integer('removed_at'),
  },
  (t) => ({
    uniqLedgerUser: uniqueIndex('uniq_ledger_user').on(t.ledgerId, t.userId),
    idxLedger: index('idx_members_ledger').on(t.ledgerId),
  }),
);

export const currenciesInLedger = sqliteTable(
  'currencies_in_ledger',
  {
    ledgerId: text('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'cascade' }),
    currency: text('currency').notNull(),
    addedAt: integer('added_at').notNull(),
  },
  (t) => ({
    pk: primaryKey({ columns: [t.ledgerId, t.currency] }),
  }),
);

export const exchangeRates = sqliteTable(
  'exchange_rates',
  {
    id: text('id').primaryKey(),
    ledgerId: text('ledger_id').references(() => ledgers.id, { onDelete: 'cascade' }),
    source: text('source', {
      enum: ['manual', 'ecb', 'visa', 'mastercard', 'jcb'],
    }).notNull(),
    baseCurrency: text('base_currency').notNull(),
    quoteCurrency: text('quote_currency').notNull(),
    rate: real('rate').notNull(),
    rateDate: text('rate_date').notNull(),
    fetchedAt: integer('fetched_at').notNull(),
  },
  (t) => ({
    uniqRate: uniqueIndex('uniq_exchange_rate').on(
      t.ledgerId,
      t.source,
      t.baseCurrency,
      t.quoteCurrency,
      t.rateDate,
    ),
    idxLookup: index('idx_rates_lookup').on(
      t.baseCurrency,
      t.quoteCurrency,
      t.rateDate,
      t.source,
    ),
  }),
);

export const receiptUploads = sqliteTable(
  'receipt_uploads',
  {
    id: text('id').primaryKey(),
    ledgerId: text('ledger_id').references(() => ledgers.id, { onDelete: 'cascade' }),
    uploadedBy: text('uploaded_by')
      .notNull()
      .references(() => users.id),
    r2Key: text('r2_key').notNull(),
    contentType: text('content_type').notNull(),
    byteSize: integer('byte_size').notNull(),
    status: text('status', {
      enum: ['pending', 'parsing', 'parsed', 'failed', 'consumed'],
    })
      .notNull()
      .default('pending'),
    parsedJson: text('parsed_json'),
    parseError: text('parse_error'),
    expiresAt: integer('expires_at').notNull(),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
  },
  (t) => ({
    idxLedger: index('idx_receipts_ledger').on(t.ledgerId),
    idxUserStatus: index('idx_receipts_user_status').on(t.uploadedBy, t.status),
  }),
);

export const expenses = sqliteTable(
  'expenses',
  {
    id: text('id').primaryKey(),
    ledgerId: text('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'cascade' }),
    paidBy: text('paid_by')
      .notNull()
      .references(() => ledgerMembers.id),
    amount: integer('amount').notNull(),
    currency: text('currency').notNull(),
    amountInBook: integer('amount_in_book').notNull(),
    rateUsed: real('rate_used').notNull(),
    rateSourceUsed: text('rate_source_used').notNull(),
    rateDateUsed: text('rate_date_used').notNull(),
    category: text('category'),
    note: text('note'),
    spentAt: integer('spent_at').notNull(),
    receiptUploadId: text('receipt_upload_id').references(() => receiptUploads.id),
    splitMethod: text('split_method', {
      enum: ['equal', 'exact', 'percent', 'shares'],
    }).notNull(),
    createdBy: text('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: integer('created_at').notNull(),
    updatedAt: integer('updated_at').notNull(),
    deletedAt: integer('deleted_at'),
  },
  (t) => ({
    idxLedgerTime: index('idx_expenses_ledger_time').on(t.ledgerId, t.spentAt),
    idxPayer: index('idx_expenses_payer').on(t.paidBy),
  }),
);

export const expenseShares = sqliteTable(
  'expense_shares',
  {
    id: text('id').primaryKey(),
    expenseId: text('expense_id')
      .notNull()
      .references(() => expenses.id, { onDelete: 'cascade' }),
    memberId: text('member_id')
      .notNull()
      .references(() => ledgerMembers.id),
    shareAmount: integer('share_amount').notNull(),
    shareWeight: real('share_weight'),
  },
  (t) => ({
    uniqExpenseMember: uniqueIndex('uniq_expense_member').on(t.expenseId, t.memberId),
    idxMember: index('idx_shares_member').on(t.memberId),
  }),
);

export const settlements = sqliteTable(
  'settlements',
  {
    id: text('id').primaryKey(),
    ledgerId: text('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'cascade' }),
    fromMember: text('from_member')
      .notNull()
      .references(() => ledgerMembers.id),
    toMember: text('to_member')
      .notNull()
      .references(() => ledgerMembers.id),
    amount: integer('amount').notNull(),
    currency: text('currency').notNull(),
    amountInBook: integer('amount_in_book').notNull(),
    rateUsed: real('rate_used').notNull(),
    note: text('note'),
    settledAt: integer('settled_at').notNull(),
    createdBy: text('created_by')
      .notNull()
      .references(() => users.id),
    createdAt: integer('created_at').notNull(),
    deletedAt: integer('deleted_at'),
  },
  (t) => ({
    idxLedgerTime: index('idx_settlements_ledger').on(t.ledgerId, t.settledAt),
  }),
);

export const debtEdges = sqliteTable(
  'debt_edges',
  {
    id: text('id').primaryKey(),
    ledgerId: text('ledger_id')
      .notNull()
      .references(() => ledgers.id, { onDelete: 'cascade' }),
    fromMember: text('from_member')
      .notNull()
      .references(() => ledgerMembers.id),
    toMember: text('to_member')
      .notNull()
      .references(() => ledgerMembers.id),
    amountInBook: integer('amount_in_book').notNull(),
    computedAt: integer('computed_at').notNull(),
    ledgerVersion: integer('ledger_version').notNull(),
  },
  (t) => ({
    idxLedgerVersion: index('idx_debt_edges_ledger').on(t.ledgerId, t.ledgerVersion),
  }),
);

export const auditEvents = sqliteTable(
  'audit_events',
  {
    id: text('id').primaryKey(),
    ledgerId: text('ledger_id')
      .notNull()
      .references(() => ledgers.id),
    actorUserId: text('actor_user_id').references(() => users.id),
    actorChannel: text('actor_channel', {
      enum: ['web', 'liff', 'bot', 'system'],
    }).notNull(),
    entityType: text('entity_type').notNull(),
    entityId: text('entity_id').notNull(),
    action: text('action', {
      enum: ['create', 'update', 'delete', 'restore'],
    }).notNull(),
    beforeJson: text('before_json'),
    afterJson: text('after_json'),
    ledgerVersion: integer('ledger_version').notNull(),
    createdAt: integer('created_at').notNull(),
  },
  (t) => ({
    idxLedgerTime: index('idx_audit_ledger_time').on(t.ledgerId, t.createdAt),
    idxEntity: index('idx_audit_entity').on(t.entityType, t.entityId),
  }),
);

export const sessions = sqliteTable(
  'sessions',
  {
    id: text('id').primaryKey(),
    userId: text('user_id')
      .notNull()
      .references(() => users.id, { onDelete: 'cascade' }),
    channel: text('channel', { enum: ['web', 'liff'] }).notNull(),
    userAgent: text('user_agent'),
    expiresAt: integer('expires_at').notNull(),
    createdAt: integer('created_at').notNull(),
    revokedAt: integer('revoked_at'),
  },
  (t) => ({
    idxUser: index('idx_sessions_user').on(t.userId),
  }),
);

/** Per-LINE-user state for the bot: which ledger is "current" for chat commands. */
export const botUserState = sqliteTable('bot_user_state', {
  lineUserId: text('line_user_id').primaryKey(),
  currentLedgerId: text('current_ledger_id').references(() => ledgers.id, {
    onDelete: 'set null',
  }),
  updatedAt: integer('updated_at').notNull(),
});

/** Idempotency-Key dedup for write routes. Holds the response body for replays. */
export const idempotencyKeys = sqliteTable(
  'idempotency_keys',
  {
    key: text('key').primaryKey(),
    userId: text('user_id').notNull(),
    method: text('method').notNull(),
    path: text('path').notNull(),
    statusCode: integer('status_code').notNull(),
    responseJson: text('response_json').notNull(),
    createdAt: integer('created_at').notNull(),
    expiresAt: integer('expires_at').notNull(),
  },
  (t) => ({
    idxExpiry: index('idx_idem_expiry').on(t.expiresAt),
  }),
);
