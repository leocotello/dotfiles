"use client";

import { useState, useTransition } from "react";

import { Switch } from "@/components/ui";
import { updatePreferencesAction } from "@/lib/auth/actions";
import {
  NOTIFICATION_TYPE_LABELS,
  NOTIFICATION_TYPES,
  type NotificationType,
} from "@/lib/domain/notifications";

import { SaveStatus, useSaveState } from "./save-status";

/** Settings → Notifications: one switch per notification type, saved as it is flipped. */
export function NotificationsForm({ initial }: { initial: Record<NotificationType, boolean> }) {
  const [toggles, setToggles] = useState(initial);
  const [state, setState] = useSaveState();
  const [, startTransition] = useTransition();

  function change(type: NotificationType, on: boolean) {
    setToggles((current) => ({ ...current, [type]: on }));
    setState({ status: "saving" });
    startTransition(async () => {
      const result = await updatePreferencesAction({ notifications: { [type]: on } }).catch(
        () => null,
      );
      if (result?.ok) {
        setToggles(result.preferences.notifications);
        setState({ status: "saved" });
      } else {
        setToggles((current) => ({ ...current, [type]: !on }));
        setState({
          status: "error",
          message: result?.error ?? "This setting could not be saved. Please try again.",
        });
      }
    });
  }

  return (
    <div className="flex flex-col gap-4">
      <ul className="flex flex-col divide-y divide-line">
        {NOTIFICATION_TYPES.map((type) => (
          <li key={type} className="py-3 first:pt-0">
            <Switch
              trailing
              checked={toggles[type]}
              onCheckedChange={(on) => change(type, on)}
              label={NOTIFICATION_TYPE_LABELS[type].label}
              description={NOTIFICATION_TYPE_LABELS[type].description}
            />
          </li>
        ))}
      </ul>
      <SaveStatus state={state} />
    </div>
  );
}
