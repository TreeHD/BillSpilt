import { z } from 'zod';
import { ACTOR_CHANNELS } from '../constants/currencies.js';
import { CurrencyCodeSchema } from './ledgers.js';

export const SettlementSchema = z.object({
  id: z.string(),
  ledgerId: z.string(),
  fromMember: z.string(),
  toMember: z.string(),
  amount: z.number().int(),
  currency: CurrencyCodeSchema,
  amountInBook: z.number().int(),
  rateUsed: z.number(),
  note: z.string().nullable(),
  settledAt: z.number(),
  createdBy: z.string(),
});
export type Settlement = z.infer<typeof SettlementSchema>;

export const CreateSettlementRequestSchema = z.object({
  fromMember: z.string(),
  toMember: z.string(),
  amount: z.number().int().positive(),
  currency: CurrencyCodeSchema,
  note: z.string().max(200).nullable().optional(),
  settledAt: z.number().int().optional(),
});

export const DebtEdgeSchema = z.object({
  fromMember: z.string(),
  toMember: z.string(),
  amountInBookMinor: z.number().int().positive(),
});

export const DebtGraphResponseSchema = z.object({
  ledgerVersion: z.number().int(),
  raw: z.array(DebtEdgeSchema),
  simplified: z.array(DebtEdgeSchema),
});
export type DebtGraphResponse = z.infer<typeof DebtGraphResponseSchema>;

export const AuditEventSchema = z.object({
  id: z.string(),
  ledgerId: z.string(),
  actorUserId: z.string().nullable(),
  actorChannel: z.enum(ACTOR_CHANNELS),
  entityType: z.string(),
  entityId: z.string(),
  action: z.enum(['create', 'update', 'delete', 'restore']),
  before: z.unknown().nullable(),
  after: z.unknown().nullable(),
  ledgerVersion: z.number().int(),
  createdAt: z.number(),
});
export type AuditEvent = z.infer<typeof AuditEventSchema>;
