import { readFile } from "node:fs/promises";
import { join } from "node:path";

import { ImageResponse } from "next/og";

import { BRAND_LIGHT, BRAND_NAME, BRAND_TAGLINE } from "@/components/brand/brand-colors";
import { includesBacktest } from "@/components/index/links";
import { categoryName } from "@/lib/domain/categories";
import { getIndexCard } from "@/lib/indices";
import type { IndexCardData } from "@/lib/indices/types";
import { formatDate, formatIndexLevel, formatSignedPercent } from "@/lib/utils/format";

export const alt = "An index on Indexator";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Satori reads ttf / otf / woff only, so the faces come from the packages the app's woff2 files
// were taken from (the same Geist and Instrument Serif).
const fontsDir = join(process.cwd(), "node_modules");
const [serif, sans, sansSemiBold] = await Promise.all([
  readFile(
    join(fontsDir, "@fontsource/instrument-serif/files/instrument-serif-latin-400-normal.woff"),
  ),
  readFile(join(fontsDir, "geist/dist/fonts/geist-sans/Geist-Regular.ttf")),
  readFile(join(fontsDir, "geist/dist/fonts/geist-sans/Geist-SemiBold.ttf")),
]);

const FONTS = [
  { name: "Instrument Serif", data: serif, weight: 400 as const, style: "normal" as const },
  { name: "Geist", data: sans, weight: 400 as const, style: "normal" as const },
  { name: "Geist", data: sansSemiBold, weight: 600 as const, style: "normal" as const },
];

const C = BRAND_LIGHT;

function Mark({ size: px }: { size: number }) {
  return (
    <svg width={px} height={px} viewBox="0 0 24 24">
      <rect x="8" y="2" width="8" height="4" rx="1.25" fill={C.accent} />
      <rect x="8" y="7.5" width="8" height="5" rx="1.25" fill={C.ink} />
      <rect x="8" y="14" width="8" height="8" rx="1.25" fill={C.ink} />
    </svg>
  );
}

function Brand() {
  return (
    <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
      <Mark size={44} />
      <span style={{ fontFamily: "Instrument Serif", fontSize: 40, color: C.ink }}>
        {BRAND_NAME.toLowerCase()}
      </span>
    </div>
  );
}

function sparklinePath(values: readonly number[], width: number, height: number): string | null {
  if (values.length < 2) return null;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  return values
    .map((value, i) => {
      const x = (i / (values.length - 1)) * width;
      const y = height - ((value - min) / span) * height;
      return `${i === 0 ? "M" : "L"}${x.toFixed(1)},${y.toFixed(1)}`;
    })
    .join(" ");
}

function Pill({ children, tone }: { children: string; tone: "warning" | "neutral" }) {
  return (
    <span
      style={{
        display: "flex",
        padding: "6px 14px",
        borderRadius: 999,
        fontSize: 22,
        fontWeight: 600,
        color: tone === "warning" ? C.warning : C.inkSecondary,
        background: C.sunken,
        border: `1px solid ${tone === "warning" ? C.lineStrong : C.line}`,
      }}
    >
      {children}
    </span>
  );
}

/** The generic card: used for anything a guest may not see, so it never names or measures it. */
function GenericCard() {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: 72,
        background: C.paper,
        fontFamily: "Geist",
      }}
    >
      <Brand />
      <div style={{ display: "flex", flexDirection: "column", gap: 16 }}>
        <span style={{ fontFamily: "Instrument Serif", fontSize: 96, color: C.ink, lineHeight: 1 }}>
          {BRAND_TAGLINE}
        </span>
        <span style={{ fontSize: 32, color: C.inkSecondary }}>
          Build, track and share thematic stock indices.
        </span>
      </div>
      <div style={{ display: "flex", height: 8, gap: 6 }}>
        {C.chart.slice(0, 5).map((colour, i) => (
          <div
            key={colour}
            style={{ flex: [5, 3, 2, 2, 1][i], background: colour, borderRadius: 4 }}
          />
        ))}
      </div>
    </div>
  );
}

