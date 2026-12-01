# Indexator

**Your ideas. Your indices.** Indexator is a social platform for custom stock indices: pick 2–50
listed companies around an idea, choose how they are weighted and rebalanced, and get an index
with a level, a chart, a backtest and a public page that other people can follow, like, comment
on, compare and duplicate.

An Indexator index is a thematic basket for tracking an idea. It is not a fund, a regulated
benchmark or an investable product, and nothing in the app is investment advice.

> **Read [Data integrity](#data-integrity) before showing this to anyone.** Out of the box every
> price, return, market cap, dividend and exchange rate in the app is **simulated**.

## Quick start

Requires Node.js 20.9 or newer (developed and tested on Node 22).

```bash
npm install
cp .env.example .env.local   # every variable is optional; the defaults work as they are
npm run db:setup             # creates .data/indexator.db, applies migrations, seeds it
npm run dev                  # http://localhost:3000
```

The seed loads 584 companies on 29 exchanges and 14 public example indices (3 from the official
"Indexator Editorial" account, 11 from nine sample creator accounts), plus sample follows, likes,
comments and collections, so no page is empty on first run. The sample accounts are marked
"Sample" in the UI; apart from `demo` (below) they cannot be signed in to.

**Demo account.** On the sign-in page, "Explore with the demo account" signs you in as the shared
sample user `demo` with one click. It has no password and comes with one private index and one
draft. The button exists when `ENABLE_DEMO_LOGIN` is true, which is the default outside
production. You can also register your own account; password-reset mail lands in the dev mailbox
at `/dev/mailbox` instead of being sent.

## Scripts

| Script                                    | What it does                                                                   |
| ----------------------------------------- | ------------------------------------------------------------------------------ |
| `npm run dev`                             | Development server.                                                            |
| `npm run build` / `npm run start`         | Production build and server.                                                   |
| `npm run typecheck`                       | `tsc --noEmit`.                                                                |
| `npm run lint`                            | ESLint.                                                                        |
| `npm run format` / `npm run format:check` | Prettier, write or check.                                                      |
| `npm test` / `npm run test:watch`         | Unit tests (Vitest).                                                           |
| `npm run test:e2e`                        | End-to-end tests (Playwright); builds and starts its own server.               |
| `npm run db:migrate`                      | Applies pending migrations from `drizzle/` to `DATABASE_URL`.                  |
| `npm run db:seed`                         | Loads reference data, example indices and sample accounts. Safe to repeat.     |
| `npm run db:setup`                        | `db:migrate` then `db:seed`.                                                   |
| `npm run db:reset`                        | Deletes the local database file, then migrates and seeds. Refuses remote URLs. |
| `npm run db:generate`                     | Generates a migration from a schema change (drizzle-kit).                      |
| `npm run refresh`                         | Runs the scheduled refresh once (same work as the cron route).                 |
| `npm run e2e:serve`                       | What Playwright starts: `db:setup`, build, start.                              |

Scripts read `.env.local` and `.env` the way Next.js does (`scripts/load-env.ts`).

## Environment variables

All are optional. Blank counts as not set. The authoritative list, with validation, is
`src/lib/config/env.ts`; invalid values stop the app at start-up with a readable message.

| Name                                       | Purpose                                                                                                                                                                                                                                                                                           | Default                                          |
| ------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------ |
| `DATABASE_URL`                             | `file:` path of a local SQLite file, or a `libsql://` / `https://` URL of a Turso or libSQL server.                                                                                                                                                                                               | `file:./.data/indexator.db`                      |
| `DATABASE_AUTH_TOKEN`                      | Auth token for a remote database. Unused for `file:` URLs.                                                                                                                                                                                                                                        | none                                             |
| `APP_URL`                                  | Public origin without a trailing slash. Used for share links, OG images, e-mail links and OAuth callbacks.                                                                                                                                                                                        | `http://localhost:3000`                          |
| `MARKET_DATA_PROVIDER`                     | Id of the market-data provider. Only `demo` is registered; any other value stops the app rather than fall back silently.                                                                                                                                                                          | `demo`                                           |
| `TWELVE_DATA_API_KEY`, `EODHD_API_KEY`     | **Do nothing today.** Reserved for provider adapters that have not been written.                                                                                                                                                                                                                  | none                                             |
| `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET` | Google sign-in. The button appears only when both are set.                                                                                                                                                                                                                                        | none                                             |
| `GITHUB_CLIENT_ID`, `GITHUB_CLIENT_SECRET` | GitHub sign-in. Same rule.                                                                                                                                                                                                                                                                        | none                                             |
| `EMAIL_TRANSPORT`                          | `dev` stores mail in the `outbox_emails` table (read it at `/dev/mailbox`); `resend` sends through the Resend HTTP API.                                                                                                                                                                           | `dev`                                            |
| `RESEND_API_KEY`                           | Required when `EMAIL_TRANSPORT=resend`.                                                                                                                                                                                                                                                           | none                                             |
| `EMAIL_FROM`                               | Sender of outgoing mail.                                                                                                                                                                                                                                                                          | `Indexator <no-reply@indexator.example>`         |
| `CRON_SECRET`                              | Bearer secret of `/api/cron/refresh`. While unset the route answers 503.                                                                                                                                                                                                                          | none                                             |
| `ENABLE_DEMO_LOGIN`                        | One-click sign-in as the `demo` account.                                                                                                                                                                                                                                                          | `true` outside production, `false` in production |
| `ENABLE_DEV_TOOLS`                         | Exposes `/dev/mailbox` and `/dev/styleguide` in a production build. They are always available outside production.                                                                                                                                                                                 | `false`                                          |
| `AUTH_IP_RATE_LIMITS`                      | Per-address limits on sign-in, sign-up, demo sign-in and password reset. Only the e2e server turns it off. Never disable it in a deployment.                                                                                                                                                      | `true`                                           |
| `TRUSTED_PROXY_HOPS`                       | How many reverse proxies in front of the app append to `X-Forwarded-For`. With `0` the header is ignored, so all signed-out visitors share one bucket per limit. **Set it in every deployment behind a proxy** (1 for a single proxy). Setting it too high lets clients choose their own address. | `0`                                              |
| `NEXT_DIST_DIR`                            | Build directory, so several builds can sit side by side (the e2e suite uses `.next-e2e`). Read in `next.config.ts`.                                                                                                                                                                               | `.next`                                          |

## Architecture

Next.js 16 (App Router, Cache Components), React 19, TypeScript, Tailwind CSS 4, Drizzle ORM on
SQLite/libSQL, zod for validation. Charts are hand-built SVG on d3-scale/d3-shape. There is no
separate API server: reads happen in server components, mutations are server actions.

`AGENTS.md` matters: this Next.js version differs from older ones, and its bundled docs in
`node_modules/next/dist/docs/` are the reference.

### Layers and the dependency rule

Three layers are kept apart so that a methodology change or a new data vendor does not touch the
social product:

| Layer             | Directory                                                                                | Rule                                                                                                                                 |
| ----------------- | ---------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------ |
| Financial data    | `src/lib/market`                                                                         | The only way prices, share counts and FX enter the app. Never imports `indices` or `social`.                                         |
| Index methodology | `src/lib/engine`                                                                         | Pure functions: weights, series, rebalancing, statistics, exposures. No IO; imports nothing outside its own folder.                  |
| Application       | `src/lib/indices`, `src/lib/social`, `src/lib/search`, `src/lib/auth`, `src/lib/billing` | Index CRUD and access control, computing and caching values, follows, likes, comments, collections, notifications, search, sessions. |

Components never import `src/lib/db`; they go through the application modules. Each
`src/lib/<module>/index.ts` documents that module's public API.

### Directory map

```
src/app/(app)/        the main shell: home, explore, create, i/[slug], library, collections,
                      u/[username], settings, notifications, compare, search, stocks/[symbol],
                      about/*, legal/*, plans
src/app/(auth)/       sign-in, sign-up, forgot-password, reset-password, onboarding
src/app/api/          search, securities (builder search), CSV export, cron refresh, OAuth
src/app/dev/          dev mailbox and styleguide (off in production unless ENABLE_DEV_TOOLS)
src/components/       ui (primitives), layout, charts, index, social, builder, index-detail, ...
src/lib/              market, engine, indices, social, search, auth, billing, db, domain, config
src/data/seed/        reference data and example indices (JSON)
src/proxy.ts          request proxy (what older Next.js versions called middleware)
scripts/              db-migrate, seed, refresh
drizzle/              SQL migrations
e2e/                  Playwright tests (unit tests sit next to the code as *.test.ts)
```

### Data model

SQLite tables, defined in `src/lib/db/schema`:

- **Accounts:** `users`, `sessions`, `password_reset_tokens`, `oauth_accounts`, `rate_limits`,
  `outbox_emails`.
- **Reference and market data:** `exchanges`, `companies`, `securities` (one listing,
  `TICKER.MIC`), `benchmarks` (each tracked through an ETF proxy), and `daily_bars`, `fx_rates`,
  `security_fundamentals` as the cache for a remote provider. The demo provider computes in
  memory and leaves those three empty.
- **Indices:** `indices` (name, slug, owner, category, visibility, status, start date, currency),
  `index_versions` (a methodology and composition snapshot with an effective date),
  `index_constituents` (target weight, rationale, optional cited evidence), and the computed
  cache `index_values` (daily price-return and total-return levels) and `index_stats`.
- **Social:** `index_follows`, `index_saves`, `index_likes`, `user_follows`, `comments`,
  `collections`, `collection_items`, `notifications`, `index_views`, `index_of_the_day`.

A private or draft index is visible to its owner only. Everyone else gets the same "not found"
answer on every surface: pages, lists, search, share images, CSV and server actions.

### How an index is calculated

The engine uses a holdings method with a base value of 1,000:

1. On the start date the index is worth 1,000. For each company, `units = 1,000 × weight / price`,
   with the price converted into the index currency.
2. Between events the level is `Σ units × price` on each trading day. Missing prices (different
   holiday calendars) are carried forward. Nothing is extrapolated.
3. At each rebalance (the last trading day of the month, quarter, half-year or year, or never) the
   units are reset from the level at that close and the target weights.
4. Weighting is **equal**, **custom** (targets that total 100%) or **market cap** (shares × price
   at each event).
5. Two series are always computed: **price return** from closes and **total return** from
   dividend-adjusted closes. Every figure in the UI says which one it is.
6. A company with no price yet (listed after the start date) joins at the first rebalance on or
   after its first price; until then its weight is spread over the others, and the event is logged.
7. Period returns use the last value on or before the look-back date, on the full daily series.
   If an index has less history than the period, the return is "—" and the index is not ranked
   for that period.

Displayed weights are rounded with the largest-remainder method so they total exactly 100%.

The result is cached in `index_values` and `index_stats` and rebuilt as a whole when the index
specification changes or a newer trading day exists, either on the next read or by the scheduled
refresh.

### Versions

A draft is edited in place. Editing the composition or method of a **published** index creates a
new version that takes effect on the next trading day, so the record already published is never
rewritten. Until then the page shows the version in force and says when the new one starts.

### Backtest and live

Values dated before an index was published are a **hypothetical backtest**: how today's rules
would have behaved. Values from publication onwards are **live tracking**. Charts, cards, the
CSV (`track_record` column) and share images mark which is which.

## Data integrity

Stated plainly:

- **Prices, returns, market caps, dividends, share counts, exchange rates and intraday paths are
  simulated.** The app ships with one market-data provider, the demo provider
  (`src/lib/market/providers/demo.ts`). It generates deterministic synthetic numbers from a seeded
  model. None of them is a real quote. Index levels, charts, rankings and backtests are computed
  correctly, but from those simulated inputs, so they say nothing about any real company.
- **It is labelled as such everywhere:** a banner on every page, a "Demo" badge on every data
  module, chart captions, the CSV export and the share image.
- **Demo market caps are not realistic relative to each other.** They are drawn within a size
  tier, so a well-known company can rank below a smaller one. Market-cap weighting and the
  market-cap sort inherit that.
- **Company reference data is real but unaudited.** Names, tickers, exchanges, sectors and
  countries in `src/data/seed/universe` were compiled by hand. They have not been checked against
  a licensed source and may be wrong or out of date (renames, delistings, mergers).
- **The example indices are editorial illustrations.** Where one makes a claim about its members
  (for example who leads a company), the page shows the cited source and the date it was checked.
  Those citations were not independently audited either.
- **Nothing is investment advice.** An index here is not a fund or an investable product.
- **The legal pages are unreviewed templates.** `/legal/terms`, `/legal/privacy` and
  `/legal/disclaimer` are starter texts that no lawyer has reviewed. Replace them before a public
  launch.

### Plugging in a real provider

1. Write one file in `src/lib/market/providers/` that exports a `ProviderRegistration` and
   implements `MarketDataProvider` (`src/lib/market/types.ts`):
   `getDailyBars`, `getSharesOutstanding`, `getFxSeries`, `latestTradingDate`, optionally
   `getIntraday`, plus `info`.
2. Add it to `PROVIDER_REGISTRY` in `src/lib/market/providers/index.ts` and name its API-key
   variable in `apiKeyEnvVar` (add the variable to `src/lib/config/env.ts` if it is new).
3. Set `MARKET_DATA_PROVIDER` to its id.

Nothing else changes: the app reads market data only through `MarketDataService`, which caches a
remote provider's bars and FX in the database.

An adapter must return:

- **Bars:** ascending, trading days only, never the current partial session. `close` is
  split-adjusted; `adjClose` is split- and dividend-adjusted. Both in the listing's trading
  currency, in major units (pence and similar divided by 100).
- **FX:** units of the target currency per one unit of the source currency.
- **Shares outstanding:** the latest count, or `null` when unknown.
- **Symbols:** a mapping from `TICKER.MIC` to the vendor's symbols. An uncovered exchange must
  fail with `NOT_FOUND`, never substitute another listing.
- **Errors:** only `MarketDataError` with the codes listed in the registry file.
- **`info`:** `isDemo: false`, the real delay, and the vendor's required attribution.

The full contract is the comment at the top of `src/lib/market/providers/index.ts`.

**Licensing caveat.** Most market-data licences restrict displaying and redistributing prices to
the public, and derived values such as index levels are often covered too. Read the vendor's
terms before going live, put its required wording in `info.attribution` and `info.licenseNote`,
and check that the CSV export is allowed. No real provider has ever been connected to this
codebase, so the remote path (the adapter contract, the database cache, the refresh job against
a real API) is covered by unit tests with a fake provider only.

## Testing

```bash
npm run typecheck
npm run lint
npm test            # 827 unit tests in 71 files
npm run test:e2e    # 86 end-to-end tests: 43 at 1440×900 and the same 43 at 390×844
```

Unit tests cover the engine (including an independent oracle for the series maths), the demo
provider, index computation, access control, auth, social features and search. They run against
temporary SQLite databases.

The end-to-end suite builds the app, starts it on port 3100 with its own database
(`.data/e2e.db`) and build directory (`.next-e2e`), and runs every spec in Chromium at desktop and
phone size: the create-and-publish journey, privacy of private indices on every surface, social
actions, library, discovery, auth, calculation checks against the CSV, accessibility (axe),
empty and error states, and the security regressions in `e2e/security.spec.ts`. The Chromium that
matches the Playwright version must be installed (`npx playwright install chromium`).

`next build` adds the build directory to `tsconfig.json`'s `include`; remove `.next-e2e` lines
before committing.

## Deployment notes

- **Runtime.** A Node.js server (`npm run build`, `npm run start`).
- **Database, local file.** A SQLite file needs a persistent disk and **one server process**: all
  writes go through an in-process queue (`src/lib/db/write-lock.ts`). Run `npm run db:migrate`
  on every deploy, and `npm run db:seed` once for the reference data.
- **Database, Turso or libSQL.** Set `DATABASE_URL` to the `libsql://` URL and
  `DATABASE_AUTH_TOKEN` to its token.
- **Scheduled refresh.** Set `CRON_SECRET` and call `GET` or `POST /api/cron/refresh` with
  `Authorization: Bearer <CRON_SECRET>` once a day after markets close. It refreshes market data
  (a no-op for the demo provider), recomputes stale indices, picks the Index of the Day and
  prunes expired sessions and rate-limit windows. `npm run refresh` does the same from a shell.
- **E-mail.** Only password-reset mail is sent. Set `EMAIL_TRANSPORT=resend`, `RESEND_API_KEY`
  and an `EMAIL_FROM` on a domain you have verified. With `dev`, mail is only stored.
- **OAuth.** Create Google and/or GitHub OAuth apps with the callback
  `<APP_URL>/api/auth/google/callback` or `<APP_URL>/api/auth/github/callback` and set the
  client id and secret.
- **Behind a proxy.** Set `TRUSTED_PROXY_HOPS` and `APP_URL` (the real https origin).
- **In production** `ENABLE_DEMO_LOGIN` and `ENABLE_DEV_TOOLS` default to off. Leave the dev
  tools off: the mailbox shows every stored mail.
- **Security headers** (`X-Frame-Options`, a framing/form CSP, `nosniff`, `Referrer-Policy`,
  `Permissions-Policy`, HSTS in production) are set in `next.config.ts`. There is no
  `script-src` policy.
- **Do not remove the prefetch rewrites in `next.config.ts`, and do not add `revalidatePath`.**
  In this Next.js version a route shell rebuilt at run time records the visitor's URL in a
  payload that is shared between visitors. The app never rebuilds shells (server actions expire
  cache tags only) and the rewrites refuse the request type that would serve that payload. A CDN
  in front must not cache responses to requests carrying `Next-Router-Prefetch`. Re-run
  `e2e/security.spec.ts` after any Next.js upgrade.

**Never tested:** sign-in with real Google or GitHub credentials; any real market-data provider;
real e-mail delivery through Resend; a remote Turso/libSQL database; running more than one server
process; a serverless or edge host; browsers other than Chromium.

## Known limitations

- Demo data only (see above), including implausible relative market caps.
- Rate limits are per address and per account, stored in the database. With the default
  `TRUSTED_PROXY_HOPS=0` all signed-out visitors share one bucket, so one client can use up the
  guest allowance. A distributed attacker can still reach the per-account sign-in ceiling
  (100 attempts in 15 minutes) and lock that account for the window.
- Sign-up answers differently for an e-mail that is already registered (once the username is
  free), so addresses can be probed. The fix is e-mail verification, which does not exist: an
  address is never confirmed.
- The slug check tells a signed-in user that an address is taken even when it belongs to someone
  else's private index or draft.
- Notifications are in-app only. There is no e-mail or push delivery.
- Search matches the whole query as one phrase (exact, prefix, word prefix, substring) with SQL
  and a ranking pass in JavaScript. There is no full-text index, typo tolerance or multi-word
  matching.
- End-of-day data only; the 1D chart is a simulated intraday path.
- English only. Display currency is per index (the creator's choice); there is no viewer-side
  currency conversion.
- No content moderation or reporting tools beyond a creator removing comments on their own index.
- No Content-Security-Policy for scripts.

## Roadmap hooks

What exists in the code for features that are not built:

- **Rules-based indices.** `indices.type` accepts `rules_based` and `indices.rules` is a reserved
  JSON column. Nothing creates or evaluates rules; every index today is `curated`.
- **Paid plans.** `src/lib/billing` defines Free, Pro and Creator plans and an entitlements check,
  and `users.plan` stores one. There is no payment integration and no paywall: every feature is
  available to everyone, and `/plans` says so.
- **Collaborative indices.** Nothing yet. An index has exactly one owner (`indices.ownerId`);
  shared ownership would need a membership table and changes to `src/lib/indices/access.ts`.
- **Real market data.** The provider interface, registry and database cache described above.
