"use client";

import { useRouter } from "next/navigation";
import { useTransition } from "react";

import { Select } from "@/components/ui";

import {
  LIBRARY_SORT_LABELS,
  LIBRARY_SORTS,
  libraryHref,
  type LibrarySort,
  type LibraryTab,
} from "./params";

function isSort(value: string): value is LibrarySort {
  return (LIBRARY_SORTS as readonly string[]).includes(value);
}

/** Orders the cards of a library tab; the choice lives in `?sort=` so it survives a reload. */
export function SortSelect({
  tab,
  value,
  options,
}: {
  tab: LibraryTab;
  value: LibrarySort;
  options: readonly LibrarySort[];
}) {
  const router = useRouter();
  const [, startTransition] = useTransition();
  return (
    <Select<LibrarySort>
      aria-label="Sort by"
      size="sm"
      className="w-44"
      value={value}
      options={options.map((sort) => ({ value: sort, label: LIBRARY_SORT_LABELS[sort] }))}
      onValueChange={(next) => {
        if (!isSort(next)) return;
        startTransition(() => router.replace(libraryHref(tab, { sort: next }), { scroll: false }));
      }}
    />
  );
}
