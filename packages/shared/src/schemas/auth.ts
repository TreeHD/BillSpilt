import { z } from 'zod';

export const MeResponseSchema = z.object({
  user: z.object({
    id: z.string(),
    displayName: z.string(),
    avatarUrl: z.string().nullable(),
    locale: z.string(),
  }),
  identities: z.array(
    z.object({
      channel: z.enum(['login', 'liff', 'bot']),
      lineUserId: z.string(),
    }),
  ),
});
export type MeResponse = z.infer<typeof MeResponseSchema>;

export const LiffExchangeRequestSchema = z.object({
  idToken: z.string().min(10),
});
export type LiffExchangeRequest = z.infer<typeof LiffExchangeRequestSchema>;

export const LiffExchangeResponseSchema = z.object({
  ok: z.literal(true),
});
