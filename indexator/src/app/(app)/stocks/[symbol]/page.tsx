import type { Metadata } from "next";
import { Suspense } from "react";

import { CompanyPage, CompanyPageSkeleton, findCompany } from "@/components/company";
import { PageContainer } from "@/components/layout";

interface Props {
  params: Promise<{ symbol: string }>;
}

export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const { symbol } = await params;
  const security = await findCompany(symbol);
  if (!security) return { title: "Company not found", robots: { index: false, follow: false } };

  const { company, exchange } = security;
  const title = `${company.name} (${security.ticker})`;
  const description =
    company.description ||
    `${company.name}, listed on ${exchange.name} as ${security.ticker}: company facts, price history and the Indexator indices that include it.`;
  const path = `/stocks/${security.symbol}`;
  return {
    title,
    description,
    alternates: { canonical: path },
    openGraph: { type: "website", url: path, title, description },
  };
}

export default function StockPage({ params }: Props) {
  return (
    <PageContainer>
      <Suspense fallback={<CompanyPageSkeleton />}>
        <CompanyPage params={params} />
      </Suspense>
    </PageContainer>
  );
}
