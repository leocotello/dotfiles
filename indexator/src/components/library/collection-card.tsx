import { Folder, Globe, Lock } from "lucide-react";

import { IndexCover } from "@/components/index";
import { Badge, Card, CardLink } from "@/components/ui";
import type { CollectionCover, CollectionSummary } from "@/lib/social/types";
import { pluralize } from "@/lib/utils/format";

/** Up to four index covers in a 2×2 tile; empty slots stay as quiet wells. */
export function CoverMosaic({ covers }: { covers: readonly CollectionCover[] }) {
  if (covers.length === 0) {
    return (
      <span
        aria-hidden
        className="flex size-16 shrink-0 items-center justify-center rounded-lg bg-sunken text-ink-tertiary"
      >
        <Folder className="size-6" />
      </span>
    );
  }
  const slots = Array.from({ length: 4 }, (_, i) => covers[i] ?? null);
  return (
    <span aria-hidden className="grid size-16 shrink-0 grid-cols-2 gap-1">
      {slots.map((cover, i) =>
        cover ? (
          <IndexCover
            key={cover.id}
            icon={cover.icon}
            color={cover.color}
            size="sm"
            className="size-7.5 rounded-md"
          />
        ) : (
          <span key={`empty-${i}`} className="size-7.5 rounded-md bg-sunken" />
        ),
      )}
    </span>
  );
}

export function VisibilityBadge({ isPublic }: { isPublic: boolean }) {
  return isPublic ? (
    <Badge variant="outline" size="sm" icon={<Globe aria-hidden />}>
      Public
    </Badge>
  ) : (
    <Badge variant="neutral" size="sm" icon={<Lock aria-hidden />}>
      Private
    </Badge>
  );
}

/** A collection in the library grid: cover mosaic, name, count, visibility and description. */
export function CollectionCard({ collection }: { collection: CollectionSummary }) {
  return (
    <Card interactive padding="md" className="flex h-full flex-col gap-3">
      <div className="flex items-start gap-4">
        <CoverMosaic covers={collection.covers} />
        <div className="flex min-w-0 flex-1 flex-col gap-1">
          <h3 className="line-clamp-2 display-xs break-words text-ink">
            <CardLink href={`/collections/${collection.id}`}>{collection.name}</CardLink>
          </h3>
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-sm text-ink-secondary">
              {pluralize(collection.itemCount, "index", "indices")}
            </span>
            <VisibilityBadge isPublic={collection.isPublic} />
          </div>
        </div>
      </div>
      {collection.description ? (
        <p className="line-clamp-2 text-sm text-pretty text-ink-secondary">
          {collection.description}
        </p>
      ) : null}
    </Card>
  );
}
