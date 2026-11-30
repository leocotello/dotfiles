import { cn } from "@/lib/utils/cn";

import { BRAND_NAME } from "./brand-colors";
import { WORDMARK_REST_PATH, WORDMARK_REST_WIDTH } from "./wordmark-path";

/**
 * The Indexator identity.
 *
 * The mark is the letter "i" drawn as a stacked allocation bar: three segments of different
 * weights, the top one (the dot of the i) in brand cobalt — an index made of weighted parts.
 * In the full logo the mark *is* the first letter of the word.
 *
 * - `LogoMark` — the bar on its own (collapsed navigation, tight spaces, 16px and up).
 * - `Logo`     — the full lockup (the bar + "ndexator").
 * - `LogoTile` — the mark on the cobalt app tile (auth screens, share cards, favicons).
 *
 * Ink segments follow `currentColor`, so set the colour with a text utility (`text-ink`).
 */

type Tone = "brand" | "mono";

interface LogoBaseProps extends Omit<React.ComponentProps<"svg">, "children" | "width" | "height"> {
  /**
   * `brand` (default) paints the top segment in brand cobalt; `mono` keeps the whole logo in
   * `currentColor` for use on coloured or photographic backgrounds.
   */
  tone?: Tone;
  /** Accessible name. Pass `null` when the logo sits next to visible text that already names it. */
  title?: string | null;
}

function a11yProps(title: string | null) {
  return title === null
    ? ({ "aria-hidden": true } as const)
    : ({ role: "img", "aria-label": title } as const);
}

function topFill(tone: Tone) {
  return tone === "brand"
    ? { fill: "var(--brand-mark)" }
    : { fill: "currentColor", fillOpacity: 0.5 };
}

export interface LogoMarkProps extends LogoBaseProps {
  /** Rendered width and height in px. */
  size?: number;
}

/** The stacked-bar "i". Square viewBox with breathing room, so it aligns like an icon. */
export function LogoMark({
  size = 24,
  tone = "brand",
  title = BRAND_NAME,
  className,
  ...props
}: LogoMarkProps) {
  return (
    <svg
      viewBox="0 0 24 24"
      width={size}
      height={size}
      fill="currentColor"
      className={cn("shrink-0", className)}
      {...a11yProps(title)}
      {...props}
    >
      <rect x="8" y="2" width="8" height="4" rx="1.25" {...topFill(tone)} />
      <rect x="8" y="7.5" width="8" height="5" rx="1.25" />
      <rect x="8" y="14" width="8" height="8" rx="1.25" />
    </svg>
  );
}

/* Lockup geometry, in the wordmark's font units (cap height 720, baseline 0). */
const BAR_WIDTH = 150;
const LETTERS_X = 200;
const VIEW_TOP = -744;
const VIEW_HEIGHT = 756;
const VIEW_WIDTH = LETTERS_X + WORDMARK_REST_WIDTH;

export interface LogoProps extends LogoBaseProps {
  /** Rendered height in px (roughly the cap height of the word). Width follows the aspect ratio. */
  height?: number;
}

/** The full logo: the bar is the "i" of "indexator". */
export function Logo({
  height = 20,
  tone = "brand",
  title = BRAND_NAME,
  className,
  ...props
}: LogoProps) {
  return (
    <svg
      viewBox={`0 ${VIEW_TOP} ${VIEW_WIDTH} ${VIEW_HEIGHT}`}
      width={Math.round((height * VIEW_WIDTH) / VIEW_HEIGHT)}
      height={height}
      fill="currentColor"
      className={cn("shrink-0", className)}
      {...a11yProps(title)}
      {...props}
    >
      <rect x="0" y="-720" width={BAR_WIDTH} height="160" rx="18" {...topFill(tone)} />
      <rect x="0" y="-515" width={BAR_WIDTH} height="190" rx="18" />
      <rect x="0" y="-280" width={BAR_WIDTH} height="280" rx="18" />
      <path transform={`translate(${LETTERS_X} 0)`} d={WORDMARK_REST_PATH} />
    </svg>
  );
}

export interface LogoTileProps extends Omit<
  React.ComponentProps<"svg">,
  "children" | "width" | "height"
> {
  /** Rendered width and height in px. */
  size?: number;
  title?: string | null;
}

/** The app tile: white mark on brand cobalt. Identical in both themes. */
export function LogoTile({ size = 40, title = BRAND_NAME, className, ...props }: LogoTileProps) {
  return (
    <svg
      viewBox="0 0 32 32"
      width={size}
      height={size}
      className={cn("shrink-0", className)}
      {...a11yProps(title)}
      {...props}
    >
      <rect width="32" height="32" rx="7.5" fill="var(--brand-tile)" />
      <rect x="11.5" y="6" width="9" height="4.5" rx="1.4" fill="var(--brand-tile-accent)" />
      <rect x="11.5" y="12" width="9" height="5.5" rx="1.4" fill="var(--brand-tile-ink)" />
      <rect x="11.5" y="19" width="9" height="7" rx="1.4" fill="var(--brand-tile-ink)" />
    </svg>
  );
}
