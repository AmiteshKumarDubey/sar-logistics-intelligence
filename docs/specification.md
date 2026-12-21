# SAR Logistics Intelligence — Product Specification & Architecture Plan

**Status:** Phase 1 Complete — Awaiting User Approval Before Implementation
**Submission Deadline (from invitation email):** 23rd December 2026
**Contacts:** Technical questions → `nishant.sharma@sartransport.com` | HRBP → `aman.varma@sarlogisolutions.com`
**Company:** SAR Transport Systems Pvt. Ltd. (offices: India, USA, Thailand, Indonesia, Singapore; services: Air Freight, Ocean Freight, Trucking, ISO Tanks, Warehousing, Customs Broking)

> **Core assignment principle:** *"A simple, correct and well-explained submission beats an impressive-looking one with wrong numbers."*
> **Effort split & priority:** Parts A (~3h) and B (~1.5h) matter most; Part C (~1.5h) is a focused, persistent CRM slice.

---

## 1. Mandatory Requirements Extracted from Assignment PDF

### Part A — Sales & Operations Dashboard
Target user: **Zonal head with 2 minutes before a weekly review meeting.**
*"We care more about answering the right questions at a glance than about the number of charts."*

| Req ID | Requirement | Acceptance Criteria |
| --- | --- | --- |
| `A-01` | Built on cleaned data | Driven strictly by the audited, reproducible Python cleaning pipeline output (zero raw duplicates, normalized salesperson names & Pune zone, transparent date/currency/outlier handling). |
| `A-02` | KPI Cards (all in INR) | Revenue (INR), Gross Profit = Revenue − Cost (INR), GP % (`GP / Revenue × 100`), Number of Jobs, Average Days from Invoice to Payment (only paid invoiced jobs). Clear FX-assumption & outlier/cancelled state indicator. |
| `A-03` | Global Filters | Filter interactively by **Month**, **Zone**, **Branch**, **Salesperson**, **Mode** (`Air`/`Sea`), and **Direction** (`Import`/`Export`). All KPIs, charts, rankings, and exceptions recompute dynamically. |
| `A-04` | Zone & Branch View | Side-by-side comparison showing how each zone (4) and branch (12) performs against the others (Revenue, GP, GP%, Job Count, Avg Payment Days / overdue exposure). |
| `A-05` | Salesperson View | Ranking table/chart by **Revenue** and **GP** (with sortable toggle, GP%, Job Count, and branch/zone context) across the 24 canonical salespeople. |
| `A-06` | Exceptions View | Actionable queue highlighting jobs needing attention: **negative margin** (split: moderate vs suspected 10× cost typo), **invoices unpaid > 60 days**, **delivered jobs with no invoice**, plus bonus operational/data flags (`suspected_10x_revenue_typo`, `invoice_before_booking`, `in_transit_no_invoice`, `paid_while_in_transit`, `ambiguous_date`). Searchable, filterable by exception type, showing original currency + INR value + days overdue. |

### Part B — Data Quality Report
Deliverable format: **In-app dedicated page** (preferred for visibility in the live URL) **AND** summarized in `README.md`.

| Req ID | Requirement | Acceptance Criteria |
| --- | --- | --- |
| `B-01` | Every issue found with example rows | All 11 audited issue categories (duplicates, missing values, Mumbai salesperson variants, Pune→North mismatch, Excel US-locale date swap + 343 ambiguous rows, invoice<booking, mixed currencies, 115 cancelled incl. 10 non-zero, 20 negative margins, 9 suspected 10× outliers, 70 paid-while-in-transit) with exact counts and real `job_no` examples. |
| `B-02` | How each issue was handled & why | Explicit classification per rule: **Fixed**, **Excluded**, **Flagged**, or **Kept w/ Explicit Rule**, with rationale. |
| `B-03` | Before-vs-after headline impact | Clear waterfall/comparison table showing **raw vs deduplicated vs active (excl. cancelled)** Revenue, Cost, GP, and GP% **separately per currency (`INR`, `AED`, `USD`)**, plus optional sensitivity view for the 9 suspected 10× outliers and date-swap effect on Avg Payment Days (`14.3d → 42.7d`) and `unpaid > 60d`. |
| `B-04` | Issues to send back to branches | Actionable source-remediation checklist categorized by owner (Branch Ops, Branch Finance, IT/ERP Admin). |

### Part C — Enquiry Tracker (Slice of CRM)

