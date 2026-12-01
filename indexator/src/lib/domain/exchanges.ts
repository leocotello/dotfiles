import type { CountryCode } from "./countries";
import type { TradingCurrency } from "./currencies";

export const MARKET_REGIONS = [
  "North America",
  "Latin America",
  "Europe",
  "Asia-Pacific",
  "Middle East & Africa",
] as const;

export type MarketRegion = (typeof MARKET_REGIONS)[number];

export interface Exchange {
  /** ISO 10383 market identifier code; the primary key everywhere (`securities.mic`). */
  mic: string;
  /** Short display code for dense UI (`NYSE`, `LSE`, `B3`). */
  code: string;
  name: string;
  /** ISO-2 country of the venue. */
  country: CountryCode;
  /** Currency securities are quoted in on this venue. */
  currency: TradingCurrency;
  /** IANA timezone of the trading session. */
  timezone: string;
  region: MarketRegion;
}

/**
 * Supported listing venues, in display order. `src/data/seed/exchanges.json` seeds the `exchanges`
 * table with the same rows (a unit test keeps the two in sync).
 */
export const EXCHANGES = [
  {
    mic: "XNYS",
    code: "NYSE",
    name: "New York Stock Exchange",
    country: "US",
    currency: "USD",
    timezone: "America/New_York",
    region: "North America",
  },
  {
    mic: "XNAS",
    code: "NASDAQ",
    name: "Nasdaq",
    country: "US",
    currency: "USD",
    timezone: "America/New_York",
    region: "North America",
  },
  {
    mic: "ARCX",
    code: "ARCA",
    name: "NYSE Arca",
    country: "US",
    currency: "USD",
    timezone: "America/New_York",
    region: "North America",
  },
  {
    mic: "XLON",
    code: "LSE",
    name: "London Stock Exchange",
    country: "GB",
    currency: "GBP",
    timezone: "Europe/London",
    region: "Europe",
  },
  {
    mic: "XPAR",
    code: "PAR",
    name: "Euronext Paris",
    country: "FR",
    currency: "EUR",
    timezone: "Europe/Paris",
    region: "Europe",
  },
  {
    mic: "XAMS",
    code: "AMS",
    name: "Euronext Amsterdam",
    country: "NL",
    currency: "EUR",
    timezone: "Europe/Amsterdam",
    region: "Europe",
  },
  {
    mic: "XBRU",
    code: "BRU",
    name: "Euronext Brussels",
    country: "BE",
    currency: "EUR",
    timezone: "Europe/Brussels",
    region: "Europe",
  },
  {
    mic: "XLIS",
    code: "LIS",
    name: "Euronext Lisbon",
    country: "PT",
    currency: "EUR",
    timezone: "Europe/Lisbon",
    region: "Europe",
  },
  {
    mic: "XMIL",
    code: "MIL",
    name: "Euronext Milan",
    country: "IT",
    currency: "EUR",
    timezone: "Europe/Rome",
    region: "Europe",
  },
  {
    mic: "XDUB",
    code: "DUB",
    name: "Euronext Dublin",
    country: "IE",
    currency: "EUR",
    timezone: "Europe/Dublin",
    region: "Europe",
  },
  {
    mic: "XOSL",
    code: "OSL",
    name: "Euronext Oslo",
    country: "NO",
    currency: "NOK",
    timezone: "Europe/Oslo",
    region: "Europe",
  },
  {
    mic: "XETR",
    code: "XETRA",
    name: "Xetra",
    country: "DE",
    currency: "EUR",
    timezone: "Europe/Berlin",
    region: "Europe",
  },
  {
    mic: "XSWX",
    code: "SIX",
    name: "SIX Swiss Exchange",
    country: "CH",
    currency: "CHF",
    timezone: "Europe/Zurich",
    region: "Europe",
  },
  {
    mic: "XMAD",
    code: "BME",
    name: "BME Madrid",
    country: "ES",
    currency: "EUR",
    timezone: "Europe/Madrid",
    region: "Europe",
  },
  {
    mic: "XSTO",
    code: "STO",
    name: "Nasdaq Stockholm",
    country: "SE",
    currency: "SEK",
    timezone: "Europe/Stockholm",
    region: "Europe",
  },
  {
    mic: "XCSE",
    code: "CPH",
    name: "Nasdaq Copenhagen",
    country: "DK",
    currency: "DKK",
    timezone: "Europe/Copenhagen",
    region: "Europe",
  },
  {
    mic: "XHEL",
    code: "HEL",
    name: "Nasdaq Helsinki",
    country: "FI",
    currency: "EUR",
    timezone: "Europe/Helsinki",
    region: "Europe",
  },
  {
    mic: "BVMF",
    code: "B3",
    name: "B3 – Brasil, Bolsa, Balcão",
    country: "BR",
    currency: "BRL",
    timezone: "America/Sao_Paulo",
    region: "Latin America",
  },
  {
    mic: "XTSE",
    code: "TSX",
    name: "Toronto Stock Exchange",
    country: "CA",
    currency: "CAD",
    timezone: "America/Toronto",
    region: "North America",
  },
  {
    mic: "XMEX",
    code: "BMV",
    name: "Bolsa Mexicana de Valores",
    country: "MX",
    currency: "MXN",
    timezone: "America/Mexico_City",
    region: "Latin America",
  },
  {
    mic: "XTKS",
    code: "TSE",
    name: "Tokyo Stock Exchange",
    country: "JP",
    currency: "JPY",
    timezone: "Asia/Tokyo",
    region: "Asia-Pacific",
  },
  {
    mic: "XHKG",
    code: "HKEX",
    name: "Hong Kong Stock Exchange",
    country: "HK",
    currency: "HKD",
    timezone: "Asia/Hong_Kong",
    region: "Asia-Pacific",
  },
  {
    mic: "XKRX",
    code: "KRX",
    name: "Korea Exchange",
    country: "KR",
    currency: "KRW",
    timezone: "Asia/Seoul",
    region: "Asia-Pacific",
  },
  {
    mic: "XTAI",
    code: "TWSE",
    name: "Taiwan Stock Exchange",
    country: "TW",
    currency: "TWD",
    timezone: "Asia/Taipei",
    region: "Asia-Pacific",
  },
  {
    mic: "XASX",
    code: "ASX",
    name: "Australian Securities Exchange",
    country: "AU",
    currency: "AUD",
    timezone: "Australia/Sydney",
    region: "Asia-Pacific",
  },
  {
    mic: "XNSE",
    code: "NSE",
    name: "National Stock Exchange of India",
    country: "IN",
    currency: "INR",
    timezone: "Asia/Kolkata",
    region: "Asia-Pacific",
  },
  {
    mic: "XSES",
    code: "SGX",
    name: "Singapore Exchange",
    country: "SG",
    currency: "SGD",
    timezone: "Asia/Singapore",
    region: "Asia-Pacific",
  },
  {
    mic: "XJSE",
    code: "JSE",
    name: "Johannesburg Stock Exchange",
    country: "ZA",
    currency: "ZAR",
    timezone: "Africa/Johannesburg",
    region: "Middle East & Africa",
  },
  {
    mic: "XSAU",
    code: "TADAWUL",
    name: "Saudi Exchange (Tadawul)",
    country: "SA",
    currency: "SAR",
    timezone: "Asia/Riyadh",
    region: "Middle East & Africa",
  },
] as const satisfies readonly Exchange[];

