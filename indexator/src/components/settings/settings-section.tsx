import { Card } from "@/components/ui";
import { cn } from "@/lib/utils/cn";

/** The settings sections, in page order: anchor id and navigation label. */
export const SETTINGS_SECTIONS = [
  { id: "profile", label: "Profile" },
  { id: "preferences", label: "Preferences" },
  { id: "notifications", label: "Notifications" },
  { id: "security", label: "Security" },
  { id: "plan", label: "Plan" },
  { id: "danger-zone", label: "Danger zone" },
] as const;

export type SettingsSectionId = (typeof SETTINGS_SECTIONS)[number]["id"];

/** One anchored settings card with its own heading. */
export function SettingsSection({
  id,
  title,
  description,
  tone = "default",
  children,
}: {
  id: SettingsSectionId;
  title: string;
  description?: React.ReactNode;
  tone?: "default" | "danger";
  children: React.ReactNode;
}) {
  const headingId = `${id}-heading`;
  return (
    <section id={id} aria-labelledby={headingId} className="scroll-mt-24">
      <Card
        padding="lg"
        className={cn("flex flex-col gap-6", tone === "danger" && "border-loss/40")}
      >
        <div className="flex flex-col gap-1">
          <h2 id={headingId} className="heading-md text-ink">
            {title}
          </h2>
          {description ? (
            <p className="text-sm text-pretty text-ink-secondary">{description}</p>
          ) : null}
        </div>
        {children}
      </Card>
    </section>
  );
}

/** A quiet notice in place of controls the shared demo account may not use. */
export function SampleAccountNotice({ children }: { children: React.ReactNode }) {
  return (
    <p
      role="note"
      className="rounded-lg border border-info/30 bg-info-subtle px-3.5 py-3 text-sm text-pretty text-ink"
    >
      {children}
    </p>
  );
}
