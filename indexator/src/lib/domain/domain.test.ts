import { describe, expect, it } from "vitest";

import {
  BENCHMARKS,
  BENCHMARK_IDS,
  CATEGORIES,
  CATEGORY_SLUGS,
  COUNTRIES,
  COUNTRY_CODES,
  CURRENCIES,
  DEFAULT_BENCHMARK_ID,
  DEFAULT_CATEGORY_SLUG,
  DEMO_USERNAME,
  EDITORIAL_USERNAME,
  EXCHANGES,
  exchangesMatchingQuery,
  INDEX_COLORS,
  INDEX_COLOR_LABELS,
  INDEX_CURRENCIES,
  INDEX_ICONS,
  MARKET_OVERVIEW_BENCHMARK_IDS,
  MARKET_REGIONS,
  MICS,
  NOTIFICATION_TYPES,
  NOTIFICATION_TYPE_LABELS,
  PERIOD_KEYS,
  PERIOD_LABELS,
  REBALANCE_FREQUENCY_IDS,
  REBALANCE_FREQUENCY_OPTIONS,
  RETURN_TYPE_OPTIONS,
  SAMPLE_ACCOUNTS,
  SAMPLE_USERNAMES,
  SECTORS,
  TRADING_CURRENCIES,
  USERNAME_PATTERN,
  WEIGHTING_METHOD_IDS,
  WEIGHTING_METHOD_OPTIONS,
  benchmarkProxyNote,
  categoryName,
  colorFromSeed,
  countryName,
  currencySymbol,
  exchangeCode,
  getBenchmark,
  getCategory,
  getCurrency,
  getExchange,
  isBenchmarkId,
  isCategorySlug,
  isCountryCode,
  isIndexColor,
  isIndexCurrency,
  isIndexIcon,
  isMic,
  isPeriodKey,
  isSampleUsername,
  isSector,
  isTradingCurrency,
  parseSymbol,
  sampleAccountEmail,
  sectorFromKey,
  sectorKey,
  toSymbol,
  weightsSumToOne,
} from "./index";
import { INDEX_ICON_COMPONENTS, getIndexIcon } from "./icon-registry";

function unique<T>(values: readonly T[]): boolean {
  return new Set(values).size === values.length;
}

describe("categories", () => {
  it("lists the 13 categories with the agreed slugs and names", () => {
    expect(CATEGORIES.map((category) => [category.slug, category.name])).toEqual([
      ["technology", "Technology"],
      ["artificial-intelligence", "Artificial Intelligence"],
      ["energy", "Energy"],
      ["healthcare", "Healthcare"],
      ["finance", "Finance"],
      ["consumer-goods", "Consumer Goods"],
      ["industrial", "Industrial"],
      ["defense", "Defense"],
      ["emerging-markets", "Emerging Markets"],
      ["sustainability", "Sustainability"],
      ["leadership-founders", "Leadership & Founders"],
      ["geography", "Geography"],
      ["alternative-themes", "Alternative Themes"],
    ]);
    expect(CATEGORY_SLUGS).toHaveLength(13);
  });

  it("gives every category a one-line description and a registered icon", () => {
    for (const category of CATEGORIES) {
      expect(category.description.length, category.slug).toBeGreaterThan(20);
      expect(category.description.length, category.slug).toBeLessThanOrEqual(120);
      expect(category.description, category.slug).not.toContain("\n");
      expect(isIndexIcon(category.icon), category.slug).toBe(true);
    }
  });

  it("looks categories up", () => {
    expect(getCategory("energy")?.name).toBe("Energy");
    expect(getCategory("nope")).toBeUndefined();
    expect(getCategory(null)).toBeUndefined();
    expect(categoryName("leadership-founders")).toBe("Leadership & Founders");
    expect(categoryName("unknown-slug")).toBe("unknown-slug");
    expect(isCategorySlug("geography")).toBe(true);
    expect(isCategorySlug("Geography")).toBe(false);
    expect(isCategorySlug(DEFAULT_CATEGORY_SLUG)).toBe(true);
  });
});

describe("sectors", () => {
  it("lists the 11 sectors exactly", () => {
    expect(SECTORS).toEqual([
      "Technology",
      "Communication & Media",
      "Consumer Discretionary",
      "Consumer Staples",
      "Healthcare",
      "Financials",
      "Industrials",
      "Energy",
      "Materials",
      "Utilities",
      "Real Estate",
    ]);
  });

  it("round-trips sector keys", () => {
    expect(sectorKey("Communication & Media")).toBe("communication-media");
    expect(sectorKey("Real Estate")).toBe("real-estate");
    for (const sector of SECTORS) expect(sectorFromKey(sectorKey(sector))).toBe(sector);
    expect(unique(SECTORS.map(sectorKey))).toBe(true);
    expect(sectorFromKey("nope")).toBeUndefined();
    expect(isSector("Energy")).toBe(true);
    expect(isSector("energy")).toBe(false);
  });
});