| Req ID | Requirement | Acceptance Criteria |
| --- | --- | --- |
| `C-01` | Add an enquiry | Validated form capturing: **Customer**, **Contact**, **Mode** (`Air`/`Sea`), **Origin**, **Destination**, **Expected Volume**, and **Follow-up Date** (default stage: `New`). |
| `C-02` | Stage workflow | Move enquiries through **`New` → `Quoted` → `Won` → `Lost`** (with easy inline stage selector/buttons and timestamps for stage updates). |
| `C-03` | Follow-up queue | Clear list highlighting **Due Today** and **Overdue** follow-ups (computed relative to user's local calendar date), plus upcoming/closed views; ignore `Won`/`Lost` from overdue follow-up alerts. |
| `C-04` | Persistence between visits | Persisted in browser **`localStorage`** with schema versioning + clean seed sample option & reset; README explicitly explains what we would use in production (**PostgreSQL via Supabase or FastAPI + Postgres** with audit logs and backups). |
| `C-05` | Production login/RBAC design (README only) | Documented in `README.md` (do **not** build auth): how each salesperson sees only their own enquiries using **SSO / Supabase Auth + Postgres Row-Level Security (RLS)** (`salesperson_id = auth.uid()`), plus manager/zonal-head read-all policies, API-layer JWT validation, and audit trail. |

### Submission & Non-Functional Requirements (Section 04)

| Req ID | Deliverable | Notes |
| --- | --- | --- |
| `S-01` | Live public URL | Deploy Vite static build to **Vercel** or **Netlify** with SPA routing fallback. |
| `S-02` | GitHub repository | Clean, meaningful commits as we go (*"we read the history"*); **raw `.xlsx`/`.csv` datasets strictly excluded via `.gitignore`**. |
| `S-03` | Comprehensive `README.md` | How to run Python ETL + frontend, key decisions & trade-offs, Part B summary (pointing to in-app report), Part C production persistence & login/RLS design, and "What I'd do with another week". |
| `S-04` | `docs/AI_LOG.md` | **3 to 5 most important prompts** verbatim + **at least 2 real places where the AI got something wrong** and how it was caught/corrected. |
| `S-05` | Live-call readiness | Codebase must be simple, well-typed, readable, and easy to modify live during the 45-minute follow-up call. |

---

## 2. Proposed Architecture (Simple, Maintainable, Auditable)

We deliberately avoid over-engineering (no backend server required for deployment, no heavy state libraries, no `pandas` dependency bloat). Everything builds into a fast static bundle deployed on Vercel/Netlify.

```text
sar-logistics-intelligence/
├── .gitignore                  # Excludes data/raw/, *.xlsx, *.csv, *.xls, .venv/, dist/
├── README.md                   # Setup, architecture, trade-offs, RLS auth design, roadmap
├── docs/
│   ├── specification.md        # This document (requirements, architecture, phased plan)
│   ├── data-audit.md           # Complete dataset audit (Phase 1)
│   └── AI_LOG.md               # Verbatim key prompts + honest AI mistakes caught
├── pipeline/
│   └── clean_shipments.py      # Pure Python 3 stdlib ETL (.xlsx XML -> JSON + audit report)
├── data/
│   └── raw/                    # GITIGNORED local folder for original shipments.xlsx
├── public/                     # Static assets (optional favicon)
├── src/
│   ├── data/                   # Generated by Python ETL (clean, deterministic JSON)
│   │   ├── shipments.json      # 1,500 deduplicated records w/ raw+clean fields & flags[]
│   │   └── audit_summary.json  # Exact raw/dedup/active/sensitivity totals per currency + samples
│   ├── types/
│   │   ├── shipment.ts         # Shipment, DataFlag, FilterState, FxRates, AuditSummary
│   │   └── enquiry.ts          # Enquiry, EnquiryStage, EnquiryFormValues
│   ├── lib/
│   │   ├── analytics.ts        # Pure functions: FX conversion, filtering, KPIs, rankings, exceptions
│   │   ├── format.ts           # INR (Lakhs/Crores or compact ₹), USD, AED, date, % formatters
│   │   └── storage.ts          # Versioned LocalStorage helpers for Enquiries & user settings
│   ├── components/
│   │   ├── layout/             # AppShell (Sidebar/Topbar, Nav Tabs, "As-Of" & Data Caveat Bar)
│   │   ├── dashboard/          # KpiCards, FilterBar, ZoneBranchView, SalespersonView, ExceptionsView
│   │   ├── quality/            # DataQualityReport (issue catalog, waterfall table, branch checklist)
│   │   ├── crm/                # EnquiryForm, FollowUpAlerts, EnquiryTable/Board
│   │   └── ui/                 # Minimal shared Badge, Card, Toggle, EmptyState
│   ├── App.tsx                 # Lightweight view switcher (Dashboard | Data Quality | Enquiries)
│   ├── main.tsx
│   └── index.css               # Tailwind CSS v4 (or v3) styling tokens
├── index.html
├── package.json
├── tsconfig.json
└── vite.config.ts
```

### Architecture Diagram

```mermaid
flowchart LR
  RawXLSX["Raw shipments.xlsx (gitignored)"] --> ETL["pipeline/clean_shipments.py (Python stdlib)"]
  ETL --> ShipJSON["src/data/shipments.json (1,500 unique jobs + flags)"]
  ETL --> AuditJSON["src/data/audit_summary.json (raw vs clean metrics)"]
  ShipJSON --> Engine["src/lib/analytics.ts (FX, filters, KPIs, exceptions)"]
  AuditJSON --> DQPage["Part B: Data Quality Report Page"]
  Engine --> Dash["Part A: Executive Dashboard (Recharts)"]
  User["Salesperson Browser"] <--> CRM["Part C: Enquiry Tracker"]
  CRM <--> LS["LocalStorage (versioned JSON)"]
```

### Key Technical Decisions & Why
1. **Python stdlib ETL (`zipfile` + `xml.etree.ElementTree`)**: Zero `pip install` needed; reads raw Excel XML cell types and date formats accurately so US-locale Excel serial dates are detected instead of silently swallowed. Reproducible with a single `python3 pipeline/clean_shipments.py` command.
2. **Pre-computed JSON committed to `src/data/` (cleaned, NOT raw)**: Wait — check with user during approval! Raw `.xlsx`/`.csv` files stay strictly gitignored; `src/data/shipments.json` is the derived cleaned dataset required for a zero-backend static deployment (Vercel/Netlify).
3. **No silent currency or outlier assumptions**:
   - `shipments.json` stores **native** `revenue`, `cost`, `currency` (`INR`, `USD`, `AED`).
   - INR conversion happens inside `src/lib/analytics.ts` using **explicit configurable `DEFAULT_FX_RATES`** (`USD→INR`, `AED→INR` editable inside a compact "Settings / Assumptions" popover in the UI, persisted in LocalStorage).
   - Clear UI toggle for **"Exclude 9 unverified 10× outliers (sensitivity)"** (defaults OFF with visible warning pill showing `9 flagged outliers included`) and **"Include Cancelled"** (defaults OFF — active shipments only).
4. **Reference date clarity**: Overdue aging (`> 60 days unpaid`) defaults to the audit/as-of date (`2026-12-21` or selectable dataset max `2026-12-15` in the UI Assumptions bar) so numbers are 100% transparent and reproducible.
5. **Recharts** for clean, minimal executive visuals:
   - Zone comparison bar chart (Revenue vs GP)
   - Branch performance horizontal bar chart (Revenue & GP%, sorted)
   - Monthly Revenue & GP trend chart (Sep–Nov 2026, noting `Booked` vs invoiced)
   - Salesperson leaderboard chart + sortable table (Revenue & GP side-by-side)
6. **Zero-router simplicity**: Tab-based SPA navigation synced to URL hash (`#dashboard`, `#data-quality`, `#enquiries`) so deep links work on any static host without complex 404 rewrites.

### UI Design Principles (2-Minute Zonal Head Scan)
- Clean, calm light executive theme (slate neutrals, deep SAR navy `#0F2942`, teal accent for healthy GP, amber for warnings/ambiguous flags, crimson for negative margin / >60d overdue).
- Compact **top data-trust ribbon**: shows `1,385 active jobs (115 cancelled excl.) · FX: 1 USD = ₹XX, 1 AED = ₹XX · 9 unverified 10× outliers included [Toggle] · As of Dec 21, 2026`.
- Persistent horizontal filter bar on Dashboard: `Month`, `Zone`, `Branch`, `Salesperson`, `Mode`, `Direction` + `Reset filters`.
- Currency formatted consistently in Indian notation (`₹33.22 Cr` / `₹3,321.69 L` or exact full ₹ on hover/table) with native `USD`/`AED` badges wherever individual jobs appear.

---

## 3. Data Contract (Core TypeScript Interfaces)

```ts
export type Currency = 'INR' | 'USD' | 'AED';
export type Mode = 'Air' | 'Sea';
export type Direction = 'Import' | 'Export';
export type Zone = 'North' | 'South' | 'East' | 'West';
export type ShipmentStatus = 'Booked' | 'In transit' | 'Delivered' | 'Cancelled';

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
  | 'suspected_10x_cost_typo';

export interface Shipment {
  jobNo: string;
  bookingDate: string | null;       // ISO YYYY-MM-DD (resolved)
  bookingMonth: string | null;      // YYYY-MM
  invoiceDate: string | null;       // ISO YYYY-MM-DD (resolved)
  paymentDate: string | null;       // ISO YYYY-MM-DD (resolved)
  bookingDateRaw: string;
  invoiceDateRaw: string | null;
  paymentDateRaw: string | null;
  dateResolution: 'exact_dmy' | 'exact_iso' | 'inferred_swap' | 'ambiguous_date';
  branch: string;
  zone: Zone;
  zoneRaw: string;
  salesperson: string;              // Canonical (24 unique)
  salespersonRaw: string;
  customer: string;
  mode: Mode;
  direction: Direction;
  origin: string;
  destination: string;
  revenue: number;                  // Native currency — NEVER altered
  cost: number;                     // Native currency — NEVER altered
  currency: Currency;
  status: ShipmentStatus;
  flags: DataFlag[];
}
```

---

## 4. Phased Implementation Plan (Post-Approval)

Each phase ends with a clean Git commit so reviewers reading the commit history see deliberate, senior-grade progression.

| Phase | Scope | Key Deliverables | Verification |
| --- | --- | --- | --- |
| **Phase 1** *(DONE)* | Audit, Requirements & Planning | `.gitignore` updated, `docs/data-audit.md`, `docs/specification.md`, `docs/AI_LOG.md` | Checksums, exact counts verified by Python audit script |
| **Phase 2** | Python ETL Pipeline & Validation | `pipeline/clean_shipments.py` generating `src/data/shipments.json` + `src/data/audit_summary.json` + `--check` reconciliation assertions | Assert exact match vs `docs/data-audit.md` totals per currency, 0 duplicates, 24 salespeople, 6 Pune fixes |
| **Phase 3** | Frontend Scaffold & Core Analytics | Vite + React + TS + Tailwind + Recharts setup, types, `analytics.ts`, `format.ts`, `storage.ts`, AppShell | Unit tests (`vitest`) for FX conversion, filtering, GP%, avg payment days, overdue aging, outlier toggle |
| **Phase 4** | Part A — Sales & Ops Dashboard | KPI cards, 6 filters, Assumptions/FX popover, Zone & Branch view, Salesperson ranking, Exceptions queue | Cross-check rendered KPI totals against Python audit output |
| **Phase 5** | Part B — Data Quality Report Page | In-app report covering all 11 issues w/ example `job_no`s, before/after table per currency, date-swap evidence, branch remediation checklist | Manual accuracy check + screenshot review |
| **Phase 6** | Part C — Enquiry Tracker (CRM) | Add form w/ validation, stage transitions (`New → Quoted → Won → Lost`), Due Today / Overdue alerts, LocalStorage persistence | Reload persistence test, overdue date edge-case test |
| **Phase 7** | README, AI Log, Polish & Deploy | Final `README.md` (run steps, trade-offs, Part C RLS login design, "another week"), finalized `docs/AI_LOG.md` (3–5 prompts + ≥2 real AI catches), build & deploy to Vercel/Netlify | `npm run build`, live URL smoke test, clean Git history audit |

---

## 5. Open Decisions Awaiting Your Approval Before Phase 2

Please confirm your preferences on these 5 quick decisions (recommended defaults noted):

1. **Default FX Rates for INR consolidation** (editable in UI):
   - Recommended: `1 USD = ₹84.00`, `1 AED = ₹22.90` (clearly labeled *"configurable indicative reporting rates"* — not booking-date spot rates).
2. **Default "As-Of" reference date for `> 60 days unpaid`**:
   - Recommended: `2026-12-21` (current date; 227 unpaid > 60d), with UI switcher to `2026-12-15` (max date in dataset; 175 unpaid > 60d).
3. **Default handling of `Booked` (115 uninvoiced) and `9 suspected 10× outliers`**:
   - Recommended: Exclude `Cancelled` (115) by default; **include** `Booked` (matching total active pipeline of 1,385 jobs, with optional status filter); **include** the 9 unverified 10× outliers by default with a prominent warning banner + one-click *"Exclude 9 outliers (sensitivity)"* toggle.
4. **Committing derived JSON (`src/data/shipments.json`)**:
   - Raw `.xlsx`/`.csv` stays strictly gitignored. Since the live deployment is a static Vite SPA with no backend, confirm it is okay to commit the **cleaned derived JSON** generated by `pipeline/clean_shipments.py` (or if you prefer keeping it out of Git and generating at build time from a private env/URL).
5. **Date-swap correction**:
   - Confirm applying the chronology-aware swap fix (`exact_dmy` / `exact_iso` / `inferred_swap` / `ambiguous_date`) while retaining raw values and flagging all 343 ambiguous rows in the Data Quality Report.
