import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Bookmark, Compass, Cpu, Leaf, Plus, Rocket, Search, Share2, Star } from "lucide-react";

import { BRAND_TAGLINE } from "@/components/brand/brand-colors";
import { Logo, LogoMark, LogoTile } from "@/components/brand/logo";
import { DemoBannerView } from "@/components/layout/demo-banner-view";
import { ThemeToggle } from "@/components/layout/theme-client";
import {
  Avatar,
  Badge,
  Button,
  Card,
  CardDescription,
  CardFooter,
  CardHeader,
  CardLink,
  CardTitle,
  DataBadge,
  Delta,
  Disclaimer,
  EmptyState,
  HorizontalScroller,
  IconButton,
  Input,
  Kbd,
  LinkTabs,
  PageHeader,
  Pagination,
  SectionHeader,
  Separator,
  Skeleton,
  SkeletonCard,
  SkeletonTable,
  SkeletonText,
  Spinner,
  Stat,
  StatGroup,
} from "@/components/ui";
import { env } from "@/lib/config/env";
import { INDEX_COLOR_LABELS, INDEX_COLORS } from "@/lib/domain/colors";

import {
  ButtonStateDemos,
  ChipDemos,
  FeedbackDemos,
  FormDemos,
  OverlayDemos,
  SegmentedDemos,
  TabsDemos,
  ToastDemos,
} from "./demos";

export const metadata: Metadata = { title: "Design system", robots: { index: false } };

const SECTIONS = [
  ["brand", "Brand"],
  ["colour", "Colour"],
  ["type", "Type"],
  ["shape", "Shape & motion"],
  ["buttons", "Buttons"],
  ["forms", "Forms"],
  ["navigation", "Navigation"],
  ["overlays", "Overlays"],
  ["data", "Data display"],
  ["feedback", "Feedback"],
  ["layout", "Layout"],
] as const;

function Section({
  id,
  title,
  intro,
  children,
}: {
  id: string;
  title: string;
  intro?: React.ReactNode;
  children: React.ReactNode;
}) {
  return (
    <section
      id={id}
      aria-labelledby={`${id}-title`}
      className="border-line flex scroll-mt-24 flex-col gap-8 border-t pt-10"
    >
      <div className="flex flex-col gap-2">
        <h2 id={`${id}-title`} className="display-sm text-ink">
          {title}
        </h2>
        {intro ? <p className="text-ink-secondary max-w-2xl text-base">{intro}</p> : null}
      </div>
      {children}
    </section>
  );
}

function Specimen({
  label,
  note,
  children,
  className,
}: {
  label: string;
  note?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className="flex flex-col gap-3">
      <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
        <h3 className="eyebrow text-ink-tertiary">{label}</h3>
        {note ? <p className="text-ink-tertiary text-xs">{note}</p> : null}
      </div>
      <div className={className}>{children}</div>
    </div>
  );
}

function Swatch({ className, name, token }: { className: string; name: string; token: string }) {
  return (
    <div className="flex min-w-0 flex-col gap-1.5">
      <div className={`border-line h-12 rounded-lg border ${className}`} />
      <div className="flex min-w-0 flex-col">
        <span className="text-ink truncate text-sm font-medium">{name}</span>
        <code className="text-2xs text-ink-tertiary truncate font-mono">{token}</code>
      </div>
    </div>
  );
}

const swatchGrid = "grid grid-cols-2 gap-4 sm:grid-cols-4 lg:grid-cols-6";