describe("colors and icons", () => {
  it("lists the 12 colour tokens", () => {
    expect(INDEX_COLORS).toEqual([
      "cobalt",
      "violet",
      "plum",
      "rose",
      "orange",
      "amber",
      "lime",
      "emerald",
      "teal",
      "sky",
      "slate",
      "sand",
    ]);
    expect(Object.keys(INDEX_COLOR_LABELS).sort()).toEqual([...INDEX_COLORS].sort());
    expect(isIndexColor("teal")).toBe(true);
    expect(isIndexColor("neon")).toBe(false);
  });

  it("derives a stable colour from a seed", () => {
    expect(colorFromSeed("marina_alves")).toBe(colorFromSeed("marina_alves"));
    expect(isIndexColor(colorFromSeed(""))).toBe(true);
    const spread = new Set(Array.from({ length: 200 }, (_, i) => colorFromSeed(`user-${i}`)));
    expect(spread.size).toBe(INDEX_COLORS.length);
  });

  it("lists the 48 icon names without duplicates", () => {
    expect(INDEX_ICONS).toHaveLength(48);
    expect(unique(INDEX_ICONS)).toBe(true);
    for (const icon of INDEX_ICONS) expect(icon).toMatch(/^[a-z0-9]+(-[a-z0-9]+)*$/);
    expect(isIndexIcon("rocket")).toBe(true);
    expect(isIndexIcon("Rocket")).toBe(false);
  });

  it("maps every icon name to a lucide component", () => {
    expect(Object.keys(INDEX_ICON_COMPONENTS).sort()).toEqual([...INDEX_ICONS].sort());
    for (const icon of INDEX_ICONS) {
      expect(INDEX_ICON_COMPONENTS[icon], icon).toBeDefined();
      expect(getIndexIcon(icon)).toBe(INDEX_ICON_COMPONENTS[icon]);
    }
    expect(unique(Object.values(INDEX_ICON_COMPONENTS))).toBe(true);
    expect(getIndexIcon("no-such-icon")).toBe(INDEX_ICON_COMPONENTS.sparkles);
    expect(getIndexIcon(null)).toBe(INDEX_ICON_COMPONENTS.sparkles);
  });
});

describe("methodology", () => {
  it("offers the three weighting methods, equal first", () => {
    expect(WEIGHTING_METHOD_IDS).toEqual(["equal", "custom", "market_cap"]);
    expect(WEIGHTING_METHOD_OPTIONS.map((option) => option.id)).toEqual([
      "equal",
      "custom",
      "market_cap",
    ]);
  });

  it("offers the five rebalance frequencies", () => {
    expect(REBALANCE_FREQUENCY_IDS).toEqual([
      "none",
      "monthly",
      "quarterly",
      "semiannual",
      "annual",
    ]);
    expect(REBALANCE_FREQUENCY_OPTIONS).toHaveLength(5);
  });

  it("labels and explains every option", () => {
    for (const option of [
      ...WEIGHTING_METHOD_OPTIONS,
      ...REBALANCE_FREQUENCY_OPTIONS,
      ...RETURN_TYPE_OPTIONS,
    ]) {
      expect(option.label.length, option.id).toBeGreaterThan(0);
      expect(option.shortLabel.length, option.id).toBeGreaterThan(0);
      expect(option.description.length, option.id).toBeGreaterThan(20);
      expect(option.description, option.id).not.toContain("\n");
    }
    expect(RETURN_TYPE_OPTIONS.map((option) => option.shortLabel)).toEqual(["TR", "PR"]);
  });

  it("lists the chart periods in display order", () => {
    expect(PERIOD_KEYS).toEqual(["1D", "1W", "1M", "3M", "6M", "YTD", "1Y", "5Y", "ALL"]);
    expect(Object.keys(PERIOD_LABELS).sort()).toEqual([...PERIOD_KEYS].sort());
    expect(isPeriodKey("YTD")).toBe(true);
    expect(isPeriodKey("2Y")).toBe(false);
  });

  it("checks that weights total 100%", () => {
    expect(weightsSumToOne([0.5, 0.5])).toBe(true);
    expect(weightsSumToOne([0.1, 0.2, 0.3, 0.4])).toBe(true);
    expect(weightsSumToOne(Array.from({ length: 3 }, () => 1 / 3))).toBe(true);
    expect(weightsSumToOne(Array.from({ length: 7 }, () => 1 / 7))).toBe(true);
    expect(weightsSumToOne([0.5, 0.49])).toBe(false);
    expect(weightsSumToOne([0.5, 0.51])).toBe(false);
    expect(weightsSumToOne([0.333, 0.333, 0.333])).toBe(false);
    expect(weightsSumToOne([])).toBe(false);
    expect(weightsSumToOne([1])).toBe(true);
  });
});

