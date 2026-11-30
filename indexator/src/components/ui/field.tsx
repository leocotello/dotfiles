import { cloneElement, useId } from "react";
import { CircleAlert } from "lucide-react";

import { cn } from "@/lib/utils/cn";

import { Label } from "./label";

interface ControlProps {
  id?: string;
  "aria-describedby"?: string;
  "aria-invalid"?: boolean | "true" | "false";
  "aria-required"?: boolean | "true" | "false";
}

export interface FieldProps extends Omit<React.ComponentProps<"div">, "children"> {
  label: React.ReactNode;
  /** Helper text under the control. Stays visible when there is an error. */
  hint?: React.ReactNode;
  /** Validation message (or the first of several). Marks the control invalid. */
  error?: string | string[] | null;
  /** Marks the label "Optional". Fields are required unless marked. */
  optional?: boolean;
  /** Small element on the label row, right aligned (e.g. a "Forgot password?" link). */
  labelAction?: React.ReactNode;
  /** Hide the label visually (it stays available to assistive tech). */
  hideLabel?: boolean;
  /** Exactly one form control: Input, Textarea, Select, Slider… It receives `id` and the ARIA wiring. */
  children: React.ReactElement<ControlProps>;
}

/**
 * Label + control + hint + error, wired together: the label points at the control, and the hint
 * and error are announced with it (`aria-describedby`, `aria-invalid`).
 *
 * @example
 * <Field label="Index name" hint="Up to 60 characters." error={state.fieldErrors?.name}>
 *   <Input name="name" defaultValue={name} />
 * </Field>
 */
export function Field({
  label,
  hint,
  error,
  optional = false,
  labelAction,
  hideLabel = false,
  className,
  children,
  ...props
}: FieldProps) {
  const autoId = useId();
  const id = children.props.id ?? autoId;
  const hintId = `${id}-hint`;
  const errorId = `${id}-error`;
  const message = Array.isArray(error) ? error[0] : error;
  const describedBy =
    cn(children.props["aria-describedby"], hint && hintId, message && errorId) || undefined;

  return (
    <div data-slot="field" className={cn("flex flex-col gap-1.5", className)} {...props}>
      <div className={cn("flex items-baseline justify-between gap-3", hideLabel && "sr-only")}>
        <Label htmlFor={id} optional={optional}>
          {label}
        </Label>
        {labelAction ? <span className="text-sm">{labelAction}</span> : null}
      </div>
      {cloneElement(children, {
        id,
        "aria-describedby": describedBy,
        "aria-invalid": message ? true : children.props["aria-invalid"],
        "aria-required": optional ? undefined : true,
      })}
      {hint ? (
        <p id={hintId} className="text-ink-tertiary text-sm">
          {hint}
        </p>
      ) : null}
      <p id={errorId} aria-live="polite" className={cn("text-loss text-sm", !message && "hidden")}>
        {message ? (
          <span className="inline-flex items-start gap-1.5">
            <CircleAlert aria-hidden className="mt-0.5 size-4 shrink-0" />
            {message}
          </span>
        ) : null}
      </p>
    </div>
  );
}
