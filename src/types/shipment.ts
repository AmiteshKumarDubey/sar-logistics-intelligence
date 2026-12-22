export type Currency = 'INR' | 'USD' | 'AED';
export type Mode = 'Air' | 'Sea';
export type Direction = 'Import' | 'Export';
export type Zone = 'North' | 'South' | 'East' | 'West';
export type ShipmentStatus = 'Booked' | 'In transit' | 'Delivered' | 'Cancelled';
export type DateResolutionStatus =
  | 'missing'
  | 'exact_dmy'
  | 'exact_iso'
  | 'exact_symmetric'
  | 'inferred_swap'
  | 'inferred_iso'
  | 'ambiguous'
  | 'invalid';

export type DataFlag =
  | 'branch_zone_mismatch'
  | 'salesperson_normalized'
  | 'date_swapped_inferred'
  | 'ambiguous_date'
  | 'invoice_before_booking'
  | 'delivered_no_invoice'
  | 'in_transit_no_invoice'
  | 'paid_while_in_transit'
  | 'cancelled_nonzero_financials'
  | 'negative_margin'
  | 'suspected_10x_revenue_typo'
  | 'suspected_10x_cost_typo'
  | 'unpaid_over_60d';

export interface Shipment {
  jobNo: string;
  bookingDate: string | null;
  bookingMonth: string | null;
  bookingDateRaw: string | null;
  bookingDateStatus: DateResolutionStatus;
  bookingDateCandidates: string[] | null;
  invoiceDate: string | null;
  invoiceDateRaw: string | null;
  invoiceDateStatus: DateResolutionStatus;
  invoiceDateCandidates: string[] | null;
  paymentDate: string | null;
  paymentDateRaw: string | null;
  paymentDateStatus: DateResolutionStatus;
  paymentDateCandidates: string[] | null;
  paymentDays: number | null;
  branch: string;
  zone: Zone;
  zoneRaw: string;
  salesperson: string;
  salespersonRaw: string;
  customerCode: string;
  mode: Mode;
  direction: Direction;
  origin: string;
  destination: string;
  currency: Currency;
  revenue: number;
  cost: number;
  grossProfit: number;
  gpPct: number | null;
  revenueInr: number;
  costInr: number;
  grossProfitInr: number;
  status: ShipmentStatus;
  flags: DataFlag[];
  hasDataError: boolean;
  hasBusinessException: boolean;
}

export interface FxRates {
  INR: number;
  USD: number;
  AED: number;
}

export type StatusFilterValue = 'ACTIVE' | 'ALL' | ShipmentStatus;

export interface DashboardFilters {
  month: string; // 'ALL' | 'YYYY-MM'
  zone: string; // 'ALL' | Zone
  branch: string; // 'ALL' | branch name
  salesperson: string; // 'ALL' | salesperson name
  mode: string; // 'ALL' | Mode
  direction: string; // 'ALL' | Direction
  status: StatusFilterValue; // default 'ACTIVE'
  asOfDate: string; // '2026-12-21' | '2026-12-15'
  excludeOutliers10x: boolean;
}

export interface KpiSummary {
  jobs: number;
  revenueInr: number;
  costInr: number;
  grossProfitInr: number;
  gpPct: number | null;
  avgPaymentDays: number | null;
  medianPaymentDays: number | null;
  paidJobsEligible: number;
  paidJobsExcludedAmbiguous: number;
  paidJobsExcludedInvalid: number;
  unpaidJobsEligible: number;
  unpaidOver60DaysCount: number;
  unpaidExcludedNoInvoice: number;
  unpaidExcludedAmbiguousInv: number;
  deliveredNoInvoiceCount: number;
  negativeMarginCount: number;
  outlier10xCount: number;
  outlier10xRevenueInr: number;
  outlier10xGrossProfitInr: number;
  byCurrency: Record<Currency, { jobs: number; revenue: number; cost: number; grossProfit: number }>;
}