function IndexCard({ card }: { card: IndexCardData }) {
  const colour = C.index[card.color] ?? C.index.cobalt;
  const stats = card.stats;
  const yearly = stats?.periodReturn ?? null;
  const figure = yearly ?? stats?.retAll ?? null;
  const figureLabel = yearly !== null ? "1-year total return" : "Total return since start";
  const path = sparklinePath(card.sparkline, 420, 150);
  const rising =
    card.sparkline.length > 1 && card.sparkline[card.sparkline.length - 1] >= card.sparkline[0];
  const lineColour = rising ? C.gain : C.loss;
  const name = card.name.length > 60 ? `${card.name.slice(0, 58)}…` : card.name;
  const tagline = card.tagline.length > 120 ? `${card.tagline.slice(0, 118)}…` : card.tagline;
  // Names have no per-word limit: a long unbroken word gets a smaller size, and anything longer
  // still breaks inside the column instead of running under the figures.
  const longestWord = Math.max(...name.split(/\s+/).map((word) => word.length));
  const titleSize = longestWord > 16 ? 52 : name.length > 34 || longestWord > 12 ? 68 : 84;

  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        background: C.paper,
        fontFamily: "Geist",
      }}
    >
      <div style={{ display: "flex", height: 14, background: colour.solid }} />
      <div style={{ display: "flex", flex: 1, padding: "52px 72px 56px", gap: 56 }}>
        <div
          style={{
            display: "flex",
            flexDirection: "column",
            flex: 1,
            minWidth: 0,
            overflow: "hidden",
            justifyContent: "space-between",
          }}
        >
          <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
            <span style={{ fontSize: 24, color: colour.ink, fontWeight: 600, letterSpacing: 1 }}>
              {categoryName(card.category).toUpperCase()}
            </span>
            <span
              style={{
                fontFamily: "Instrument Serif",
                fontSize: titleSize,
                lineHeight: 1.02,
                color: C.ink,
                wordBreak: "break-word",
              }}
            >
              {name}
            </span>
            {tagline ? (
              <span style={{ fontSize: 28, lineHeight: 1.35, color: C.inkSecondary }}>
                {tagline}
              </span>
            ) : null}
          </div>
          <div
            style={{
              display: "flex",
              alignItems: "center",
              gap: 14,
              fontSize: 26,
              color: C.inkSecondary,
            }}
          >
            <span>{`by ${card.creator.displayName}`}</span>
            <span style={{ color: C.lineStrong }}>·</span>
            <span>{`${card.constituentsCount} companies`}</span>
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            width: 420,
            justifyContent: "space-between",
          }}
        >
          {stats ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <span style={{ fontSize: 22, color: C.inkTertiary }}>{figureLabel}</span>
              <span
                style={{
                  fontSize: 72,
                  fontWeight: 600,
                  color: figure === null ? C.inkSecondary : figure >= 0 ? C.gain : C.loss,
                }}
              >
                {formatSignedPercent(figure, 1)}
              </span>
              <span style={{ fontSize: 22, color: C.inkTertiary }}>
                {`Level ${formatIndexLevel(stats.value)} ${card.currency} · as of ${formatDate(stats.asOf)}`}
              </span>
            </div>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <span style={{ fontSize: 40, fontWeight: 600, color: C.inkSecondary }}>
                No track record yet
              </span>
            </div>
          )}
          {path ? (
            <svg width={420} height={150} viewBox="0 0 420 150">
              <path
                d={path}
                fill="none"
                stroke={lineColour}
                strokeWidth={4}
                strokeLinejoin="round"
              />
            </svg>
          ) : null}
          <div style={{ display: "flex", gap: 10, flexWrap: "wrap" }}>
            {card.provenance.isDemo ? <Pill tone="warning">Demo data</Pill> : null}
            {includesBacktest(card) ? <Pill tone="warning">Backtest</Pill> : null}
            {stats ? <Pill tone="neutral">Total return</Pill> : null}
          </div>
        </div>
      </div>
      <div
        style={{
          display: "flex",
          justifyContent: "space-between",
          alignItems: "center",
          padding: "20px 72px",
          borderTop: `1px solid ${C.line}`,
          background: C.surface,
        }}
      >
        <Brand />
        <span style={{ fontSize: 22, color: C.inkTertiary }}>
          A thematic basket for tracking ideas. Not investment advice.
        </span>
      </div>
    </div>
  );
}

/**
 * The share preview of an index, drawn for a guest: a private index or a draft gets the generic
 * brand card, with no name and no figures.
 */
export default async function Image({ params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const card = await getIndexCard(slug, null, { period: "1Y" });
  const visible = card !== null && card.visibility === "public" && card.status === "published";
  return new ImageResponse(visible ? <IndexCard card={card} /> : <GenericCard />, {
    ...size,
    fonts: FONTS,
  });
}
