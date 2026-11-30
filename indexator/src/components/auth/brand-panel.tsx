import Link from "next/link";
import { LineChart, Share2, Shapes } from "lucide-react";

import { Logo } from "@/components/brand/logo";
import { cn } from "@/lib/utils/cn";

const VALUE_LINES = [
  { icon: Shapes, text: "Turn a thesis into a basket of real, listed companies." },
  { icon: LineChart, text: "Track how it performs, with a transparent methodology." },
  { icon: Share2, text: "Share it, follow creators and see what others build." },
] as const;

/** Decorative allocation: share of the bar and the index colour of each segment. */
const SEGMENTS = [
  { color: "cobalt", share: 30 },
  { color: "teal", share: 24 },
  { color: "amber", share: 19 },
  { color: "violet", share: 15 },
  { color: "sand", share: 12 },
] as const;

/** A smooth upward-drifting line for the illustration; deliberately without axes or values. */
const LINE =
  "M0 92 C 24 88, 36 70, 60 74 S 96 92, 120 78 S 160 46, 184 54 S 220 70, 244 50 S 284 24, 308 30 S 344 18, 360 10";

/**
 * The illustration of the brand panel: an index card reduced to its idea — a name, an allocation
 * bar and a line. No figures, so nothing can be mistaken for real performance.
 */
function IndexIllustration() {
  return (
    <div
      aria-hidden
      className="border-line bg-surface relative w-full max-w-md rounded-xl border p-5 shadow-sm"
    >
      <div className="flex items-start justify-between gap-4">
        <div className="flex flex-col gap-1.5">
          <span className="eyebrow text-ink-tertiary">Your index</span>
          <span className="display-sm text-ink">An idea worth tracking</span>
        </div>
        <span className="border-line text-ink-tertiary rounded-full border px-2.5 py-1 text-xs">
          Illustration
        </span>
      </div>
      <svg
        viewBox="0 0 360 100"
        className="text-accent mt-5 h-24 w-full overflow-visible"
        preserveAspectRatio="none"
      >
        <defs>
          <linearGradient id="auth-illustration-fill" x1="0" x2="0" y1="0" y2="1">
            <stop offset="0%" stopColor="currentColor" stopOpacity="0.16" />
            <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
          </linearGradient>
        </defs>
        <path d={`${LINE} L360 100 L0 100 Z`} fill="url(#auth-illustration-fill)" />
        <path
          d={LINE}
          fill="none"
          stroke="currentColor"
          strokeWidth="2"
          strokeLinecap="round"
          vectorEffect="non-scaling-stroke"
        />
      </svg>
      <div className="mt-5 flex h-2.5 w-full gap-0.5 overflow-hidden rounded-full">
        {SEGMENTS.map((segment) => (
          <span
            key={segment.color}
            data-index-color={segment.color}
            className="bg-ix h-full"
            style={{ width: `${segment.share}%` }}
          />
        ))}
      </div>
      <ul className="mt-4 grid grid-cols-2 gap-x-6 gap-y-2.5">
        {SEGMENTS.slice(0, 4).map((segment, index) => (
          <li key={segment.color} className="flex items-center gap-2">
            <span data-index-color={segment.color} className="bg-ix size-2 shrink-0 rounded-full" />
            <span
              className="bg-fill-hover h-1.5 rounded-full"
              style={{ width: `${72 - index * 10}%` }}
            />
          </li>
        ))}
      </ul>
    </div>
  );
}

/** The left half of the auth screens on desktop: logo, promise, three value lines, illustration. */
export function BrandPanel({ className }: { className?: string }) {
  return (
    <aside
      aria-label="About Indexator"
      className={cn(
        "border-line bg-sunken relative flex-col overflow-hidden border-r px-10 py-8 xl:px-14",
        className,
      )}
    >
      <Link
        href="/"
        aria-label="Indexator home"
        className="focus-ring hit-area text-ink -mx-1 inline-flex w-fit rounded-md p-1"
      >
        <Logo height={22} title={null} />
      </Link>
      <div className="flex flex-1 flex-col justify-center gap-10 py-12">
        <div className="flex max-w-lg flex-col gap-8">
          <h2 className="display-xl text-ink xl:display-2xl text-balance">
            Your ideas.
            <br />
            Your indices.
          </h2>
          <ul className="flex flex-col gap-4">
            {VALUE_LINES.map(({ icon: Icon, text }) => (
              <li key={text} className="text-ink-secondary flex items-start gap-3 text-lg">
                <span className="border-line bg-surface text-accent-ink grid size-8 shrink-0 place-items-center rounded-lg border">
                  <Icon aria-hidden className="size-4" />
                </span>
                <span className="pt-0.5 text-pretty">{text}</span>
              </li>
            ))}
          </ul>
        </div>
        <IndexIllustration />
      </div>
      <p className="text-ink-tertiary max-w-md text-sm text-pretty">
        Indices on Indexator are thematic baskets for tracking ideas — not investment products or
        advice.
      </p>
    </aside>
  );
}
