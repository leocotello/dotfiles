import { IndexCardSkeleton } from "@/components/index";
import { PageContainer } from "@/components/layout/page";
import { Skeleton } from "@/components/ui";

/**
 * What `/` shows while the session is read. Most first visits are guests, so it has the guest
 * hero's footprint: headline, sentence, two actions and the example index card.
 */
export function HomeSkeleton() {
  return (
    <PageContainer>
      <div role="status" className="flex flex-col gap-8 lg:gap-10">
        <span className="sr-only">Loading</span>
        <div className="flex max-w-3xl flex-col gap-5">
          <Skeleton className="h-12 w-11/12 sm:h-16" />
          <div className="flex flex-col gap-2">
            <Skeleton className="h-4.5 w-full max-w-2xl" />
            <Skeleton className="h-4.5 w-2/3" />
          </div>
          <div className="flex flex-col gap-3 sm:flex-row">
            <Skeleton className="h-12 w-full rounded-lg sm:w-56" />
            <Skeleton className="h-12 w-full rounded-lg sm:w-44" />
          </div>
        </div>
        <IndexCardSkeleton variant="feature" />
      </div>
    </PageContainer>
  );
}
