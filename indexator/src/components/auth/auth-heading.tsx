import { cn } from "@/lib/utils/cn";

export interface AuthHeadingProps extends Omit<React.ComponentProps<"div">, "title"> {
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Small icon tile above the title, for state screens ("Check your email"). */
  icon?: React.ReactNode;
  /** Focus target for screens that replace a form (the heading receives focus). */
  headingRef?: React.Ref<HTMLHeadingElement>;
}

/** The title block at the top of every auth screen. */
export function AuthHeading({
  title,
  description,
  icon,
  headingRef,
  className,
  ...props
}: AuthHeadingProps) {
  return (
    <div className={cn("flex flex-col gap-2", className)} {...props}>
      {icon ? (
        <span className="bg-accent-subtle text-accent-ink mb-3 grid size-11 place-items-center rounded-xl [&_svg]:size-5">
          {icon}
        </span>
      ) : null}
      <h1
        ref={headingRef}
        tabIndex={headingRef ? -1 : undefined}
        className="display-md text-ink text-balance outline-none"
      >
        {title}
      </h1>
      {description ? (
        <p className="text-ink-secondary text-base text-pretty">{description}</p>
      ) : null}
    </div>
  );
}
