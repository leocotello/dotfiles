"use client";

import { Toaster as SonnerToaster, type ToasterProps } from "sonner";
import { CircleAlert, CircleCheck, Info, TriangleAlert } from "lucide-react";

import { Spinner } from "./spinner";

/**
 * The toast outlet, mounted once in the root layout. It is styled entirely from design tokens,
 * so it follows the theme without knowing about it, and it clears the mobile tab bar.
 * Trigger toasts with the helpers in `@/components/ui/toast`.
 */
export function Toaster(props: ToasterProps) {
  return (
    <SonnerToaster
      position="bottom-right"
      gap={8}
      offset={24}
      mobileOffset={{ bottom: "calc(var(--bottom-chrome) + 12px)", left: 12, right: 12 }}
      icons={{
        success: <CircleCheck className="text-gain size-[1.125rem]" />,
        error: <CircleAlert className="text-loss size-[1.125rem]" />,
        warning: <TriangleAlert className="text-warning size-[1.125rem]" />,
        info: <Info className="text-info size-[1.125rem]" />,
        loading: <Spinner size="sm" label={null} className="text-ink-secondary" />,
      }}
      toastOptions={{
        classNames: {
          toast: "font-sans! text-sm! shadow-md! rounded-xl! gap-2.5!",
          title: "font-medium! text-ink!",
          description: "text-ink-secondary!",
          actionButton: "rounded-md! bg-ink! text-ink-inverse! font-medium!",
          cancelButton: "rounded-md! bg-fill! text-ink!",
        },
      }}
      style={
        {
          "--normal-bg": "var(--raised)",
          "--normal-text": "var(--ink)",
          "--normal-border": "var(--line)",
          "--border-radius": "var(--radius-xl)",
          zIndex: "var(--z-toast)",
        } as React.CSSProperties
      }
      {...props}
    />
  );
}
