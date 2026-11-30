import Link from "next/link";
import { ArrowRight, Mail } from "lucide-react";

import { Badge, Button, Skeleton, SkeletonText } from "@/components/ui";
import { listLinkedOAuthProviders, requireUser } from "@/lib/auth";
import { PLANS } from "@/lib/billing";

import { DeleteAccount } from "./delete-account";
import { NotificationsForm } from "./notifications-form";
import { PreferencesForm } from "./preferences-form";
import { ProfileForm } from "./profile-form";
import { PasswordForm } from "./security-form";
import { SampleAccountNotice, SETTINGS_SECTIONS, SettingsSection } from "./settings-section";

/** In-page navigation to the anchored settings cards (sticky beside them on desktop). */
export function SettingsNav() {
  return (
    <nav aria-label="Settings sections" className="lg:sticky lg:top-24 lg:self-start">
      <ul className="flex flex-wrap gap-2 lg:flex-col lg:gap-1">
        {SETTINGS_SECTIONS.map((section) => (
          <li key={section.id}>
            <a
              href={`#${section.id}`}
              className="hit-area inline-flex min-h-11 items-center rounded-full border border-line px-4 text-sm text-ink-secondary focus-ring hover:bg-fill-hover hover:text-ink lg:w-full lg:rounded-lg lg:border-transparent lg:px-3"
            >
              {section.label}
            </a>
          </li>
        ))}
      </ul>
    </nav>
  );
}

/** Every settings card of the signed-in user. Redirects guests to sign in. */
export async function SettingsView() {
  const user = await requireUser("/settings");
  const providers = await listLinkedOAuthProviders(user.id);
  const plan = PLANS[user.plan];
  const sample = user.isSample;

  return (
    <div className="flex min-w-0 flex-col gap-6">
      <SettingsSection
        id="profile"
        title="Profile"
        description="How you appear on your profile, your indices and your comments."
      >
        <ProfileForm user={user} />
      </SettingsSection>

      <SettingsSection
        id="preferences"
        title="Preferences"
        description="Appearance and defaults. Changes are saved as you make them."
      >
        <PreferencesForm user={user} />
      </SettingsSection>

      <SettingsSection
        id="notifications"
        title="Notifications"
        description="Choose what you are notified about on Indexator."
      >
        <NotificationsForm initial={user.preferences.notifications} />
      </SettingsSection>

      <SettingsSection id="security" title="Security" description="How you sign in.">
        <dl className="flex flex-col gap-3 text-sm">
          <div className="flex flex-col gap-0.5">
            <dt className="text-ink-tertiary">Email</dt>
            <dd className="flex items-center gap-2 break-all text-ink">
              <Mail aria-hidden className="size-4 shrink-0 text-ink-tertiary" />
              {user.email}
            </dd>
          </div>
          <div className="flex flex-col gap-1">
            <dt className="text-ink-tertiary">Sign-in methods</dt>
            <dd className="flex flex-wrap gap-2">
              {user.hasPassword ? <Badge variant="outline">Email and password</Badge> : null}
              {providers.map((provider) => (
                <Badge key={provider.id} variant="outline">
                  {provider.name}
                </Badge>
              ))}
              {!user.hasPassword && providers.length === 0 ? (
                <span className="text-ink-secondary">No sign-in method is set up yet.</span>
              ) : null}
            </dd>
          </div>
        </dl>
        <div className="border-t border-line pt-6">
          {sample ? (
            <SampleAccountNotice>
              This is the shared demo account, so its password cannot be changed. Create your own
              account to set a password.
            </SampleAccountNotice>
          ) : (
            <PasswordForm hasPassword={user.hasPassword} />
          )}
        </div>
      </SettingsSection>

      <SettingsSection id="plan" title="Plan">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center sm:justify-between">
          <div className="flex flex-col gap-1">
            <p className="flex items-center gap-2 text-base font-medium text-ink">
              {plan.name}
              <Badge variant="accent" size="sm">
                Current plan
              </Badge>
            </p>
            <p className="text-sm text-pretty text-ink-secondary">{plan.tagline}</p>
            <p className="text-sm text-pretty text-ink-tertiary">
              Every feature is open to everyone today; nothing is behind a paywall.
            </p>
          </div>
          <Button asChild variant="outline" trailingIcon={<ArrowRight aria-hidden />}>
            <Link href="/plans">Compare plans</Link>
          </Button>
        </div>
      </SettingsSection>

      <SettingsSection
        id="danger-zone"
        title="Danger zone"
        tone="danger"
        description="Deleting your account removes everything you created on Indexator."
      >
        {sample ? (
          <SampleAccountNotice>
            The shared demo account cannot be deleted. Create your own account to try everything,
            including deleting it.
          </SampleAccountNotice>
        ) : (
          <DeleteAccount username={user.username} hasPassword={user.hasPassword} />
        )}
      </SettingsSection>
    </div>
  );
}

export function SettingsViewSkeleton() {
  return (
    <div className="flex flex-col gap-6" aria-hidden>
      {[5, 4, 3].map((lines, index) => (
        <div
          key={index}
          className="flex flex-col gap-5 rounded-xl border border-line bg-surface p-6"
        >
          <Skeleton className="h-6 w-40" />
          <SkeletonText lines={1} className="max-w-sm" />
          {Array.from({ length: lines }, (_, line) => (
            <Skeleton key={line} className="h-11 w-full" />
          ))}
        </div>
      ))}
    </div>
  );
}
