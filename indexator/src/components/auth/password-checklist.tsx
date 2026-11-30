import { Check, Circle } from "lucide-react";

import { LIMITS } from "@/lib/domain/validators";
import { cn } from "@/lib/utils/cn";

/** The new-password policy as checkable rules; mirrors `passwordSchema` in `@/lib/domain/validators`. */
export const PASSWORD_RULES = [
  {
    id: "length",
    label: `At least ${LIMITS.passwordMin} characters`,
    test: (value: string) =>
      value.length >= LIMITS.passwordMin && value.length <= LIMITS.passwordMax,
  },
  { id: "letter", label: "A letter", test: (value: string) => /\p{L}/u.test(value) },
  { id: "number", label: "A number", test: (value: string) => /\d/.test(value) },
] as const;

/** Whether `value` satisfies every rule of the new-password policy. */
export function meetsPasswordPolicy(value: string): boolean {
  return PASSWORD_RULES.every((rule) => rule.test(value));
}

export interface PasswordChecklistProps extends React.ComponentProps<"ul"> {
  value: string;
}

/**
 * The password policy as a live checklist. Give it an `id` and add that id to the password
 * input's `aria-describedby`, so screen readers read the rules (and which are met) on focus
 * without announcing every keystroke.
 */
export function PasswordChecklist({ value, className, ...props }: PasswordChecklistProps) {
  return (
    <ul className={cn("flex flex-col gap-1 text-sm", className)} {...props}>
      {PASSWORD_RULES.map((rule) => {
        const met = rule.test(value);
        return (
          <li
            key={rule.id}
            className={cn(
              "duration-fast flex items-center gap-2 transition-colors",
              met ? "text-ink" : "text-ink-tertiary",
            )}
          >
            {met ? (
              <Check aria-hidden className="text-gain size-4 shrink-0" strokeWidth={2.5} />
            ) : (
              <Circle aria-hidden className="size-4 shrink-0 p-[3px]" strokeWidth={2.5} />
            )}
            <span>
              {rule.label}
              <span className="sr-only">{met ? " (done)" : " (not yet)"}</span>
            </span>
          </li>
        );
      })}
    </ul>
  );
}
