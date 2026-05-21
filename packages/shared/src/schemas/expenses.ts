import { z } from 'zod';
import { SPLIT_METHODS } from '../constants/currencies.js';
import { CurrencyCodeSchema } from './ledgers.js';

export const ExpenseSchema = z.object({
  id: z.string(),
  ledgerId: z.string(),
  paidBy: z.string(),
  amount: z.number().int(),
  currency: CurrencyCodeSchema,
  amountInBook: z.number().int(),
  rateUsed: z.number(),
  rateSourceUsed: z.string(),
  rateDateUsed: z.string(),
  category: z.string().nullable(),
  note: z.string().nullable(),
  spentAt: z.number(),
  splitMethod: z.enum(SPLIT_METHODS),
  shares: z.array(
    z.object({
      memberId: z.string(),
      shareAmount: z.number().int(),
      shareWeight: z.number().nullable(),
    }),
  ),
  createdBy: z.string(),
  createdAt: z.number(),
  updatedAt: z.number(),
});
export type Expense = z.infer<typeof ExpenseSchema>;

export const ShareInputSchema = z.object({
  memberId: z.string(),
  amount: z.number().int().nonnegative().optional(),
  weight: z.number().positive().optional(),
});

export const CreateExpenseRequestSchema = z.object({
  paidBy: z.string(),
  amount: z.number().int().positive(),
  currency: CurrencyCodeSchema,
  spentAt: z.number().int().optional(),
  category: z.string().max(40).nullable().optional(),
  note: z.string().max(200).nullable().optional(),
  splitMethod: z.enum(SPLIT_METHODS),
  shares: z.array(ShareInputSchema).min(1).max(50),
  /** Optional client-side hint to attach a receipt upload that was already parsed. */
  receiptUploadId: z.string().optional(),
});
export type CreateExpenseRequest = z.infer<typeof CreateExpenseRequestSchema>;

export const UpdateExpenseRequestSchema = CreateExpenseRequestSchema.partial();

export const ExpenseListResponseSchema = z.object({
  items: z.array(ExpenseSchema),
  nextCursor: z.string().nullable(),
});
