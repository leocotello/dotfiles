"use client";

import { useEffect, useRef } from "react";
import { CircleAlert, CircleCheck, Info } from "lucide-react";

import { cn } from "@/lib/utils/cn";

const TONES = {
  error: {
    icon: CircleAlert,
    className: "border-loss/30 bg-loss-subtle text-ink",
    iconClass: "text-loss",
  },
  success: {
    icon: CircleCheck,
    className: "border-gain/30 bg-gain-subtle text-ink",
    iconClass: "text-gain",
  },
  info: { icon: Info, className: "border-info/30 bg-info-subtle text-ink", iconClass: "text-info" },
} as const;

export interface FormAlertProps extends Omit<React.ComponentProps<"div">, "role"> {
  tone?: keyof typeof TONES;
}

/**
 * A form-level message (a failed sign-in, a rate limit, a notice carried in the URL). Errors use
 * `role="alert"` so they are announced as soon as they appear; give it a `key` that changes per
 * submission so a repeated error is announced again.
 */
export function FormAlert({ tone = "error", className, children, ...props }: FormAlertProps) {
  const { icon: Icon, className: toneClass, iconClass } = TONES[tone];
  const ref = useRef<HTMLDivElement>(null);
  useEffect(() => {
    // On long forms (sign-up on a phone) the alert can appear above the fold.
    ref.current?.scrollIntoView({ block: "nearest", behavior: "smooth" });
  }, []);
  return (
    <div
      ref={ref}
      role={tone === "error" ? "alert" : "status"}
      className={cn(
        "flex items-start gap-2.5 rounded-lg border px-3.5 py-3 text-sm text-pretty",
        toneClass,
        className,
      )}
      {...props}
    >
      <Icon aria-hidden className={cn("mt-px size-4 shrink-0", iconClass)} />
      <div className="min-w-0 flex-1">{children}</div>
    </div>
  );
}
