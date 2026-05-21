import { z } from 'zod';
import { RATE_SOURCES, SUPPORTED_CURRENCIES } from '../constants/currencies.js';

export const CurrencyCodeSchema = z
  .string()
  .length(3)
  .toUpperCase()
  .refine((c) => (SUPPORTED_CURRENCIES as readonly string[]).includes(c), {
    message: 'unsupported currency',
  });

export const LedgerSchema = z.object({
  id: z.string(),
  name: z.string(),
  bookCurrency: CurrencyCodeSchema,
  rateSource: z.enum(RATE_SOURCES),
  version: z.number().int(),
  createdBy: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type Ledger = z.infer<typeof LedgerSchema>;

export const LedgerMemberSchema = z.object({
  id: z.string(),
  ledgerId: z.string(),
  userId: z.string().nullable(),
  displayName: z.string(),
  role: z.enum(['owner', 'member']),
  joinedAt: z.number(),
});
export type LedgerMember = z.infer<typeof LedgerMemberSchema>;

export const CreateLedgerRequestSchema = z.object({
  name: z.string().min(1).max(80),
  bookCurrency: CurrencyCodeSchema,
  rateSource: z.enum(RATE_SOURCES).default('ecb'),
  members: z
    .array(z.object({ displayName: z.string().min(1).max(40) }))
    .max(50)
    .optional(),
});
export type CreateLedgerRequest = z.infer<typeof CreateLedgerRequestSchema>;

export const UpdateLedgerRequestSchema = z.object({
  name: z.string().min(1).max(80).optional(),
  bookCurrency: CurrencyCodeSchema.optional(),
  rateSource: z.enum(RATE_SOURCES).optional(),
});

export const LedgerSnapshotSchema = z.object({
  ledger: LedgerSchema,
  members: z.array(LedgerMemberSchema),
  currencies: z.array(CurrencyCodeSchema),
  balances: z.array(
    z.object({
      memberId: z.string(),
      amountInBookMinor: z.number().int(),
    }),
  ),
});
export type LedgerSnapshot = z.infer<typeof LedgerSnapshotSchema>;

export const AddMemberRequestSchema = z.object({
  displayName: z.string().min(1).max(40),
  userId: z.string().optional(),
});
