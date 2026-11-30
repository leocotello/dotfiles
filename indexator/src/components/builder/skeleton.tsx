import { Skeleton } from "@/components/ui";

/** The builder's loading state: header, progress, one step's fields and the summary rail. */
export function BuilderSkeleton() {
  return (
    <div
      aria-busy="true"
      aria-label="Loading the builder"
      className="lg:grid lg:grid-cols-[minmax(0,1fr)_18rem] lg:gap-10 xl:grid-cols-[minmax(0,1fr)_20rem] xl:gap-14"
    >
      <div className="flex flex-col gap-6">
        <Skeleton className="h-3 w-40" />
        <div className="grid grid-cols-5 gap-1.5">
          {Array.from({ length: 5 }, (_, index) => (
            <Skeleton key={index} className="h-9 rounded-md" />
          ))}
        </div>
        <div className="flex flex-col gap-2">
          <Skeleton className="h-8 w-56" />
          <Skeleton className="h-4 w-72 max-w-full" />
        </div>
        <div className="flex flex-col gap-5">
          <Skeleton className="h-11 w-full rounded-lg" />
          <Skeleton className="h-20 w-full rounded-lg" />
          <Skeleton className="h-28 w-full rounded-lg" />
          <Skeleton className="h-11 w-full rounded-lg" />
        </div>
      </div>
      <div className="hidden lg:block">
        <Skeleton className="h-80 w-full rounded-2xl" />
      </div>
    </div>
  );
}
