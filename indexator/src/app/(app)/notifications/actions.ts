"use server";

import { z } from "zod";

import { getViewer } from "@/lib/auth";
import { listNotifications } from "@/lib/social";
import type { NotificationPage } from "@/lib/social/types";

const input = z.strictObject({ cursor: z.string().min(1).max(200) });

/** The next page of the signed-in person's notifications ("Load more"); `null` for guests. */
export async function loadNotificationsAction(value: unknown): Promise<NotificationPage | null> {
  const parsed = input.safeParse(value);
  if (!parsed.success) return null;
  const viewer = await getViewer();
  if (!viewer) return null;
  return listNotifications(viewer.id, { cursor: parsed.data.cursor });
}
