"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { ChevronDown, FlaskConical } from "lucide-react";

import { cn } from "@/lib/utils/cn";

import { DEMO_BANNER_STORAGE_KEY } from "./theme";

const CHANGE_EVENT = "indexator:demobanner";
const DETAILS_ID = "demo-data-details";

function subscribe(onChange: () => void) {
  window.addEventListener(CHANGE_EVENT, onChange);
  return () => window.removeEventListener(CHANGE_EVENT, onChange);
}

function isCollapsed() {
  return document.documentElement.dataset.demoBanner === "collapsed";
}

function setCollapsed(collapsed: boolean) {
  if (collapsed) document.documentElement.dataset.demoBanner = "collapsed";
  else delete document.documentElement.dataset.demoBanner;
  try {
    if (collapsed) localStorage.setItem(DEMO_BANNER_STORAGE_KEY, "collapsed");
    else localStorage.removeItem(DEMO_BANNER_STORAGE_KEY);
  } catch {
    // Storage can be unavailable (private mode); the notice then simply starts expanded next time.
  }
  window.dispatchEvent(new Event(CHANGE_EVENT));
}

/* Collapsing only exists on phones; from `sm` up the full sentence fits on one line and always shows. */
const whenCollapsedOnPhone = "max-sm:[html[data-demo-banner=collapsed]_&]:hidden";
const whenExpandedOnPhone = "sm:hidden max-sm:[html:not([data-demo-banner=collapsed])_&]:hidden";

/**
 * The standing "this is demo data" notice. It can be folded down to one line on phones, but it
 * never goes away. The collapsed state is an attribute on `<html>` restored by the inline script
 * in the root layout, so there is no flash and no layout shift on load.
 */
export function DemoBannerView({ className }: { className?: string }) {
  const collapsed = useSyncExternalStore(subscribe, isCollapsed, () => false);
  return (
    <aside
      aria-label="Data notice"
      data-slot="demo-data-banner"
      className={cn("border-line bg-sunken text-ink-secondary border-b", className)}
    >
      <div className="px-gutter mx-auto flex max-w-(--content-max) items-start gap-2 py-2 text-xs leading-5 sm:items-center sm:text-sm">
        <FlaskConical aria-hidden className="text-warning mt-0.5 size-4 shrink-0 sm:mt-0" />
        <p className="min-w-0 flex-1">
          <strong className="text-ink font-semibold">Demo data</strong>
          <span className={whenExpandedOnPhone}> · simulated, not real market data</span>
          <span id={DETAILS_ID} className={whenCollapsedOnPhone}>
            {" "}
            — prices and performance are simulated for illustration. Not real market data.{" "}
            <Link href="/about/data" className="link text-ink whitespace-nowrap">
              About the data
            </Link>
          </span>
        </p>
        <button
          type="button"
          aria-expanded={!collapsed}
          aria-controls={DETAILS_ID}
          onClick={() => setCollapsed(!collapsed)}
          className="focus-ring hit-area text-ink-tertiary -my-0.5 -mr-1.5 grid size-6 shrink-0 place-items-center rounded-md sm:hidden"
        >
          <span className="sr-only">
            {collapsed ? "Show the full data notice" : "Shorten the data notice"}
          </span>
          <ChevronDown
            aria-hidden
            className={cn("duration-base size-4 transition-transform", !collapsed && "rotate-180")}
          />
        </button>
      </div>
    </aside>
  );
}
