"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Copy } from "lucide-react";

import { Button, IconButton, type ButtonProps } from "./button";

export interface CopyButtonProps extends Omit<
  ButtonProps,
  "onClick" | "children" | "loading" | "asChild" | "leadingIcon"
> {
  /** The text placed on the clipboard. */
  value: string;
  /** What is being copied, as a verb phrase: "Copy link". Also the accessible name. */
  label?: string;
  /** Shown for two seconds after copying. */
  copiedLabel?: string;
  /** Render just the icon (the label stays as the accessible name and tooltip). */
  iconOnly?: boolean;
  /** Called after a successful copy (e.g. to show a toast). */
  onCopied?: () => void;
}

/**
 * Copies a value to the clipboard and confirms it in place (icon and label change, and the
 * change is announced).
 *
 * @example <CopyButton value={shareUrl} label="Copy link" />
 */
export function CopyButton({
  value,
  label = "Copy",
  copiedLabel = "Copied",
  iconOnly = false,
  onCopied,
  variant = "outline",
  size,
  ...props
}: CopyButtonProps) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  async function copy() {
    try {
      await navigator.clipboard.writeText(value);
    } catch {
      return;
    }
    setCopied(true);
    onCopied?.();
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 2000);
  }

  const icon = copied ? <Check aria-hidden className="text-gain" /> : <Copy aria-hidden />;
  const status = (
    <span role="status" className="sr-only">
      {copied ? copiedLabel : ""}
    </span>
  );

  if (iconOnly) {
    return (
      <>
        <IconButton
          aria-label={label}
          tooltip={copied ? copiedLabel : label}
          variant={variant}
          size={size}
          onClick={copy}
          {...props}
        >
          {icon}
        </IconButton>
        {status}
      </>
    );
  }
  return (
    <>
      <Button variant={variant} size={size} leadingIcon={icon} onClick={copy} {...props}>
        {copied ? copiedLabel : label}
      </Button>
      {status}
    </>
  );
}
