import type { Metadata } from "next";
import { Suspense } from "react";

import { LibraryView, LibraryViewSkeleton } from "@/components/library/library-view";

export const metadata: Metadata = {
  title: "My indices",
  description:
    "Your personal library on Indexator: the indices you created, follow and saved, your drafts and your collections.",
  robots: { index: false, follow: false },
};

interface Props {
  searchParams: Promise<Record<string, string | string[] | undefined>>;
}

export default function LibraryPage({ searchParams }: Props) {
  return (
    <Suspense fallback={<LibraryViewSkeleton />}>
      <LibraryView searchParams={searchParams} />
    </Suspense>
  );
}
