/**
 * ISO-4217 minor-unit decimals.
 * Default 2 covers most currencies; explicit entries override when needed.
 */
export const CURRENCY_DECIMALS: Record<string, number> = {
  JPY: 0,
  KRW: 0,
  TWD: 0, // Taiwan retail typically rounds to whole NTD; treat as 0 for splitting
  VND: 0,
  IDR: 0,
  CLP: 0,
  ISK: 0,
  HUF: 0,
  KWD: 3,
  BHD: 3,
  OMR: 3,
  JOD: 3,
  TND: 3,
};

export const SUPPORTED_CURRENCIES = [
  'TWD',
  'JPY',
  'USD',
  'EUR',
  'KRW',
  'HKD',
  'CNY',
  'SGD',
  'THB',
  'MYR',
  'GBP',
  'AUD',
  'NZD',
  'CAD',
  'CHF',
  'VND',
  'IDR',
  'PHP',
  'INR',
] as const;

export type SupportedCurrency = (typeof SUPPORTED_CURRENCIES)[number];

export const RATE_SOURCES = ['manual', 'ecb', 'visa', 'mastercard', 'jcb'] as const;
export type RateSource = (typeof RATE_SOURCES)[number];

export const SPLIT_METHODS = ['equal', 'exact', 'percent', 'shares'] as const;
export type SplitMethod = (typeof SPLIT_METHODS)[number];

export const ACTOR_CHANNELS = ['web', 'liff', 'bot', 'system'] as const;
export type ActorChannel = (typeof ACTOR_CHANNELS)[number];
