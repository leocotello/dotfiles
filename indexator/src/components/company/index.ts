/**
 * The company page (`/stocks/[symbol]`): `CompanyPage` (async, reads the route param and 404s an
 * unknown symbol), `CompanyPageSkeleton`, `findCompany` (for metadata) and the client
 * `PriceChart`.
 */

export { CompanyPage, CompanyPageSkeleton, companyMonogram, findCompany } from "./company-page";
export { PriceChart, type PriceChartProps } from "./price-chart";