/** Market identifier code of a supported exchange. */
export type Mic = (typeof EXCHANGES)[number]["mic"];

export const MICS = EXCHANGES.map((exchange) => exchange.mic) as [Mic, ...Mic[]];

const EXCHANGES_BY_MIC: ReadonlyMap<string, Exchange> = new Map(
  EXCHANGES.map((exchange) => [exchange.mic, exchange]),
);

export function isMic(value: unknown): value is Mic {
  return typeof value === "string" && EXCHANGES_BY_MIC.has(value);
}

/** The exchange for a MIC, or `undefined` when it is not a supported venue. */
export function getExchange(mic: string): Exchange | undefined {
  return EXCHANGES_BY_MIC.get(mic);
}

/** Short display code for a MIC (`XNAS` → `NASDAQ`); falls back to the MIC itself. */
export function exchangeCode(mic: string): string {
  return getExchange(mic)?.code ?? mic;
}

/** Other names people search an exchange by, beyond its code, MIC and the words of its name. */
const EXCHANGE_ALIASES: Partial<Record<Mic, readonly string[]>> = {
  XETR: ["Frankfurt", "Deutsche Börse"],
  BVMF: ["Bovespa", "São Paulo", "Brazil"],
  XSWX: ["Zurich"],
  XKRX: ["Seoul"],
  XNSE: ["Mumbai"],
};

