import { buttonVariants } from "@/components/ui/button";
import type { OAuthProviderId, OAuthProviderInfo } from "@/lib/auth/types";
import { cn } from "@/lib/utils/cn";

/** Single-colour provider marks (currentColor), so they sit calmly in both themes. */
function ProviderMark({ provider }: { provider: OAuthProviderId }) {
  if (provider === "google") {
    return (
      <svg viewBox="0 0 24 24" aria-hidden fill="currentColor">
        <path d="M21.35 11.1H12v2.98h5.38c-.24 1.38-1.62 4.05-5.38 4.05-3.24 0-5.88-2.68-5.88-5.98S8.76 6.17 12 6.17c1.84 0 3.08.79 3.78 1.46l2.58-2.48C16.7 3.6 14.56 2.67 12 2.67 6.85 2.67 2.67 6.85 2.67 12S6.85 21.33 12 21.33c5.39 0 8.96-3.79 8.96-9.12 0-.61-.07-1.08-.15-1.54Z" />
      </svg>
    );
  }
  return (
    <svg viewBox="0 0 24 24" aria-hidden fill="currentColor">
      <path d="M12 2a10 10 0 0 0-3.16 19.49c.5.09.68-.22.68-.48v-1.7c-2.78.6-3.37-1.34-3.37-1.34-.45-1.16-1.11-1.47-1.11-1.47-.91-.62.07-.6.07-.6 1 .07 1.53 1.03 1.53 1.03.9 1.52 2.34 1.08 2.91.83.09-.65.35-1.08.63-1.33-2.22-.25-4.55-1.11-4.55-4.94 0-1.09.39-1.98 1.03-2.68-.1-.25-.45-1.27.1-2.65 0 0 .84-.27 2.75 1.02a9.58 9.58 0 0 1 5 0c1.91-1.3 2.75-1.02 2.75-1.02.55 1.38.2 2.4.1 2.65.64.7 1.03 1.59 1.03 2.68 0 3.84-2.34 4.68-4.57 4.93.36.31.68.92.68 1.85v2.74c0 .27.18.58.69.48A10 10 0 0 0 12 2Z" />
    </svg>
  );
}

export interface OAuthButtonsProps {
  /** From `getEnabledOAuthProviders()`; nothing renders when it is empty. */
  providers: readonly OAuthProviderInfo[];
  /** Safe path to return to after signing in. */
  next: string;
  /** "Continue" reads right on both sign-in and sign-up. */
  verb?: string;
  className?: string;
}

/**
 * "Continue with Google / GitHub" for the providers that are configured, followed by an "or"
 * divider. Plain links: the provider route handler starts the redirect dance.
 */
export function OAuthButtons({
  providers,
  next,
  verb = "Continue with",
  className,
}: OAuthButtonsProps) {
  if (providers.length === 0) return null;
  const query = next === "/" ? "" : `?next=${encodeURIComponent(next)}`;
  return (
    <div className={cn("flex flex-col gap-5", className)}>
      <div className="flex flex-col gap-2">
        {providers.map((provider) => (
          <a
            key={provider.id}
            href={`${provider.href}${query}`}
            className={buttonVariants({ variant: "outline", size: "md", fullWidth: true })}
          >
            <ProviderMark provider={provider.id} />
            {verb} {provider.name}
          </a>
        ))}
      </div>
      <div
        className="text-ink-tertiary flex items-center gap-3 text-sm"
        role="separator"
        aria-label="or"
      >
        <span aria-hidden className="bg-line h-px flex-1" />
        <span aria-hidden>or</span>
        <span aria-hidden className="bg-line h-px flex-1" />
      </div>
    </div>
  );
}
