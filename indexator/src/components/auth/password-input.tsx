"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";

import { Input, type InputProps } from "@/components/ui/input";

export type PasswordInputProps = Omit<InputProps, "type" | "trailing">;

/**
 * A password field with a show/hide toggle. Pass `autoComplete="current-password"` on sign-in
 * forms and `"new-password"` wherever a password is chosen.
 *
 * @example <Field label="Password"><PasswordInput name="password" autoComplete="current-password" /></Field>
 */
export function PasswordInput({ id, ...props }: PasswordInputProps) {
  const [visible, setVisible] = useState(false);
  return (
    <Input
      id={id}
      type={visible ? "text" : "password"}
      autoCapitalize="none"
      autoCorrect="off"
      spellCheck={false}
      {...props}
      trailing={
        <button
          type="button"
          aria-label={visible ? "Hide password" : "Show password"}
          aria-pressed={visible}
          aria-controls={id}
          onClick={() => setVisible((value) => !value)}
          className="focus-ring hit-area text-ink-tertiary duration-fast hover:bg-fill hover:text-ink grid size-8 place-items-center rounded-md transition-colors"
        >
          {visible ? <EyeOff aria-hidden /> : <Eye aria-hidden />}
        </button>
      }
    />
  );
}
