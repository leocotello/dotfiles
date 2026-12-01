"use client";

import { ArrowRight, Plus } from "lucide-react";
import Link from "next/link";
import { useEffect, useId, useRef, useState, useSyncExternalStore } from "react";

import { IndexCover, ShareDialog } from "@/components/index";
import { Button, CopyButton, toast } from "@/components/ui";
import type { IndexColor } from "@/lib/domain/colors";
import type { IndexVisibility } from "@/lib/domain/methodology";
import { setVisibilityAction } from "@/lib/indices/actions";

export interface PublishedIndex {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  visibility: IndexVisibility;
  icon: string;
  color: IndexColor;
}

const noop = () => () => {};

/** The page after publishing: the index's address, sharing, and where to go next. */
export function PublishSuccess({ index }: { index: PublishedIndex }) {
  const [visibility, setVisibility] = useState(index.visibility);
  const origin = useSyncExternalStore(
    noop,
    () => window.location.origin,
    () => "",
  );
  const path = `/i/${index.slug}`;
  const url = `${origin}${path}`;
  const isPublic = visibility === "public";
  const headingRef = useRef<HTMLHeadingElement>(null);
  const statusId = useId();

  // Every builder step moves focus to its heading; so does the last one, which also tells a screen
  // reader that publishing worked.
  useEffect(() => {
    headingRef.current?.focus({ preventScroll: true });
  }, []);

  async function makePublic() {
    const result = await setVisibilityAction({ id: index.id, visibility: "public" });
    if (result.ok) {
      setVisibility("public");
      toast.success("Your index is now public.");
    } else {
      toast.error(result.error);
    }
  }

  return (
    <div className="mx-auto flex w-full max-w-xl flex-col items-center gap-6 py-10 text-center lg:py-16">
      <IndexCover icon={index.icon} color={index.color} size="xl" />
      <div className="flex flex-col gap-2">
        <p id={statusId} className="eyebrow text-accent-ink">
          {isPublic ? "Published" : "Published privately"}
        </p>
        <h1
          ref={headingRef}
          tabIndex={-1}
          aria-describedby={statusId}
          className="display-md text-ink outline-none"
        >
          {index.name}
        </h1>
        <p className="text-base text-ink-secondary">
          {isPublic
            ? "Your index is live. Anyone with the link can view, follow and share it."
            : "Only you can open it. Make it public whenever you are ready to share it."}
        </p>
      </div>

      <div className="flex w-full items-center gap-2 rounded-xl border border-line bg-surface p-2 pl-4">
        <Link
          href={path}
          data-testid="published-link"
          className="min-w-0 flex-1 truncate link text-left font-mono text-sm text-ink"
        >
          {origin ? url.replace(/^https?:\/\//, "") : path}
        </Link>
        <CopyButton value={url} label="Copy link" />
      </div>

      <div className="flex w-full flex-col gap-2 sm:flex-row sm:justify-center">
        <Button asChild trailingIcon={<ArrowRight />}>
          <Link href={path}>View index</Link>
        </Button>
        <ShareDialog
          index={{
            slug: index.slug,
            name: index.name,
            tagline: index.tagline,
            visibility,
            status: "published",
          }}
          url={origin ? url : undefined}
          onMakePublic={makePublic}
        />
        <Button asChild variant="ghost" leadingIcon={<Plus />}>
          <Link href="/create">Create another</Link>
        </Button>
      </div>
      <p className="text-xs text-ink-tertiary">
        Performance before today is a backtest. A thematic basket for tracking an idea, not an
        investment product.
      </p>
    </div>
  );
}