const SAMPLE_INDICES = [
  {
    name: "The AI Revolution",
    tagline: "Companies building or benefiting from AI.",
    color: "cobalt",
    icon: <Cpu />,
    count: 24,
    change: 0.0124,
    ret: 0.3182,
  },
  {
    name: "Future of Energy",
    tagline: "The energy transition, from grid to storage.",
    color: "emerald",
    icon: <Leaf />,
    count: 18,
    change: -0.0061,
    ret: 0.0847,
  },
  {
    name: "Space Economy",
    tagline: "Launch, satellites and what they enable.",
    color: "violet",
    icon: <Rocket />,
    count: 12,
    change: 0,
    ret: null,
  },
  {
    name: "Women at the Helm",
    tagline: "Public companies led by women.",
    color: "rose",
    icon: <Star />,
    count: 30,
    change: 0.0042,
    ret: 0.1265,
  },
  {
    name: "The Old Economy",
    tagline: "Industrials, materials and the things we still need.",
    color: "sand",
    icon: <Compass />,
    count: 22,
    change: -0.0113,
    ret: -0.0321,
  },
] as const;

export default function StyleguidePage() {
  if (process.env.NODE_ENV === "production" && !env.ENABLE_DEV_TOOLS) notFound();

  return (
    <div className="bg-paper min-h-dvh">
      <header className="z-sticky border-line bg-paper pt-safe sticky top-0 border-b">
        <div className="px-gutter mx-auto flex h-(--topbar-h) max-w-(--content-max) items-center justify-between gap-4">
          <Link
            href="/"
            aria-label="Indexator home"
            className="focus-ring hit-area text-ink inline-flex rounded-md p-1"
          >
            <Logo height={18} title={null} />
          </Link>
          <ThemeToggle />
        </div>
        <nav aria-label="Sections" className="px-gutter mx-auto max-w-(--content-max)">
          <ul className="-mx-1 flex scrollbar-none gap-1 overflow-x-auto pb-2">
            {SECTIONS.map(([id, label]) => (
              <li key={id}>
                <a
                  href={`#${id}`}
                  className="focus-ring text-ink-secondary hover:bg-fill hover:text-ink inline-flex h-8 items-center rounded-md px-2 text-sm whitespace-nowrap pointer-coarse:h-11"
                >
                  {label}
                </a>
              </li>
            ))}
          </ul>
        </nav>
      </header>

      <main className="px-gutter mx-auto flex max-w-(--content-max) flex-col gap-14 pt-10 pb-24">
        <PageHeader
          eyebrow="Development only"
          title="Indexator design system"
          description="Every token and primitive, in every variant. Calm, confident, analytical, approachable: warm paper, ink, one cobalt accent, and a serif for ideas."
        >
          <p className="text-ink-tertiary text-sm">
            Figures on this page are placeholders to show formatting. They are not market data.
          </p>
        </PageHeader>

        <Section
          id="brand"
          title="Brand"
          intro={`The mark is the letter “i” drawn as a stacked allocation bar: three weighted segments, the dot in cobalt. In the logo it is the first letter of the name. Tagline: ${BRAND_TAGLINE}`}
        >
          <div className="grid gap-6 lg:grid-cols-3">
            <Card padding="lg" className="flex items-center justify-center lg:col-span-2">
              <Logo height={56} />
            </Card>
            <Card padding="lg" className="flex items-center justify-center gap-6">
              <LogoTile size={72} />
              <LogoMark size={72} />
            </Card>
          </div>
          <Specimen
            label="Sizes"
            note="Logo 16–28px · Mark 16–40px · Tile 16–48px"
            className="text-ink flex flex-wrap items-end gap-x-8 gap-y-4"
          >
            <Logo height={14} />
            <Logo height={18} />
            <Logo height={24} />
            <LogoMark size={16} />
            <LogoMark size={24} />
            <LogoMark size={40} />
            <LogoTile size={16} />
            <LogoTile size={32} />
            <LogoTile size={48} />
          </Specimen>
          <Specimen
            label="Mono"
            note='tone="mono" follows currentColor — for coloured backgrounds'
            className="flex flex-wrap gap-4"
          >
            <div className="bg-accent text-on-accent flex items-center gap-6 rounded-xl px-6 py-5">
              <Logo height={20} tone="mono" />
              <LogoMark size={28} tone="mono" />
            </div>
            <div className="bg-ink text-ink-inverse flex items-center gap-6 rounded-xl px-6 py-5">
              <Logo height={20} tone="mono" />
              <LogoMark size={28} tone="mono" />
            </div>
          </Specimen>
        </Section>

        <Section
          id="colour"
          title="Colour"
          intro="Semantic tokens only. Green and red are reserved for gains and losses and always come with a sign or an arrow."
        >
          <Specimen label="Backgrounds" className={swatchGrid}>
            <Swatch className="bg-paper" name="Paper" token="bg-paper" />
            <Swatch className="bg-surface" name="Surface" token="bg-surface" />
            <Swatch className="bg-sunken" name="Sunken" token="bg-sunken" />
            <Swatch className="bg-raised shadow-md" name="Raised" token="bg-raised" />
            <Swatch className="bg-fill" name="Fill" token="bg-fill · -hover · -pressed" />
            <Swatch className="bg-scrim" name="Scrim" token="bg-scrim" />
          </Specimen>
          <Specimen label="Ink and borders" className={swatchGrid}>
            <Swatch className="bg-ink" name="Ink" token="text-ink" />
            <Swatch className="bg-ink-secondary" name="Secondary" token="text-ink-secondary" />
            <Swatch className="bg-ink-tertiary" name="Tertiary" token="text-ink-tertiary" />
            <Swatch className="bg-ink-disabled" name="Disabled" token="text-ink-disabled" />
            <Swatch className="bg-line" name="Hairline" token="border-line" />
            <Swatch className="bg-line-strong" name="Strong line" token="border-line-strong" />
          </Specimen>
          <Specimen label="Accent — deep cobalt" className={swatchGrid}>
            <Swatch className="bg-accent" name="Accent" token="bg-accent" />
            <Swatch className="bg-accent-hover" name="Hover" token="bg-accent-hover" />
            <Swatch className="bg-accent-pressed" name="Pressed" token="bg-accent-pressed" />
            <Swatch className="bg-accent-subtle" name="Subtle" token="bg-accent-subtle" />
            <Swatch className="bg-accent-ink" name="Accent ink" token="text-accent-ink" />
            <Swatch className="bg-focus" name="Focus ring" token="outline-focus" />
          </Specimen>
          <Specimen
            label="Semantic"
            note="foreground on paper / on its own subtle fill — AA in both themes"
            className="grid grid-cols-2 gap-4 lg:grid-cols-4"
          >
            {(
              [
                ["Gain", "bg-gain-subtle text-gain", "text-gain · bg-gain-subtle", "▲ +2.41%"],
                ["Loss", "bg-loss-subtle text-loss", "text-loss · bg-loss-subtle", "▼ −1.07%"],
                [
                  "Warning",
                  "bg-warning-subtle text-warning",
                  "text-warning · bg-warning-subtle",
                  "Demo data",
                ],
                [
                  "Info",
                  "bg-info-subtle text-info",
                  "text-info · bg-info-subtle",
                  "Delayed 15 min",
                ],
              ] as const
            ).map(([name, classes, token, sample]) => (
              <div key={name} className="flex flex-col gap-1.5">
                <div
                  className={`flex h-12 items-center rounded-lg px-3 text-sm font-medium tabular-nums ${classes}`}
                >
                  {sample}
                </div>
                <span className="text-ink text-sm font-medium">{name}</span>
                <code className="text-2xs text-ink-tertiary font-mono">{token}</code>
              </div>
            ))}
          </Specimen>
          <Specimen
            label="Index colours"
            note='data-index-color="…" + bg-ix · text-ix-on · bg-ix-subtle · text-ix-ink'
            className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-6"
          >
            {INDEX_COLORS.map((color) => (
              <div
                key={color}
                data-index-color={color}
                className="border-line overflow-hidden rounded-lg border"
              >
                <div className="bg-ix text-ix-on flex h-12 items-center justify-between px-3 text-sm font-medium">
                  {INDEX_COLOR_LABELS[color]}
                  <span className="text-xs opacity-80">Aa</span>
                </div>
                <div className="bg-ix-subtle text-ix-ink flex h-9 items-center px-3 text-xs font-medium">
                  subtle · ink
                </div>
              </div>
            ))}
          </Specimen>
          <Specimen
            label="Chart palette"
            note="fixed order; never cycle past 8 — bg-chart-1 … bg-chart-8 (fill-*, stroke-*, text-* work too)"
            className="flex flex-col gap-4"
          >
            <div className="flex h-12 overflow-hidden rounded-lg">
              <div className="bg-chart-1 flex-1" />
              <div className="bg-chart-2 flex-1" />
              <div className="bg-chart-3 flex-1" />
              <div className="bg-chart-4 flex-1" />
              <div className="bg-chart-5 flex-1" />
              <div className="bg-chart-6 flex-1" />
              <div className="bg-chart-7 flex-1" />
              <div className="bg-chart-8 flex-1" />
            </div>
            <div className={swatchGrid}>
              <Swatch className="bg-chart-grid" name="Grid" token="stroke-chart-grid" />
              <Swatch className="bg-chart-axis" name="Axis text" token="fill-chart-axis" />
              <Swatch
                className="bg-chart-crosshair"
                name="Crosshair"
                token="stroke-chart-crosshair"
              />
              <Swatch className="bg-chart-baseline" name="Baseline" token="stroke-chart-baseline" />
              <Swatch className="bg-chart-muted" name="Muted series" token="stroke-chart-muted" />
            </div>
          </Specimen>
        </Section>

        <Section
          id="type"
          title="Type"
          intro="Geist Sans for the interface, tabular figures for numbers, Geist Mono for tickers, and Instrument Serif — sparingly — for index names and headlines."
        >
          <Specimen label="Display serif" className="text-ink flex flex-col gap-4">
            <p className="display-2xl max-lg:display-xl">Your ideas. Your indices.</p>
            <p className="display-xl max-lg:display-lg">Any idea can become an index</p>
            <p className="display-lg">Brazil’s Hidden Champions</p>
            <p className="display-md">The Old Economy Index</p>
            <p className="display-sm">Women at the Helm</p>
            <p className="display-xs">display-xs — index names on cards</p>
          </Specimen>
          <div className="grid gap-8 lg:grid-cols-2">
            <Specimen label="Headings" className="text-ink flex flex-col gap-3">
              <p className="heading-lg">heading-lg — section titles</p>
              <p className="heading-md">heading-md — card and dialog titles</p>
              <p className="heading-sm">heading-sm — list item titles</p>
              <p className="eyebrow text-ink-tertiary">eyebrow — labels above figures</p>
            </Specimen>
            <Specimen label="Body" className="flex flex-col gap-3">
              <p className="text-ink text-lg">text-lg — lead paragraphs and page descriptions.</p>
              <p className="text-ink text-base">
                text-base — the default for body copy and controls (15px).
              </p>
              <p className="text-ink-secondary text-sm">
                text-sm — secondary text, table cells, hints (13px).
              </p>
              <p className="text-ink-tertiary text-xs">
                text-xs — captions, small print, badges (12px).
              </p>
            </Specimen>
          </div>
          <Specimen
            label="Figures"
            note="tabular-nums on anything that lines up; font-mono for tickers and codes"
            className="text-ink flex flex-wrap items-end gap-x-10 gap-y-4"
          >
            <span className="text-3xl font-semibold tracking-tight tabular-nums">1,284.07</span>
            <span className="text-2xl font-semibold tracking-tight tabular-nums">+31.82%</span>
            <span className="text-base tabular-nums">12.50%</span>
            <span className="font-mono text-sm">AAPL.XNAS</span>
            <span className="text-ink-secondary font-mono text-sm">PETR4 · 7203 · NVDA</span>
          </Specimen>
        </Section>

        <Section
          id="shape"
          title="Shape & motion"
          intro="An 8px rhythm, soft radii, shadows you barely notice, and motion between 120 and 240ms that respects reduced-motion."
        >
          <Specimen label="Radii" className="flex flex-wrap gap-4">
            {(
              [
                ["rounded-sm", "sm · 6"],
                ["rounded-md", "md · 8"],
                ["rounded-lg", "lg · 10"],
                ["rounded-xl", "xl · 14"],
                ["rounded-2xl", "2xl · 20"],
                ["rounded-3xl", "3xl · 28"],
                ["rounded-full", "full"],
              ] as const
            ).map(([radius, label]) => (
              <div key={radius} className="flex flex-col items-center gap-2">
                <div className={`border-line-strong bg-surface size-16 border ${radius}`} />
                <code className="text-2xs text-ink-tertiary font-mono">{label}</code>
              </div>
            ))}
          </Specimen>
          <Specimen label="Elevation" className="flex flex-wrap gap-6">
            {(
              [
                ["shadow-xs", "xs · resting card"],
                ["shadow-sm", "sm · hovered card"],
                ["shadow-md", "md · menu, popover"],
                ["shadow-lg", "lg · dialog"],
              ] as const
            ).map(([shadow, label]) => (
              <div key={shadow} className="flex flex-col items-center gap-3">
                <div className={`border-line bg-raised h-16 w-28 rounded-xl border ${shadow}`} />
                <code className="text-2xs text-ink-tertiary font-mono">{label}</code>
              </div>
            ))}
          </Specimen>
          <Specimen
            label="Spacing"
            note="gap-2 · 4 · 6 · 8 · 10 · 14 (8 · 16 · 24 · 32 · 40 · 56px)"
            className="flex items-end gap-3"
          >
            {["size-2", "size-4", "size-6", "size-8", "size-10", "size-14"].map((size) => (
              <div key={size} className={`bg-accent-subtle rounded-xs ${size}`} />
            ))}
          </Specimen>
        </Section>

        <Section
          id="buttons"
          title="Buttons"
          intro="One primary action per view. Everything else is quieter."
        >
          <Specimen label="Variants" className="flex flex-wrap items-center gap-3">
            <Button>Primary</Button>
            <Button variant="secondary">Secondary</Button>
            <Button variant="outline">Outline</Button>
            <Button variant="ghost">Ghost</Button>
            <Button variant="danger">Danger</Button>
          </Specimen>
          <Specimen label="Sizes and icons" className="flex flex-wrap items-center gap-3">
            <Button size="sm" leadingIcon={<Plus />}>
              Small
            </Button>
            <Button leadingIcon={<Plus />}>Create index</Button>
            <Button size="lg" trailingIcon={<Share2 />}>
              Large
            </Button>
            <Button asChild variant="outline" leadingIcon={<Compass />}>
              <Link href="/explore">Link as button</Link>
            </Button>
            <IconButton aria-label="Save index" tooltip>
              <Bookmark />
            </IconButton>
            <IconButton aria-label="Share index" variant="outline" tooltip>
              <Share2 />
            </IconButton>
            <IconButton aria-label="Search" variant="secondary" size="sm">
              <Search />
            </IconButton>
          </Specimen>
          <Specimen label="Disabled" className="flex flex-wrap items-center gap-3">
            <Button disabled>Primary</Button>
            <Button variant="secondary" disabled>
              Secondary
            </Button>
            <Button variant="outline" disabled>
              Outline
            </Button>
            <Button variant="ghost" disabled>
              Ghost
            </Button>
            <Button variant="danger" disabled>
              Danger
            </Button>
          </Specimen>
          <Specimen label="Loading and copy">
            <ButtonStateDemos />
          </Specimen>
        </Section>

        <Section
          id="forms"
          title="Forms"
          intro="Field wires the label, hint and error to its control. Fields are required unless marked optional."
        >
          <FormDemos />
          <Specimen
            label="Input sizes and adornments"
            className="flex flex-wrap items-center gap-3"
          >
            <Input size="sm" placeholder="Small" className="w-40" />
            <Input
              placeholder="Search companies"
              type="search"
              leading={<Search />}
              className="w-64"
            />
            <Input
              size="lg"
              inputMode="decimal"
              defaultValue="12.5"
              trailing="%"
              className="w-28"
            />
            <span className="text-ink-secondary flex items-center gap-1 text-sm">
              <Kbd>⌘</Kbd>
              <Kbd>K</Kbd>
              <span className="ml-1">Kbd</span>
            </span>
          </Specimen>
          <Specimen
            label="Segmented control"
            note="period, return type, chart mode — arrow keys move the selection"
          >
            <SegmentedDemos />
          </Specimen>
        </Section>

        <Section id="navigation" title="Navigation">
          <Specimen label="Tabs">
            <TabsDemos />
          </Specimen>
          <Specimen
            label="LinkTabs"
            note="the URL holds the state — try them, then reload"
            className="flex flex-col items-start gap-5"
          >
            <LinkTabs
              aria-label="Example sections"
              param="tab"
              className="w-full"
              tabs={[
                { href: "/dev/styleguide#navigation", label: "Created", count: 4 },
                { href: "/dev/styleguide?tab=following#navigation", label: "Following", count: 12 },
                { href: "/dev/styleguide?tab=saved#navigation", label: "Saved" },
              ]}
            />
            <LinkTabs
              aria-label="Example views"
              param="view"
              variant="segmented"
              tabs={[
                { href: "/dev/styleguide#navigation", label: "Cards" },
                { href: "/dev/styleguide?view=table#navigation", label: "Table" },
              ]}
            />
          </Specimen>
          <Specimen label="Pagination" className="flex flex-col items-start gap-4">
            <Pagination
              page={4}
              pageCount={12}
              hrefFor={(p) => `/dev/styleguide?page=${p}#navigation`}
            />
          </Specimen>
        </Section>

        <Section
          id="overlays"
          title="Overlays"
          intro="All trap focus, close on Escape and return focus to their trigger."
        >
          <Specimen label="Dialog · Sheet · ResponsiveDialog · DropdownMenu · Popover · Tooltip · ConfirmDialog">
            <OverlayDemos />
          </Specimen>
          <Specimen label="Toasts">
            <ToastDemos />
          </Specimen>
        </Section>

        <Section id="data" title="Data display">
          <Specimen
            label="DataBadge"
            note="tap one: each explains its term and links to the About pages"
            className="flex flex-wrap items-center gap-2"
          >
            <DataBadge kind="demo" />
            <DataBadge kind="backtest" />
            <DataBadge kind="live" />
            <DataBadge kind="delayed" delayMinutes={15} />
            <DataBadge kind="price-return" />
            <DataBadge kind="total-return" />
            <DataBadge kind="example" />
            <Separator orientation="vertical" className="mx-1 h-5 self-center" />
            <DataBadge kind="total-return" short size="sm" />
            <DataBadge kind="price-return" short size="sm" />
            <DataBadge kind="demo" short size="sm" interactive={false} />
          </Specimen>
          <div className="grid gap-8 lg:grid-cols-2">
            <Specimen
              label="Delta"
              note="sign + arrow + colour; “—” when there is no data"
              className="flex flex-col gap-3"
            >
              <div className="flex flex-wrap items-center gap-x-6 gap-y-2">
                <Delta value={0.0241} />
                <Delta value={-0.0107} />
                <Delta value={0} />
                <Delta value={null} />
                <Delta value={0.3182} suffix="1Y" />
              </div>
              <div className="flex flex-wrap items-center gap-3">
                <Delta value={0.0241} variant="pill" />
                <Delta value={-0.0107} variant="pill" />
                <Delta value={0.00001} variant="pill" />
                <Delta value={0.1265} size="lg" />
                <Delta value={-0.0321} size="xs" hideArrow />
              </div>
            </Specimen>
            <Specimen label="Badge" className="flex flex-wrap items-center gap-2">
              <Badge>Neutral</Badge>
              <Badge variant="outline">Outline</Badge>
              <Badge variant="accent" icon={<Star />}>
                Editor’s pick
              </Badge>
              <Badge variant="gain">Published</Badge>
              <Badge variant="loss">Removed</Badge>
              <Badge variant="warning">Draft</Badge>
              <Badge variant="info">New</Badge>
              <Badge variant="solid" size="sm">
                Pro
              </Badge>
              <span data-index-color="plum">
                <Badge variant="index">Index colour</Badge>
              </span>
            </Specimen>
          </div>
          <Specimen label="Stat and StatGroup">
            <Card padding="lg">
              <StatGroup>
                <Stat
                  size="lg"
                  label="Index level"
                  value="1,284.07"
                  sub={<Delta value={0.0124} suffix="today" />}
                  badge={<DataBadge kind="demo" short size="sm" />}
                />
                <Stat label="1Y return" value="+31.82%" sub="total return" />
                <Stat label="Volatility" value="18.40%" sub="annualised" />
                <Stat label="Max drawdown" value="−12.63%" />
                <Stat label="5Y return" value="—" sub="Not enough history" />
              </StatGroup>
            </Card>
          </Specimen>
          <Specimen label="Chips and filter chips">
            <ChipDemos />
          </Specimen>
          <Specimen
            label="Avatar"
            note="image, or initials on the profile’s colour"
            className="flex flex-wrap items-end gap-4"
          >
            <Avatar name="Ana Souza" color="plum" size="2xl" />
            <Avatar name="Marcus Lee" color="teal" size="xl" />
            <Avatar name="Priya Raman" color="amber" size="lg" />
            <Avatar name="Indexator" color="cobalt" />
            <Avatar name="Tom O’Neil" size="sm" />
            <Avatar name="Zoë" size="xs" />
          </Specimen>
          <Specimen
            label="Cards in a HorizontalScroller"
            note="Card interactive + CardLink: the whole card is the link, buttons inside stay clickable"
          >
            <HorizontalScroller aria-label="Sample indices">
              {SAMPLE_INDICES.map((index) => (
                <Card
                  key={index.name}
                  interactive
                  data-index-color={index.color}
                  className="flex w-72 flex-col gap-4"
                >
                  <div className="flex items-start justify-between gap-3">
                    <div className="bg-ix-subtle text-ix-ink grid size-10 place-items-center rounded-lg [&_svg]:size-5">
                      {index.icon}
                    </div>
                    <IconButton
                      aria-label={`Save ${index.name}`}
                      size="sm"
                      className="relative z-10 -mt-1 -mr-1"
                    >
                      <Bookmark />
                    </IconButton>
                  </div>
                  <div className="flex flex-col gap-1">
                    <h4 className="display-xs text-ink">
                      <CardLink href="/dev/styleguide#data">{index.name}</CardLink>
                    </h4>
                    <p className="text-ink-secondary line-clamp-2 text-sm">{index.tagline}</p>
                  </div>
                  <div className="border-line mt-auto flex items-end justify-between gap-3 border-t pt-4">
                    <div className="flex flex-col gap-0.5">
                      <span className="text-ink-tertiary text-xs">{index.count} companies</span>
                      <Delta value={index.change} suffix="1D" />
                    </div>
                    <div className="flex flex-col items-end gap-0.5">
                      <span className="text-ink-tertiary text-xs">1Y · TR</span>
                      <Delta value={index.ret} size="md" hideArrow />
                    </div>
                  </div>
                </Card>
              ))}
            </HorizontalScroller>
          </Specimen>
          <div className="grid gap-6 lg:grid-cols-3">
            <Card>
              <CardHeader>
                <div className="flex flex-col gap-1">
                  <CardTitle>Card</CardTitle>
                  <CardDescription>Surface on paper, hairline border.</CardDescription>
                </div>
                <Badge variant="accent">New</Badge>
              </CardHeader>
              <CardFooter>
                <span className="text-ink-tertiary text-sm">CardFooter</span>
                <Button size="sm" variant="secondary">
                  Action
                </Button>
              </CardFooter>
            </Card>
            <Card tone="sunken">
              <CardTitle>Sunken card</CardTitle>
              <CardDescription className="mt-1">
                A quiet well for secondary groupings.
              </CardDescription>
            </Card>
            <Card padding="none" className="overflow-hidden">
              <div className="border-line border-b p-5">
                <CardTitle>No padding</CardTitle>
              </div>
              <div className="bg-sunken text-ink-secondary p-5 text-sm">
                For tables and lists that run edge to edge.
              </div>
            </Card>
          </div>
          <Specimen label="Disclaimer" className="flex flex-col gap-3">
            <Disclaimer withLink />
            <Disclaimer preset="backtest" />
          </Specimen>
        </Section>

        <Section
          id="feedback"
          title="Feedback"
          intro="Every screen has a loading, an empty and an error look."
        >
          <Specimen
            label="Skeletons"
            note="the fallback of every Suspense boundary; match the layout they replace"
            className="grid gap-6 lg:grid-cols-3"
          >
            <SkeletonCard />
            <div className="border-line bg-surface flex flex-col gap-5 rounded-xl border p-5">
              <Skeleton className="h-6 w-40" />
              <SkeletonText lines={4} />
            </div>
            <div className="border-line bg-surface rounded-xl border p-5">
              <SkeletonTable rows={3} columns={3} />
            </div>
          </Specimen>
          <Specimen label="Spinner" className="text-ink-secondary flex items-center gap-5">
            <Spinner size="xs" />
            <Spinner size="sm" />
            <Spinner size="md" />
            <Spinner size="lg" className="text-accent-ink" />
          </Specimen>
          <div className="grid gap-6 lg:grid-cols-2">
            <EmptyState
              framed
              icon={<Bookmark />}
              title="Nothing saved yet"
              body="Save an index to find it here later. Saving is private — creators are not notified."
              action={
                <Button asChild variant="outline">
                  <Link href="/explore">Explore indices</Link>
                </Button>
              }
            />
            <EmptyState
              framed
              size="sm"
              icon={<Search />}
              title="No companies match “zzz”"
              body="Check the spelling, or search by ticker."
            />
          </div>
          <FeedbackDemos />
        </Section>

        <Section
          id="layout"
          title="Layout"
          intro="A page is PageContainer › PageHeader › PageSection(s). Sections are 40px apart (56px on desktop); the content column is at most 1200px."
        >
          <Specimen label="PageHeader">
            <Card padding="lg">
              <PageHeader
                back={{ href: "/dev/styleguide#layout", label: "My Indices" }}
                eyebrow="Technology"
                title="The AI Revolution"
                description="Companies building or benefiting from artificial intelligence, equally weighted and rebalanced every quarter."
                actions={
                  <>
                    <Button variant="outline" leadingIcon={<Share2 />}>
                      Share
                    </Button>
                    <Button leadingIcon={<Plus />}>Follow</Button>
                  </>
                }
              />
            </Card>
          </Specimen>
          <Specimen label="SectionHeader" className="flex flex-col gap-6">
            <SectionHeader
              title="Trending this week"
              description="Most followed in the last seven days."
              href="/explore"
            />
            <SectionHeader
              as="h3"
              title="Sector exposure"
              actions={<DataBadge kind="demo" short size="sm" />}
            />
          </Specimen>
          <Specimen
            label="Demo-data notice"
            note="always present while the demo provider is active; folds to one line on phones"
          >
            <div className="border-line overflow-hidden rounded-xl border">
              <DemoBannerView className="border-b-0" />
            </div>
          </Specimen>
        </Section>
      </main>
    </div>
  );
}
