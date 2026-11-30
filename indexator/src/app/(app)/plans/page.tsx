import type { Metadata } from "next";
import Link from "next/link";
import { Check } from "lucide-react";
import { Suspense } from "react";

import { PageContainer, PageSection } from "@/components/layout";
import { Badge, Button, Card, PageHeader, SectionHeader, Skeleton } from "@/components/ui";
import { getCurrentUser } from "@/lib/auth";
import { FEATURES, PLAN_IDS, PLANS, planOwnFeatures, type PlanId } from "@/lib/billing";

export const metadata: Metadata = {
  title: "Plans",
  description:
    "Everything on Indexator is free today. Pro and Premium Creator are planned plans; this page shows what each is designed to include.",
  alternates: { canonical: "/plans" },
};

/** Badge on the plan the signed-in viewer is on; nothing for guests. */
async function CurrentPlanBadge({ plan }: { plan: PlanId }) {
  const user = await getCurrentUser();
  if (!user || user.plan !== plan) return null;
  return <Badge variant="accent">Your plan</Badge>;
}

/** One line under the header: the viewer's plan, or how to start for free. */
async function CurrentPlanNote() {
  const user = await getCurrentUser();
  if (!user) {
    return (
      <p className="flex flex-wrap items-center gap-x-3 gap-y-2 text-sm text-ink-secondary">
        You can use everything without paying.
        <Button asChild size="sm">
          <Link href="/sign-up?next=%2Fplans">Create a free account</Link>
        </Button>
      </p>
    );
  }
  return (
    <p className="text-sm text-ink-secondary" aria-live="polite">
      You are on the <strong className="font-medium text-ink">{PLANS[user.plan].name}</strong> plan,
      and every feature below is open to you.
    </p>
  );
}

const PLAN_STATUS: Record<PlanId, { label: string; variant: "gain" | "outline" }> = {
  free: { label: "Available", variant: "gain" },
  pro: { label: "Planned", variant: "outline" },
  creator: { label: "Planned", variant: "outline" },
};

function PlanCard({ plan }: { plan: PlanId }) {
  const definition = PLANS[plan];
  const features = planOwnFeatures(plan);
  const includes = definition.includes.map((id) => PLANS[id].name);
  const headingId = `plan-${plan}`;
  return (
    <Card asChild padding="lg" className={plan === "free" ? "border-line-strong" : undefined}>
      <article aria-labelledby={headingId} className="flex h-full flex-col gap-5">
        <div className="flex flex-col gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <Badge variant={PLAN_STATUS[plan].variant}>{PLAN_STATUS[plan].label}</Badge>
            <Suspense fallback={null}>
              <CurrentPlanBadge plan={plan} />
            </Suspense>
          </div>
          <h2 id={headingId} className="display-sm text-ink">
            {definition.name}
          </h2>
          <p className="text-sm leading-6 text-ink-secondary">{definition.tagline}</p>
        </div>
        <div className="flex flex-col gap-3">
          {includes.length > 0 ? (
            <p className="text-xs text-ink-tertiary">
              Everything in {includes.join(" and ")}, plus:
            </p>
          ) : null}
          <ul className="flex flex-col gap-3">
            {features.map((key) => (
              <li key={key} className="flex gap-2.5">
                <Check aria-hidden className="mt-0.5 size-4 shrink-0 text-accent-ink" />
                <span className="flex flex-col gap-0.5">
                  <span className="text-sm font-medium text-ink">{FEATURES[key].label}</span>
                  <span className="text-sm leading-5 text-ink-secondary">
                    {FEATURES[key].description}
                  </span>
                  {FEATURES[key].enforced ? null : plan !== "free" ? (
                    <span className="text-xs text-gain">Free for everyone today</span>
                  ) : null}
                </span>
              </li>
            ))}
          </ul>
        </div>
      </article>
    </Card>
  );
}

export default function PlansPage() {
  return (
    <PageContainer>
      <PageHeader
        eyebrow="Plans"
        title="Everything is free right now"
        description="Indexator is built to support paid plans one day, but none exist yet. Every feature that works today works for everyone, with no paywall and no trial."
      />
      <Suspense fallback={<Skeleton className="h-8 w-72 max-w-full" />}>
        <CurrentPlanNote />
      </Suspense>

      <PageSection aria-labelledby="plans-title">
        <SectionHeader
          headingId="plans-title"
          title="How the plans are designed"
          description="Pro and Premium Creator are planned. They cannot be bought, and there is no waitlist; when that changes, this page will say so first."
        />
        <ul className="grid grid-cols-1 gap-4 md:grid-cols-3">
          {PLAN_IDS.map((plan) => (
            <li key={plan} className="min-w-0">
              <PlanCard plan={plan} />
            </li>
          ))}
        </ul>
      </PageSection>

      <PageSection aria-labelledby="plans-principles-title">
        <SectionHeader headingId="plans-principles-title" title="What will not change" />
        <ul className="grid grid-cols-1 gap-x-8 gap-y-3 text-sm leading-6 text-ink-secondary md:grid-cols-3">
          <li>
            <strong className="font-medium text-ink">Building and sharing stay free.</strong>{" "}
            Creating, following, exploring and sharing indices are part of the free plan.
          </li>
          <li>
            <strong className="font-medium text-ink">No surprise charges.</strong> Nothing is
            charged without the price and what it includes being shown first, and the{" "}
            <Link href="/legal/terms#plans" className="link">
              terms
            </Link>{" "}
            are updated before any plan goes on sale.
          </li>
          <li>
            <strong className="font-medium text-ink">Same calculations for everyone.</strong> A plan
            never changes how an index is calculated or labelled. See{" "}
            <Link href="/about/methodology" className="link">
              how indices are calculated
            </Link>
            .
          </li>
        </ul>
      </PageSection>
    </PageContainer>
  );
}