export interface DimensionMetrics {
  name: string;
  subtitle?: string;
  zone?: Zone;
  branch?: string;
  jobs: number;
  revenueInr: number;
  costInr: number;
  grossProfitInr: number;
  gpPct: number | null;
  shareOfRevenuePct: number | null;
  unpaidOver60Days: number;
  negativeMarginJobs: number;
}

export interface MonthlyMetric {
  month: string;
  label: string;
  jobs: number;
  revenueInr: number;
  grossProfitInr: number;
  gpPct: number | null;
}

export type ExceptionCategory =
  | 'ALL'
  | 'negative_margin'
  | 'unpaid_over_60d'
  | 'delivered_no_invoice'
  | 'suspected_10x_outlier'
  | 'invoice_before_booking'
  | 'in_transit_no_invoice'
  | 'paid_while_in_transit';

export interface ExceptionRow {
  shipment: Shipment;
  revenueInr: number;
  costInr: number;
  grossProfitInr: number;
  gpPct: number | null;
  daysUnpaid: number | null;
  categories: Exclude<ExceptionCategory, 'ALL'>[];
  primarySeverity: 'critical' | 'warning' | 'info';
}

export interface DroppedDuplicateRow {
  jobNo: string;
  currency: Currency;
  revenue: number;
  cost: number;
  status: ShipmentStatus;
}

export interface CurrencyBreakdownRow {
  jobs: number;
  revenue: number;
  cost: number;
  grossProfit: number;
  gpPct: number | null;
}

export interface ReconciliationStage {
  jobs: number;
  revenueInr: number;
  costInr: number;
  grossProfitInr: number;
  gpPct: number | null;
  byCurrency?: Partial<Record<Currency, CurrencyBreakdownRow>>;
}

export interface AuditSummary {
  meta: {
    generatedAt: string;
    sourceSheet: string;
    sourceSha256: string;
    dataMinimization: string;
    uniqueCustomerCount: number;
    distinctSalespersonsRaw: number;
    distinctSalespersonsCanonical: number;
    branchesCount: number;
    zonesCount: number;
  };
  assumptions: {
    fxRates: FxRates;
    fxDisclaimer: string;
    roundingPolicy?: string;
    defaultAsOfDate: string;
    alternativeAsOfDate: string;
    activeScope: string;
    outlierRule: string;
    datePolicy: string;
  };
  reconciliation: {
    raw: ReconciliationStage;
    deduplicated: ReconciliationStage;
    cancelledExcluded: ReconciliationStage;
    cancelledNonZeroOnly: ReconciliationStage;
    active: ReconciliationStage;
    sensitivityActiveExcl10xOutliers: ReconciliationStage;
    outliers10xOnly: ReconciliationStage;
  };
  dateQuality: {
    fieldResolutionCounts: {
      bookingDate: Record<string, number>;
      invoiceDate: Record<string, number>;
      paymentDate: Record<string, number>;
    };
    activeExcludedFromMonthFilter: number;
    defaultSnapshot: {
      asOfDate: string;
      paidJobsEligible: number;
      avgPaymentDays: number;
      medianPaymentDays?: number;
      unpaidJobsEligible: number;
      unpaidOver60DaysCount: number;
      excludedFromAvgPaymentDays: { ambiguousDates: number; invalidChronology: number };
      excludedFromUnpaidAging: { noInvoice: number; ambiguousInvoiceDate: number };
    };
    alternativeSnapshot: {
      asOfDate: string;
      unpaidOver60DaysCount: number;
    };
  };
  issues: {
    exactDuplicatesDropped: {
      count: number;
      conflictingDuplicates: number;
      examples: string[];
      allDropped: DroppedDuplicateRow[];
    };
    flagCountsDedup: Record<string, number>;
    flagExamplesDedup: Record<string, string[]>;
  };
}

export type AppPage = 'overview' | 'data-quality' | 'enquiries';