describe("currencies", () => {
  it("supports the four index currencies", () => {
    expect(INDEX_CURRENCIES).toEqual(["USD", "EUR", "GBP", "BRL"]);
    expect(isIndexCurrency("BRL")).toBe(true);
    expect(isIndexCurrency("JPY")).toBe(false);
    expect(isTradingCurrency("JPY")).toBe(true);
    expect(isTradingCurrency("XYZ")).toBe(false);
    expect(isTradingCurrency("toString")).toBe(false);
  });

  it("has consistent metadata that agrees with Intl", () => {
    for (const code of TRADING_CURRENCIES) {
      const currency = CURRENCIES[code];
      expect(currency.code).toBe(code);
      expect(currency.name.length, code).toBeGreaterThan(0);
      const intl = new Intl.NumberFormat("en-US", { style: "currency", currency: code });
      expect(intl.resolvedOptions().maximumFractionDigits, code).toBe(currency.decimals);
      const symbol = intl.formatToParts(1).find((part) => part.type === "currency")?.value;
      expect(symbol, code).toBe(currency.symbol);
    }
    expect(currencySymbol("EUR")).toBe("€");
    expect(currencySymbol("BRL")).toBe("R$");
    expect(currencySymbol("XYZ")).toBe("XYZ");
    expect(getCurrency("XYZ")).toBeUndefined();
  });
});

describe("countries", () => {
  it("covers the full ISO 3166-1 alpha-2 list", () => {
    expect(COUNTRY_CODES).toHaveLength(249);
    for (const code of COUNTRY_CODES) {
      expect(code).toMatch(/^[A-Z]{2}$/);
      expect(COUNTRIES[code].length, code).toBeGreaterThan(0);
    }
  });

  it("names countries and falls back to the code", () => {
    expect(countryName("US")).toBe("United States");
    expect(countryName("GB")).toBe("United Kingdom");
    expect(countryName("BR")).toBe("Brazil");
    expect(countryName("KR")).toBe("South Korea");
    expect(countryName("HK")).toBe("Hong Kong");
    expect(countryName("TW")).toBe("Taiwan");
    expect(countryName("ZZ")).toBe("ZZ");
    expect(isCountryCode("NL")).toBe(true);
    expect(isCountryCode("nl")).toBe(false);
    expect(isCountryCode("constructor")).toBe(false);
  });
});

