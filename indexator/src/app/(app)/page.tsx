import Link from "next/link";
import { Compass, Plus } from "lucide-react";

import { PageContainer } from "@/components/layout/page";
import { Button } from "@/components/ui/button";
import { PageHeader } from "@/components/ui/page-header";

/** Temporary Home placeholder from the design-system work; the Home page replaces this file. */
export default function HomePlaceholderPage() {
  return (
    <PageContainer>
      <PageHeader
        title="Your ideas. Your indices."
        description="Group public companies around a theme, give them weights, and follow how the idea performs over time."
        actions={
          <>
            <Button asChild leadingIcon={<Plus />}>
              <Link href="/create">Create index</Link>
            </Button>
            <Button asChild variant="outline" leadingIcon={<Compass />}>
              <Link href="/explore">Explore</Link>
            </Button>
          </>
        }
      />
    </PageContainer>
  );
}
