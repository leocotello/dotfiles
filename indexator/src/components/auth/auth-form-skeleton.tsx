import { Skeleton } from "@/components/ui/skeleton";
import { cn } from "@/lib/utils/cn";

export interface AuthFormSkeletonProps {
  /** Number of labelled inputs. */
  fields?: number;
  /** Also sketch a title block (for screens whose heading depends on request data). */
  heading?: boolean;
  /** Also sketch a row of chips (onboarding). */
  chips?: number;
  className?: string;
}

/** The loading state of an auth form: the same rhythm as the form, so nothing jumps. */
export function AuthFormSkeleton({
  fields = 2,
  heading = false,
  chips = 0,
  className,
}: AuthFormSkeletonProps) {
  return (
    <div role="status" aria-label="Loading" className={cn("flex flex-col gap-6", className)}>
      {heading ? (
        <div className="flex flex-col gap-3">
          <Skeleton className="h-8 w-3/4" />
          <Skeleton className="h-4 w-full" />
        </div>
      ) : null}
      {chips > 0 ? (
        <div className="flex flex-wrap gap-2">
          {Array.from({ length: chips }, (_, index) => (
            <Skeleton
              key={index}
              className="h-10 rounded-full"
              style={{ width: `${88 + ((index * 37) % 64)}px` }}
            />
          ))}
        </div>
      ) : null}
      {Array.from({ length: fields }, (_, index) => (
        <div key={index} className="flex flex-col gap-2">
          <Skeleton className="h-4 w-24" />
          <Skeleton className="h-10 w-full rounded-lg pointer-coarse:h-11" />
        </div>
      ))}
      <Skeleton className="h-10 w-full rounded-lg pointer-coarse:h-11" />
    </div>
  );
}
