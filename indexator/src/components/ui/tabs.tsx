"use client";

import { createContext, Suspense, use } from "react";
import Link from "next/link";
import { usePathname, useSearchParams } from "next/navigation";
import { Tabs as TabsPrimitive } from "radix-ui";

import { cn } from "@/lib/utils/cn";

import { segmentedItem, segmentedTrack } from "./segmented-control";

type TabsVariant = "underline" | "segmented";

const underlineList = "scrollbar-none flex items-center gap-6 overflow-x-auto border-b border-line";
const underlineItem = [
  "focus-ring hit-area -mb-px inline-flex h-11 shrink-0 items-center gap-2 border-b-2 border-transparent text-sm font-medium whitespace-nowrap text-ink-secondary",
  "transition-colors duration-fast hover:text-ink",
  "data-[state=active]:border-ink data-[state=active]:text-ink",
  "aria-[current=page]:border-ink aria-[current=page]:text-ink",
  "disabled:pointer-events-none disabled:text-ink-disabled [&_svg]:size-4",
].join(" ");

const countClass =
  "rounded-full bg-fill px-1.5 text-2xs leading-4 font-medium text-ink-secondary tabular-nums";

/**
 * In-page tabs that keep their state in React. For tabs that should survive a reload, be
 * shareable or be server-rendered per tab, use `LinkTabs`.
 *
 * @example
 * <Tabs defaultValue="holdings">
 *   <TabsList aria-label="Index sections">
 *     <TabsTrigger value="holdings">Holdings</TabsTrigger>
 *     <TabsTrigger value="performance">Performance</TabsTrigger>
 *   </TabsList>
 *   <TabsContent value="holdings">…</TabsContent>
 * </Tabs>
 */
export function Tabs({ className, ...props }: React.ComponentProps<typeof TabsPrimitive.Root>) {
  return (
    <TabsPrimitive.Root
      data-slot="tabs"
      className={cn("flex flex-col gap-6", className)}
      {...props}
    />
  );
}

export interface TabsListProps extends React.ComponentProps<typeof TabsPrimitive.List> {
  variant?: TabsVariant;
  /** Segmented variant only. */
  size?: "sm" | "md";
}

const TabsStyleContext = createContext<{ variant: TabsVariant; size: "sm" | "md" }>({
  variant: "underline",
  size: "md",
});

export function TabsList({
  variant = "underline",
  size = "md",
  className,
  ...props
}: TabsListProps) {
  return (
    <TabsStyleContext value={{ variant, size }}>
      <TabsPrimitive.List
        className={cn(
          variant === "underline" ? underlineList : cn(segmentedTrack(), "self-start"),
          className,
        )}
        {...props}
      />
    </TabsStyleContext>
  );
}

export interface TabsTriggerProps extends React.ComponentProps<typeof TabsPrimitive.Trigger> {
  /** A small count after the label. */
  count?: number;
}

export function TabsTrigger({ className, children, count, ...props }: TabsTriggerProps) {
  const { variant, size } = use(TabsStyleContext);
  return (
    <TabsPrimitive.Trigger
      className={cn(variant === "underline" ? underlineItem : segmentedItem({ size }), className)}
      {...props}
    >
      {children}
      {count !== undefined ? <span className={countClass}>{count}</span> : null}
    </TabsPrimitive.Trigger>
  );
}

export function TabsContent({
  className,
  ...props
}: React.ComponentProps<typeof TabsPrimitive.Content>) {
  return <TabsPrimitive.Content className={cn("outline-none", className)} {...props} />;
}

export interface LinkTab {
  href: string;
  label: React.ReactNode;
  count?: number;
  /**
   * Path tabs only: match the pathname exactly. By default a tab is also active on deeper paths
   * (`/settings/profile` activates `/settings`).
   */
  exact?: boolean;
}

export interface LinkTabsProps extends Omit<React.ComponentProps<"nav">, "children"> {
  tabs: readonly LinkTab[];
  variant?: TabsVariant;
  size?: "sm" | "md";
  /**
   * Compare this search parameter instead of the pathname: with `param="tab"`, the tab whose href
   * carries the current `?tab=` value is active, and a tab whose href has no `tab` is the default.
   */
  param?: string;
  /** Names the navigation for assistive tech ("Library sections"). */
  "aria-label": string;
}

function hrefParts(href: string) {
  const [path, query = ""] = href.split("#")[0].split("?");
  return { path, query: new URLSearchParams(query) };
}

function LinkTabsList({
  tabs,
  variant = "underline",
  size = "md",
  activeHref,
  className,
  ...props
}: Omit<LinkTabsProps, "param"> & { activeHref: string | null }) {
  return (
    <nav
      data-slot="link-tabs"
      className={cn(
        variant === "underline" ? underlineList : cn(segmentedTrack(), "self-start"),
        className,
      )}
      {...props}
    >
      {tabs.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          scroll={false}
          aria-current={tab.href === activeHref ? "page" : undefined}
          className={variant === "underline" ? underlineItem : segmentedItem({ size })}
        >
          {tab.label}
          {tab.count !== undefined ? <span className={countClass}>{tab.count}</span> : null}
        </Link>
      ))}
    </nav>
  );
}

function ActiveLinkTabs({ param, ...props }: LinkTabsProps) {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  let activeHref: string | null = null;
  if (param) {
    const current = searchParams.get(param);
    activeHref =
      props.tabs.find((tab) => hrefParts(tab.href).query.get(param) === current)?.href ?? null;
  } else {
    let bestLength = -1;
    for (const tab of props.tabs) {
      const { path } = hrefParts(tab.href);
      const matches = tab.exact
        ? pathname === path
        : pathname === path || pathname.startsWith(`${path}/`);
      if (matches && path.length > bestLength) {
        bestLength = path.length;
        activeHref = tab.href;
      }
    }
  }
  return <LinkTabsList {...props} activeHref={activeHref} />;
}

/**
 * Tabs driven by the URL: each tab is a link, the active one comes from the pathname (or from a
 * search parameter with `param`). Safe to place in a static shell — it brings its own Suspense
 * boundary and renders the tabs without an active state until the URL is known.
 *
 * @example
 * <LinkTabs aria-label="Library sections" param="tab" tabs={[
 *   { href: "/library", label: "Created", count: 4 },
 *   { href: "/library?tab=following", label: "Following" },
 * ]} />
 */
export function LinkTabs({ param, ...list }: LinkTabsProps) {
  return (
    <Suspense fallback={<LinkTabsList {...list} activeHref={null} />}>
      <ActiveLinkTabs param={param} {...list} />
    </Suspense>
  );
}
