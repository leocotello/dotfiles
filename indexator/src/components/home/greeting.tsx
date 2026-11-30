"use client";

import { useSyncExternalStore } from "react";

import { dayPartOf, type DayPart } from "./day-part";

const noop = () => () => {};

/**
 * "Good morning, Ana". The server renders the part of the day from the request-time clock (UTC,
 * as it cannot know the reader's time zone); after hydration the browser's local hour takes over.
 * `useSyncExternalStore` keeps the two from producing a hydration mismatch.
 */
export function Greeting({ firstName, serverDayPart }: { firstName: string; serverDayPart: DayPart }) {
  const part = useSyncExternalStore(
    noop,
    () => dayPartOf(new Date().getHours()),
    () => serverDayPart,
  );
  return (
    <h1 className="display-lg text-ink text-balance">
      Good {part}, {firstName}
    </h1>
  );
}
