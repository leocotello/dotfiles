"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useMemo, useState } from "react";
import { Check, Plus, Search } from "lucide-react";

import { IndexCover } from "@/components/index";
import {
  Badge,
  Button,
  EmptyState,
  Input,
  ResponsiveDialog,
  ResponsiveDialogBody,
  ResponsiveDialogContent,
  ResponsiveDialogDescription,
  ResponsiveDialogHeader,
  ResponsiveDialogTitle,
  ResponsiveDialogTrigger,
  toast,
} from "@/components/ui";
import type { IndexCardData } from "@/lib/indices/types";
import { addToCollectionAction } from "@/lib/social/actions";

export interface AddCandidate {
  id: string;
  slug: string;
  name: string;
  tagline: string;
  icon: IndexCardData["icon"];
  color: IndexCardData["color"];
  creator: string;
  visibility: IndexCardData["visibility"];
  sources: ("yours" | "following" | "saved")[];
}

const SOURCE_LABELS: Record<AddCandidate["sources"][number], string> = {
  yours: "Yours",
  following: "Following",
  saved: "Saved",
};

function fold(text: string) {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

/**
 * Adds indices to a collection from the ones the user follows, saved or built. The list is a
 * snapshot taken when the dialog opens, so rows stay put (marked "Added") while the page refreshes.
 */
export function AddIndicesDialog({
  collectionId,
  candidates,
}: {
  collectionId: string;
  candidates: AddCandidate[];
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [snapshot, setSnapshot] = useState(candidates);
  const [query, setQuery] = useState("");
  const [added, setAdded] = useState<ReadonlySet<string>>(new Set());
  const [pending, setPending] = useState<string | null>(null);
  const [status, setStatus] = useState("");

  function onOpenChange(next: boolean) {
    setOpen(next);
    if (next) {
      setSnapshot(candidates);
      setQuery("");
      setAdded(new Set());
      setStatus("");
    }
  }

  const shown = useMemo(() => {
    const words = fold(query).split(/\s+/).filter(Boolean);
    if (words.length === 0) return snapshot;
    return snapshot.filter((candidate) => {
      const text = fold(`${candidate.name} ${candidate.tagline} ${candidate.creator}`);
      return words.every((word) => text.includes(word));
    });
  }, [snapshot, query]);

  async function add(candidate: AddCandidate) {
    setPending(candidate.id);
    try {
      const result = await addToCollectionAction({ collectionId, indexId: candidate.id });
      if (!result.ok) {
        toast.error(result.error);
        return;
      }
      setAdded((previous) => new Set(previous).add(candidate.id));
      setStatus(`Added “${candidate.name}”.`);
      router.refresh();
    } finally {
      setPending(null);
    }
  }

  return (
    <ResponsiveDialog open={open} onOpenChange={onOpenChange}>
      <ResponsiveDialogTrigger asChild>
        <Button leadingIcon={<Plus aria-hidden />}>Add indices</Button>
      </ResponsiveDialogTrigger>
      <ResponsiveDialogContent size="md">
        <ResponsiveDialogHeader>
          <ResponsiveDialogTitle>Add indices</ResponsiveDialogTitle>
          <ResponsiveDialogDescription>
            Choose from the indices you follow, saved or built yourself.
          </ResponsiveDialogDescription>
        </ResponsiveDialogHeader>
        <ResponsiveDialogBody className="flex min-h-0 flex-col gap-4">
          {snapshot.length > 0 ? (
            <Input
              type="search"
              aria-label="Filter indices"
              placeholder="Filter by name or creator"
              leading={<Search aria-hidden />}
              value={query}
              onChange={(event) => setQuery(event.target.value)}
            />
          ) : null}
          <p aria-live="polite" className="sr-only">
            {status}
          </p>
          {snapshot.length === 0 ? (
            <EmptyState
              size="sm"
              title="Nothing left to add"
              body="Every index you follow, saved or built is already here. Follow or save more from Explore."
              action={
                <Button asChild variant="outline">
                  <Link href="/explore">Explore indices</Link>
                </Button>
              }
            />
          ) : shown.length === 0 ? (
            <p className="text-ink-secondary py-6 text-center text-sm">
              No index matches “{query}”.
            </p>
          ) : (
            <ul className="divide-line -mx-1 flex max-h-[50dvh] flex-col divide-y overflow-y-auto px-1">
              {shown.map((candidate) => {
                const isAdded = added.has(candidate.id);
                return (
                  <li key={candidate.id} className="flex items-center gap-3 py-3">
                    <IndexCover icon={candidate.icon} color={candidate.color} size="sm" />
                    <div className="flex min-w-0 flex-1 flex-col gap-1">
                      <span className="text-ink truncate text-sm font-medium">
                        {candidate.name}
                      </span>
                      <span className="flex flex-wrap items-center gap-1.5">
                        <span className="text-ink-tertiary truncate text-xs">
                          {candidate.creator}
                        </span>
                        {candidate.sources.map((source) => (
                          <Badge key={source} size="sm" variant="neutral">
                            {SOURCE_LABELS[source]}
                          </Badge>
                        ))}
                        {candidate.visibility === "private" ? (
                          <Badge size="sm" variant="outline">
                            Private
                          </Badge>
                        ) : null}
                      </span>
                    </div>
                    {isAdded ? (
                      <span className="text-gain inline-flex h-11 items-center gap-1 text-sm font-medium">
                        <Check aria-hidden className="size-4" />
                        Added
                      </span>
                    ) : (
                      <Button
                        variant="outline"
                        size="sm"
                        loading={pending === candidate.id}
                        disabled={pending !== null && pending !== candidate.id}
                        onClick={() => add(candidate)}
                        aria-label={`Add “${candidate.name}”`}
                      >
                        Add
                      </Button>
                    )}
                  </li>
                );
              })}
            </ul>
          )}
        </ResponsiveDialogBody>
      </ResponsiveDialogContent>
    </ResponsiveDialog>
  );
}