/** Words that appear in many exchange names and say nothing about which one is meant. */
const GENERIC_EXCHANGE_WORDS = new Set([
  "stock",
  "stocks",
  "exchange",
  "securities",
  "national",
  "new",
  "of",
  "de",
  "the",
]);

function searchWords(value: string): string[] {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter(Boolean);
}

const EXCHANGE_SEARCH_WORDS: ReadonlyMap<Mic, readonly ReadonlySet<string>[]> = new Map(
  EXCHANGES.map((exchange) => [
    exchange.mic,
    [exchange.name, ...(EXCHANGE_ALIASES[exchange.mic] ?? [])].map(
      (name) => new Set(searchWords(name)),
    ),
  ]),
);

/**
 * The exchanges a search text names: by code or MIC (`lse`, `xpar`), or by whole words of the
 * name or an alias (`euronext` → every Euronext venue, `paris`, `euronext paris`,
 * `london stock exchange`, `tokyo`, `frankfurt`). Every word of the text has to be a word of one
 * name, and at least one of them has to be distinctive, so `stock exchange` names none.
 */
export function exchangesMatchingQuery(query: string): Mic[] {
  const words = searchWords(query);
  if (words.length === 0) return [];
  const joined = words.join("");
  const distinctive = words.some((word) => word.length >= 3 && !GENERIC_EXCHANGE_WORDS.has(word));
  return EXCHANGES.filter((exchange) => {
    if (exchange.code.toLowerCase() === joined || exchange.mic.toLowerCase() === joined)
      return true;
    if (!distinctive) return false;
    return (EXCHANGE_SEARCH_WORDS.get(exchange.mic) ?? []).some((name) =>
      words.every((word) => name.has(word)),
    );
  }).map((exchange) => exchange.mic);
}

const SYMBOL_PATTERN = /^([A-Z0-9][A-Z0-9.-]*)\.([A-Z0-9]{4})$/;

/**
 * Canonical security symbol `TICKER.MIC` (`AAPL.XNAS`, `PETR4.BVMF`, `BRK.B.XNYS`), the unique key
 * stored in `securities.symbol` and used in `/stocks/<symbol>` URLs.
 *
 * The ticker part is upper-cased and anything other than letters, digits and dots becomes a hyphen
 * (Stockholm's `VOLV B` → `VOLV-B.XSTO`), so a symbol never needs URL escaping. Always build
 * symbols with this function; show `ticker` (not the symbol) when the exchange's own spelling matters.
 */
export function toSymbol(ticker: string, mic: string): string {
  const safeTicker = ticker
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9.]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return `${safeTicker}.${mic.trim().toUpperCase()}`;
}

/**
 * Splits a canonical symbol at its last dot (tickers may contain dots themselves). Returns `null`
 * when the value is not `TICKER.MIC` shaped. Input is upper-cased first, so `aapl.xnas` parses.
 */
export function parseSymbol(symbol: string): { ticker: string; mic: string } | null {
  const match = SYMBOL_PATTERN.exec(symbol.trim().toUpperCase());
  return match ? { ticker: match[1], mic: match[2] } : null;
}