describe("exchanges", () => {
  it("recognises an exchange named in a search text", () => {
    const euronext = ["XPAR", "XAMS", "XBRU", "XLIS", "XMIL", "XDUB", "XOSL"];
    expect(exchangesMatchingQuery("Euronext")).toEqual(euronext);
    expect(exchangesMatchingQuery("euronext paris")).toEqual(["XPAR"]);
    expect(exchangesMatchingQuery("Paris")).toEqual(["XPAR"]);
    expect(exchangesMatchingQuery("Tokyo Stock Exchange")).toEqual(["XTKS"]);
    expect(exchangesMatchingQuery("london stock exchange")).toEqual(["XLON"]);
    expect(exchangesMatchingQuery("São Paulo")).toEqual(["BVMF"]);
    expect(exchangesMatchingQuery("frankfurt")).toEqual(["XETR"]);
    // Codes and MICs, in any case.
    expect(exchangesMatchingQuery("lse")).toEqual(["XLON"]);
    expect(exchangesMatchingQuery("B3")).toEqual(["BVMF"]);
    expect(exchangesMatchingQuery("xnas")).toEqual(["XNAS"]);
    expect(exchangesMatchingQuery("nasdaq")).toEqual(["XNAS", "XSTO", "XCSE", "XHEL"]);
    // Generic words, partial words and unrelated text name nothing.
    for (const text of ["stock exchange", "exchange", "new", "euro", "par is", "apple", "", "  "]) {
      expect(exchangesMatchingQuery(text), text).toEqual([]);
    }
  });

  it("lists the 29 supported venues with the agreed MICs", () => {
    expect(MICS).toEqual([
      "XNYS",
      "XNAS",
      "ARCX",
      "XLON",
      "XPAR",
      "XAMS",
      "XBRU",
      "XLIS",
      "XMIL",
      "XDUB",
      "XOSL",
      "XETR",
      "XSWX",
      "XMAD",
      "XSTO",
      "XCSE",
      "XHEL",
      "BVMF",
      "XTSE",
      "XMEX",
      "XTKS",
      "XHKG",
      "XKRX",
      "XTAI",
      "XASX",
      "XNSE",
      "XSES",
      "XJSE",
      "XSAU",
    ]);
    expect(unique(EXCHANGES.map((exchange) => exchange.code))).toBe(true);
  });

  it("uses the agreed codes, countries and currencies", () => {
    const facts = Object.fromEntries(
      EXCHANGES.map((exchange) => [
        exchange.mic,
        `${exchange.code} ${exchange.country} ${exchange.currency}`,
      ]),
    );
    expect(facts).toMatchObject({
      XNYS: "NYSE US USD",
      XNAS: "NASDAQ US USD",
      ARCX: "ARCA US USD",
      XLON: "LSE GB GBP",
      XPAR: "PAR FR EUR",
      XOSL: "OSL NO NOK",
      XETR: "XETRA DE EUR",
      XSWX: "SIX CH CHF",
      XSTO: "STO SE SEK",
      XCSE: "CPH DK DKK",
      BVMF: "B3 BR BRL",
      XTSE: "TSX CA CAD",
      XMEX: "BMV MX MXN",
      XTKS: "TSE JP JPY",
      XHKG: "HKEX HK HKD",
      XKRX: "KRX KR KRW",
      XTAI: "TWSE TW TWD",
      XASX: "ASX AU AUD",
      XNSE: "NSE IN INR",
      XSES: "SGX SG SGD",
      XJSE: "JSE ZA ZAR",
      XSAU: "TADAWUL SA SAR",
    });
    expect(getExchange("BVMF")?.name).toBe("B3 – Brasil, Bolsa, Balcão");
    expect(getExchange("XSAU")?.name).toBe("Saudi Exchange (Tadawul)");
  });

  it("references only known countries, currencies, regions and real timezones", () => {
    for (const exchange of EXCHANGES) {
      expect(isCountryCode(exchange.country), exchange.mic).toBe(true);
      expect(isTradingCurrency(exchange.currency), exchange.mic).toBe(true);
      expect(MARKET_REGIONS, exchange.mic).toContain(exchange.region);
      expect(
        () => new Intl.DateTimeFormat("en-US", { timeZone: exchange.timezone }),
        exchange.mic,
      ).not.toThrow();
    }
    const used = new Set<string>(EXCHANGES.map((exchange) => exchange.currency));
    expect([...used].sort()).toEqual([...TRADING_CURRENCIES].sort());
  });

  it("looks exchanges up", () => {
    expect(isMic("XNAS")).toBe(true);
    expect(isMic("NASDAQ")).toBe(false);
    expect(exchangeCode("XNAS")).toBe("NASDAQ");
    expect(exchangeCode("XXXX")).toBe("XXXX");
    expect(getExchange("XXXX")).toBeUndefined();
  });

  it("builds and parses canonical symbols", () => {
    expect(toSymbol("AAPL", "XNAS")).toBe("AAPL.XNAS");
    expect(toSymbol("petr4", "bvmf")).toBe("PETR4.BVMF");
    expect(toSymbol("BRK.B", "XNYS")).toBe("BRK.B.XNYS");
    expect(toSymbol("VOLV B", "XSTO")).toBe("VOLV-B.XSTO");
    expect(toSymbol("M&M", "XNSE")).toBe("M-M.XNSE");
    expect(toSymbol(" 7203 ", "XTKS")).toBe("7203.XTKS");
    expect(toSymbol("005930", "XKRX")).toBe("005930.XKRX");

    expect(parseSymbol("AAPL.XNAS")).toEqual({ ticker: "AAPL", mic: "XNAS" });
    expect(parseSymbol("brk.b.xnys")).toEqual({ ticker: "BRK.B", mic: "XNYS" });
    expect(parseSymbol("VOLV-B.XSTO")).toEqual({ ticker: "VOLV-B", mic: "XSTO" });
    expect(parseSymbol("0700.XHKG")).toEqual({ ticker: "0700", mic: "XHKG" });
    expect(parseSymbol("AAPL")).toBeNull();
    expect(parseSymbol(".XNAS")).toBeNull();
    expect(parseSymbol("AAPL.NASDAQ")).toBeNull();
    expect(parseSymbol("AA PL.XNAS")).toBeNull();
    expect(parseSymbol("")).toBeNull();
  });

  it("produces symbols that never need URL escaping", () => {
    for (const ticker of ["AAPL", "BRK.B", "VOLV B", "M&M", "BAJAJ-AUTO", "RDS/A", "7203"]) {
      const symbol = toSymbol(ticker, "XNYS");
      expect(encodeURIComponent(symbol), ticker).toBe(symbol);
      expect(parseSymbol(symbol), ticker).not.toBeNull();
    }
  });
});

