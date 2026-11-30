"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState } from "react";

import { IndexCover } from "@/components/index";
import { Button, ErrorState, Spinner } from "@/components/ui";
import type { IndexColor } from "@/lib/domain/colors";
import { duplicateIndexAction } from "@/lib/indices/actions";

export interface DuplicateStarterProps {
  slug: string;
  name: string;
  creator: string;
  icon: string;
  color: IndexColor;
}

/**
 * `/create?from=<slug>`: makes the caller's own draft copy of an index once, then opens it in the
 * builder. The copy keeps a link to the original ("Based on … by @…").
 */
export function DuplicateStarter({ slug, name, creator, icon, color }: DuplicateStarterProps) {
  const router = useRouter();
  const started = useRef(false);
  const [error, setError] = useState<string | null>(null);

  const start = useCallback(async () => {
    setError(null);
    const result = await duplicateIndexAction({ slug });
    if (result.ok) {
      router.replace(`/create?draft=${encodeURIComponent(result.id)}&step=name`);
    } else {
      setError(result.error);
    }
  }, [router, slug]);

  useEffect(() => {
    if (started.current) return;
    started.current = true;
    void start();
  }, [start]);

  return (
    <div className="mx-auto flex max-w-md flex-col items-center gap-5 py-16 text-center">
      <IndexCover icon={icon} color={color} size="xl" />
      <div className="flex flex-col gap-2">
        <h1 className="display-sm text-ink">Duplicate {name}</h1>
        <p className="text-base text-ink-secondary">
          Based on {name} by @{creator}. Your copy starts as a private draft that only you can see.
        </p>
      </div>
      {error ? (
        <ErrorState
          title="We could not make your copy"
          body={error}
          onRetry={() => void start()}
          action={
            <Button asChild variant="ghost">
              <Link href={`/i/${slug}`}>Back to the index</Link>
            </Button>
          }
        />
      ) : (
        <div role="status" className="flex items-center gap-3 text-base text-ink-secondary">
          <Spinner size="sm" />
          Making your copy…
        </div>
      )}
    </div>
  );
}
