export interface Currency {
  /** ISO 4217 code. */
  code: string;
  name: string;
  /** Symbol as used in compact labels; `formatCurrency` produces the same symbols via Intl. */
  symbol: string;
  /** Minor units shown by default (0 for JPY/KRW). */
  decimals: number;
}

/** Every currency a supported exchange trades in, plus their display metadata. */
export const CURRENCIES = {
  USD: { code: "USD", name: "US dollar", symbol: "$", decimals: 2 },
  EUR: { code: "EUR", name: "Euro", symbol: "€", decimals: 2 },
  GBP: { code: "GBP", name: "British pound", symbol: "£", decimals: 2 },
  BRL: { code: "BRL", name: "Brazilian real", symbol: "R$", decimals: 2 },
  CHF: { code: "CHF", name: "Swiss franc", symbol: "CHF", decimals: 2 },
  NOK: { code: "NOK", name: "Norwegian krone", symbol: "NOK", decimals: 2 },
  SEK: { code: "SEK", name: "Swedish krona", symbol: "SEK", decimals: 2 },
  DKK: { code: "DKK", name: "Danish krone", symbol: "DKK", decimals: 2 },
  CAD: { code: "CAD", name: "Canadian dollar", symbol: "CA$", decimals: 2 },
  MXN: { code: "MXN", name: "Mexican peso", symbol: "MX$", decimals: 2 },
  JPY: { code: "JPY", name: "Japanese yen", symbol: "¥", decimals: 0 },
  HKD: { code: "HKD", name: "Hong Kong dollar", symbol: "HK$", decimals: 2 },
  KRW: { code: "KRW", name: "South Korean won", symbol: "₩", decimals: 0 },
  TWD: { code: "TWD", name: "New Taiwan dollar", symbol: "NT$", decimals: 2 },
  AUD: { code: "AUD", name: "Australian dollar", symbol: "A$", decimals: 2 },
  INR: { code: "INR", name: "Indian rupee", symbol: "₹", decimals: 2 },
  SGD: { code: "SGD", name: "Singapore dollar", symbol: "SGD", decimals: 2 },
  ZAR: { code: "ZAR", name: "South African rand", symbol: "ZAR", decimals: 2 },
  SAR: { code: "SAR", name: "Saudi riyal", symbol: "SAR", decimals: 2 },
} as const satisfies Record<string, Currency>;

/** A currency securities trade in on a supported exchange. */
export type TradingCurrency = keyof typeof CURRENCIES;

export const TRADING_CURRENCIES = Object.keys(CURRENCIES) as [
  TradingCurrency,
  ...TradingCurrency[],
];

/**
 * Currencies an index can be expressed in. Constituents trading in another currency are converted
 * with daily FX rates.
 */
export const INDEX_CURRENCIES = ["USD", "EUR", "GBP", "BRL"] as const satisfies readonly [
  TradingCurrency,
  ...TradingCurrency[],
];

export type IndexCurrency = (typeof INDEX_CURRENCIES)[number];

export const DEFAULT_INDEX_CURRENCY: IndexCurrency = "USD";

export function isIndexCurrency(value: unknown): value is IndexCurrency {
  return typeof value === "string" && (INDEX_CURRENCIES as readonly string[]).includes(value);
}

export function isTradingCurrency(value: unknown): value is TradingCurrency {
  return typeof value === "string" && Object.hasOwn(CURRENCIES, value);
}

/** Metadata for a currency code; `undefined` for a code no supported exchange uses. */
export function getCurrency(code: string): Currency | undefined {
  return isTradingCurrency(code) ? CURRENCIES[code] : undefined;
}

/** `$`, `€`, `R$`…; falls back to the code itself for an unknown currency. */
export function currencySymbol(code: string): string {
  return getCurrency(code)?.symbol ?? code;
}
