"use client";

import { useActionState } from "react";
import { FlaskConical } from "lucide-react";

import { Button } from "@/components/ui/button";
import { demoSignInAction } from "@/lib/auth/actions";
import type { ActionResult } from "@/lib/auth/types";

import { FormAlert } from "./form-alert";

/**
 * One-click sign-in to the shared sample account. Render it only when `isDemoLoginEnabled()`.
 */
export function DemoSignIn({ next }: { next: string }) {
  const [state, action, pending] = useActionState<ActionResult | null, FormData>(
    demoSignInAction,
    null,
  );
  return (
    <form action={action} className="flex flex-col gap-3">
      <input type="hidden" name="next" value={next} />
      <Button
        type="submit"
        variant="secondary"
        fullWidth
        loading={pending}
        leadingIcon={<FlaskConical aria-hidden />}
      >
        Explore with the demo account
      </Button>
      <p className="text-ink-tertiary text-center text-sm text-pretty">
        A shared sample account anyone can use to look around. Keep personal details out of it.
      </p>
      {state && !state.ok ? <FormAlert>{state.error}</FormAlert> : null}
    </form>
  );
}
