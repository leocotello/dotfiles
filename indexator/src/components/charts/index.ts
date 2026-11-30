/**
 * Indexator charts — hand-built SVG/HTML on d3-scale / d3-shape / d3-array, styled with the
 * design tokens (`--chart-1…8`, `--chart-grid`, `--gain`/`--loss`…). `/dev/styleguide/charts`
 * renders every chart with fixture data in every state.
 *
 *   import { PerformanceChart, Sparkline, DonutChart } from "@/components/charts";
 *
 * Server-safe (no client JS): `Sparkline`, `WeightBars`, `ContributionBars`, `ChartFrame`.
 * Client: `PerformanceChart`, `DonutChart`, `AllocationBar`, `PeriodControl`.
 *
 * Honest-data rule: put a `DataBadge` row in the `caption` of every chart of prices or returns
 * (`demo` while the demo provider is active, `backtest`/`live`, `price-return`/`total-return`).
 */

export { AllocationBar, type AllocationBarProps } from "./allocation-bar";
export { ChartFrame, type ChartFrameProps } from "./chart-frame";
export {
  assignChartColors,
  CHART_SLOTS,
  chartColorVar,
  chartLineColorVar,
  chartOnColorVar,
  foldShares,
  OTHER_KEY,
  SERIES_DASHES,
  type ChartColor,
  type ResolvedShare,
  type ShareDatum,
} from "./colors";
export {
  ContributionBars,
  type ContributionBarRow,
  type ContributionBarsProps,
} from "./contribution-bars";
export { DonutChart, type DonutChartProps } from "./donut-chart";
export {
  dateTickUnit,
  decimalsForStep,
  describeChange,
  formatDateTick,
  formatIntradayStamp,
  formatShare,
  levelTickFormatter,
  PERIOD_PHRASE,
  percentTickFormatter,
} from "./format";
export {
  PerformanceChart,
  type PerformanceChartProps,
  type PerformanceMode,
} from "./performance-chart";
export {
  buildWindow,
  periodAvailability,
  PERIODS,
  type IntradayPoint,
  type PerformanceSeries,
  type PeriodAvailability,
} from "./performance-model";
export { PeriodControl, type PeriodControlProps } from "./period-control";
export { Sparkline, type SparklineProps, type SparklineTone } from "./sparkline";
export { WeightBars, type WeightBarRow, type WeightBarsProps } from "./weight-bars";
