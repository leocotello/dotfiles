"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Link2 } from "lucide-react";

import { Button, toast } from "@/components/ui";

/** Copies the absolute profile URL (built from the current origin) to the clipboard. */
export function ShareProfileButton({ username }: { username: string }) {
  const [copied, setCopied] = useState(false);
  const timer = useRef<number | undefined>(undefined);
  useEffect(() => () => window.clearTimeout(timer.current), []);

  async function copy() {
    const url = `${window.location.origin}/u/${encodeURIComponent(username)}`;
    try {
      await navigator.clipboard.writeText(url);
      setCopied(true);
      toast.success("Profile link copied");
      window.clearTimeout(timer.current);
      timer.current = window.setTimeout(() => setCopied(false), 2000);
    } catch {
      toast.error(`Copy failed. The link is ${url}`);
    }
  }

  return (
    <Button
      variant="outline"
      onClick={copy}
      leadingIcon={copied ? <Check aria-hidden /> : <Link2 aria-hidden />}
    >
      <span aria-live="polite">{copied ? "Link copied" : "Copy profile link"}</span>
    </Button>
  );
}
