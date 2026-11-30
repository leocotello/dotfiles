import { getProviderInfo } from "@/lib/market";

import { DemoBannerView } from "./demo-banner-view";

/**
 * Shows the demo-data notice whenever the active market-data provider is the demo provider
 * (product integrity rule 1). `getProviderInfo()` is synchronous and request-independent, so
 * this is part of the static shell.
 */
export function DemoDataBanner({ className }: { className?: string }) {
  if (!getProviderInfo().isDemo) return null;
  return <DemoBannerView className={className} />;
}