describe("benchmarks", () => {
  it("lists the 11 benchmarks with their ETF proxies", () => {
    expect(BENCHMARKS.map((b) => `${b.id} → ${b.name} (${b.proxyTicker}, ${b.proxyMic})`)).toEqual([
      "sp500 → S&P 500 (SPY, ARCX)",
      "nasdaq100 → Nasdaq-100 (QQQ, XNAS)",
      "dow30 → Dow Jones Industrial Average (DIA, ARCX)",
      "russell2000 → Russell 2000 (IWM, ARCX)",
      "world → MSCI World (URTH, ARCX)",
      "acwi → MSCI ACWI (ACWI, XNAS)",
      "europe → FTSE Developed Europe (VGK, ARCX)",
      "ftse100 → FTSE 100 (ISF, XLON)",
      "ibovespa → Ibovespa (BOVA11, BVMF)",
      "emerging → MSCI Emerging Markets (EEM, ARCX)",
      "japan → MSCI Japan (EWJ, ARCX)",
    ]);
    expect(BENCHMARK_IDS).toHaveLength(11);
    for (const benchmark of BENCHMARKS) expect(isMic(benchmark.proxyMic)).toBe(true);
  });

  it("always discloses the ETF proxy", () => {
    expect(benchmarkProxyNote({ proxyTicker: "SPY" })).toBe("tracked via SPY (ETF proxy)");
    const ibovespa = getBenchmark("ibovespa");
    expect(ibovespa && benchmarkProxyNote(ibovespa)).toBe("tracked via BOVA11 (ETF proxy)");
  });

  it("looks benchmarks up", () => {
    expect(isBenchmarkId(DEFAULT_BENCHMARK_ID)).toBe(true);
    expect(isBenchmarkId("ftse250")).toBe(false);
    expect(getBenchmark("nope")).toBeUndefined();
    expect(getBenchmark(null)).toBeUndefined();
    for (const id of MARKET_OVERVIEW_BENCHMARK_IDS) expect(isBenchmarkId(id)).toBe(true);
    expect(unique(MARKET_OVERVIEW_BENCHMARK_IDS)).toBe(true);
  });
});

describe("sample accounts", () => {
  it("lists the ten seeded accounts", () => {
    expect(SAMPLE_ACCOUNTS.map((account) => [account.username, account.displayName])).toEqual([
      ["indexator", "Indexator Editorial"],
      ["marina_alves", "Marina Alves"],
      ["theo_lindqvist", "Theo Lindqvist"],
      ["priya_raman", "Priya Raman"],
      ["orbital_dan", "Dan Okafor"],
      ["gridwatcher", "Grid Watcher"],
      ["helix_notes", "Helix Notes"],
      ["steel_and_steam", "Steel & Steam"],
      ["ada_quant", "Ada Quant"],
      ["demo", "Demo Investor"],
    ]);
    expect(SAMPLE_USERNAMES).toHaveLength(10);
  });

  it("has exactly one editorial account and valid usernames", () => {
    expect(SAMPLE_ACCOUNTS.filter((account) => account.isEditorial).map((a) => a.username)).toEqual(
      [EDITORIAL_USERNAME],
    );
    for (const username of SAMPLE_USERNAMES) expect(username).toMatch(USERNAME_PATTERN);
    expect(isSampleUsername(DEMO_USERNAME)).toBe(true);
    expect(isSampleUsername("somebody_else")).toBe(false);
  });

  it("gives sample accounts undeliverable e-mail addresses", () => {
    expect(sampleAccountEmail("demo")).toBe("demo@samples.indexator.example");
    for (const username of SAMPLE_USERNAMES) {
      expect(sampleAccountEmail(username)).toMatch(/^[a-z0-9_]+@samples\.indexator\.example$/);
    }
  });
});

describe("notifications", () => {
  it("labels every notification type", () => {
    expect(NOTIFICATION_TYPES).toEqual([
      "new_follower",
      "index_followed",
      "index_liked",
      "index_commented",
      "comment_replied",
      "index_forked",
      "index_featured",
      "followed_creator_published",
    ]);
    expect(Object.keys(NOTIFICATION_TYPE_LABELS).sort()).toEqual([...NOTIFICATION_TYPES].sort());
  });
});
