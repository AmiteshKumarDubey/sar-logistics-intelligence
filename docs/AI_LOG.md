# AI Usage Log — SAR Logistics Intelligence

This log documents the key prompts used to build this project, how AI output was directed and verified, and honest records of where the AI got things wrong and how they were caught. *(Assignment requirement: 3–5 most important prompts + at least 2 places where AI got something wrong and how you noticed.)*

---

## Key Prompts (5 Core Prompts)

### Prompt 1 — Phase 1: Requirements Extraction, Programmatic Data Audit & Architecture Plan
- **Date:** 2026-12-21
- **Model / Tool:** Antigravity (Gemini Helium — High)
- **Goal:** Force complete requirements understanding, programmatic Excel dataset audit, and architecture planning before writing any application code.
- **Actual Prompt (verbatim):**
```text
Act as a senior AI Product Engineer and Data Engineer.

I am completing a take-home assignment for the AI Product Engineer Intern position at SAR Logistics.

I have attached the assignment PDF, Excel dataset and job description for context.

For this phase, focus exclusively on understanding the requirements, auditing the actual dataset, and planning the architecture. Do not implement the application yet.

1. Read the complete assignment and extract every mandatory requirement from Parts A, B and C.
2. Programmatically analyze the Excel dataset, including duplicates, missing values, inconsistent salesperson names, branch-zone mismatches, mixed currencies, ambiguous date formats, negative margins, cancelled shipments and suspicious financial outliers.
3. Provide actual affected record counts and example job numbers for each issue.
4. Calculate raw and deduplicated revenue and gross profit separately for each currency.
5. Recommend appropriate cleaning rules without inventing data or silently modifying suspicious financial values.
6. Identify assumptions and business rules that require clarification.
7. Propose a simple, maintainable architecture using React, TypeScript, Vite, Tailwind CSS, Recharts, Python and LocalStorage.
8. Create docs/specification.md and docs/data-audit.md with detailed findings and a phased implementation plan.
9. Create docs/AI_LOG.md and record this actual prompt.
10. Ensure the original dataset remains unchanged and is excluded from Git tracking.

Prioritize data accuracy, business usability, maintainability and compliance with the assignment.

Stop after completing the analysis and planning phase. Wait for my approval before implementing the application.
```
- **Outcome:**
  - Inspected raw `.xlsx` XML (`xl/styles.xml`, `xl/sharedStrings.xml`, `xl/worksheets/sheet1.xml`) using Python stdlib (`zipfile` + `xml.etree.ElementTree`) — catching the US-locale Excel serial date swap (`mm/dd/yyyy` / `m/d/yyyy`) affecting 1,060 dedup rows (343 genuinely ambiguous within `{9..12}`).
  - Reconciled exact raw / deduplicated / non-cancelled financials separately for `INR`, `AED`, and `USD`.
  - Updated `.gitignore` to exclude raw spreadsheet files (`data/raw/`, `*.xlsx`, `*.xls`, `*.csv`, `*.ods`).
  - Produced `docs/data-audit.md`, `docs/specification.md`, and this `docs/AI_LOG.md` without modifying the original dataset or implementing application code prematurely.

### Prompt 2 — Phase 2: Reproducible ETL Pipeline, Reconciliation & Automated Tests
- **Date:** 2026-12-21
- **Model / Tool:** Antigravity (Gemini Helium — High)
- **Goal:** Build the Python stdlib ETL pipeline with chronology-aware date normalization, approved indicative FX rates (`USD = 84.00`, `AED = 22.90`), customer pseudonymization, Decimal financial reconciliation against independent benchmarks, and automated unit/integration tests.
- **Actual Prompt (verbatim):**
```text
Phase 1 is approved. Proceed with Phase 2 only: data cleaning, transformation, financial reconciliation and automated testing.

The following business decisions are approved:

1. Use configurable indicative exchange rates: INR = 1, USD = 84.00, AED = 22.90. Clearly label these as assumptions, not verified historical accounting rates.
2. Use 2026-12-21 as the default reporting as-of date, with 2026-12-15 as an alternative snapshot date.
3. Exclude Cancelled shipments from default active-business KPIs while including Booked, In transit and Delivered shipments.
4. Retain all 9 suspicious financial outliers with appropriate flags. Provide a separate sensitivity calculation without modifying their original amounts.
5. Generate derived JSON for deployment, excluding unnecessary customer information, raw workbook contents, and unrelated sensitive fields. Keep the original workbook gitignored.
6. Implement chronology-aware date normalization. Preserve original values, document inferred corrections and distinguish ambiguous dates from confirmed errors. Do not silently assign uncertain dates.

Implementation requirements:

- Create a reproducible Python ETL pipeline that accepts the workbook path as an argument.
- Remove exact duplicates without destroying the original dataset.
- Normalize salesperson aliases and branch-zone mismatches.
- Preserve original currencies and financial values alongside converted values.
- Use Decimal or an equivalent approach for reliable financial calculations.
- Generate cleaned shipment records, issue flags and structured audit/reconciliation data.
- Correctly handle null dates, zero revenue and invalid chronology.
- Calculate weighted GP percentage and average payment days using eligible records only.
- Treat legitimate business exceptions separately from confirmed data errors.
- Record the number of records excluded from date-dependent metrics and why.
- Generate before-and-after financial reconciliation using identical FX assumptions.

Independent reconciliation benchmarks at the approved indicative exchange rates:

- Raw revenue: approximately INR 371,856,326.53
- Raw gross profit: approximately INR 53,180,179.95
- Deduplicated revenue: approximately INR 364,074,952.12
- Deduplicated gross profit: approximately INR 51,624,755.81
- Active revenue: approximately INR 361,720,752.12
- Active gross profit: approximately INR 51,375,555.81
- Active GP margin: approximately 14.20%
- Active jobs: 1,385

Investigate and explain any differences beyond reasonable rounding. Do not hardcode these expected results into production calculations.

Create and run automated tests for deduplication, name normalization, currency conversion, date parsing, cancellation handling, GP calculations and exception detection.

Update the data quality documentation and AI log with actual implementation decisions and genuine AI errors identified during testing.

Do not build the frontend or CRM yet.

After completion, provide:
1. Files created or modified.
2. Final data reconciliation.
3. Test execution results.
4. Remaining assumptions and limitations.

Stop and wait for my approval before starting Phase 3.
```
- **Continuation Note:** The initial Phase 2 run was interrupted after writing `pipeline/clean_shipments.py` and generating the first draft of `src/data/*.json`, and was resumed from that existing state with:
```text
The previous Phase 2 execution was interrupted before completion.

Resume from the existing project state. Do not restart from scratch.

Review the previously approved Phase 2 prompt, existing documentation, partially implemented pipeline/clean_shipments.py, and all current file changes.

Identify completed and pending tasks. Verify the existing code, fix incomplete implementations, complete the data-cleaning pipeline, generate the required JSON outputs, run automated tests, and reconcile the financial results against the approved benchmarks.

Preserve all valid existing work.

Complete Phase 2 only. Do not start frontend or CRM development. Provide the final implementation summary and test results, then wait for my approval.
```
- **Outcome:**
  - Implemented `pipeline/clean_shipments.py` (CLI accepting workbook path, `--out-dir`, `--as-of`, `--alt-as-of`, `--usd-inr`, `--aed-inr`, `--check`). Added explicit `assumptions.roundingPolicy`.
  - Generated minimized derived artifacts `src/data/shipments.json` (1,500 records, 0 raw customer names) and `src/data/audit_summary.json`.
  - Matched every independent reconciliation benchmark to the exact paisa (`raw`: ₹371,856,326.53 / GP ₹53,180,179.95; `dedup`: ₹364,074,952.12 / GP ₹51,624,755.81; `active`: ₹361,720,752.12 / GP ₹51,375,555.81 / GP% 14.20% / 1,385 jobs).
  - Created and ran `tests/test_pipeline.py` — **19/19 tests passing** (`0.551s`).

### Prompt 3 — Phase 3: Frontend Architecture, Analytics Engine & Overview Dashboard
- **Date:** 2026-12-21
- **Model / Tool:** Antigravity (Gemini Helium — High → Medium on resume)
- **Goal:** Scaffold React + TypeScript + Vite + Tailwind CSS + Recharts + Lucide + Vitest frontend with exact scaled `BigInt` financial engine, Overview dashboard, filters, rankings, exceptions table, Assumptions & FX drawer, and clear placeholders for Data Quality and Enquiry Tracker.
- **Actual Prompt (verbatim):**
```text
Phase 2 is approved. Proceed with Phase 3: frontend architecture, core analytics engine and sales and operations dashboard.

Use the existing specification, cleaned shipment JSON, audit summary JSON and data-cleaning pipeline as the source of truth.

**Technology Stack**
- React.js
- TypeScript
- Vite
- Tailwind CSS
- shadcn/ui
- Recharts
- Lucide icons
- Vitest

**Application Design**

Build an original, premium enterprise logistics dashboard named "SAR Logistics Intelligence".

Use a refined light theme with deep navy navigation, white surfaces, subtle borders, professional typography and accessible contrast.

Create a responsive sidebar and navigation for Overview, Data Quality and Enquiry Tracker. Implement Overview first. Clearly identify unfinished pages without fake functionality.

**Dashboard Requirements**

1. Five KPI cards:
   - Total Revenue
   - Gross Profit
   - GP Percentage
   - Total Jobs
   - Average Payment Days

2. Six fully functional filters:
   - Month
   - Zone
   - Branch
   - Salesperson
   - Mode
   - Direction

3. Additional status filter with active jobs selected by default.

4. Zone and branch performance comparison using revenue, GP and job count.

5. Salesperson performance ranking sortable by revenue and GP.

6. Operational exceptions table displaying negative-margin jobs, invoices unpaid for more than 60 days and delivered shipments without invoices.

7. Provide useful search, sorting, pagination, reset filters, empty states and clear chart tooltips.

8. Show reporting assumptions, indicative exchange rates, reporting as-of date and suspicious financial outlier warnings. Allow controlled FX changes and sensitivity comparison without modifying source data.

**Financial Accuracy**

Use a shared, pure, typed analytics engine for all calculations.

Aggregate exact native currency values with configured exchange rates using decimal arithmetic or safely scaled integers. Do not sum per-row rounded INR display values. Round only for display.

Calculate GP percentage using total GP divided by total revenue. Handle zero revenue safely.

Default unfiltered active dashboard benchmarks:

- Revenue: INR 361,720,752.12
- Gross profit: INR 51,375,555.81
- GP margin: approximately 14.20%
- Jobs: 1,385
- Average payment days: approximately 42.15
- Unpaid invoices over 60 days: 227

Do not hardcode these values into the application.

Exclude ambiguous payment dates from average payment-day calculations, but do not classify genuinely paid shipments as unpaid merely because their resolved payment date is null.

All Months must include the 11 active shipments with ambiguous booking dates. Specific month filters must exclude them and disclose this limitation.

Every KPI, chart, ranking and exception table must respond consistently to shared dashboard filters. Show data coverage and calculation definitions where necessary.

**Code Quality**

Organize the application into reusable components, typed data models, filter utilities, analytics functions and page modules.

Preserve the existing Python pipeline and its tests.

Add frontend tests covering financial reconciliation, combined filters, zero-revenue handling, unknown dates, weighted GP percentage and configurable exchange rates.

Run the frontend tests, Python tests and production build. Inspect the rendered dashboard for responsiveness and visual defects.

Update the AI log with this actual prompt and genuine review findings.

Do not implement the CRM or full Data Quality page in this phase. Do not deploy yet.

Provide a complete implementation summary, test results, and instructions for starting the local development server. Stop and wait for my approval.
```
- **Continuation Note:** Resumed after `npm install` completed with `Resume the interrupted Phase 3 implementation from the current project state...` to add `OverviewPage`, `PlaceholderPage`, `App`, `main`, and `src/lib/analytics.test.ts`.
- **Outcome:**
  - Built `src/lib/money.ts` (`BigInt` scaled-integer exact FX arithmetic), `src/lib/analytics.ts`, `src/lib/format.ts`, shadcn-style UI primitives (`src/components/ui/*`), `AppShell`, `FilterBar`, `KpiCards`, `ZoneBranchView`, `MonthlyTrendChart`, `SalespersonRanking`, `ExceptionsTable`, `AssumptionsDrawer`, `OverviewPage`, and `PlaceholderPage`.
  - **Vitest (`npm test`):** `13/13` passed (`32ms` test runtime).
  - **Python ETL (`npm run test:py`):** `19/19` passed (`0.534s`).
  - **Production build (`npm run build`):** `tsc -b && vite build` passed cleanly (`1.45s`).
  - *Visual QA limitation:* Automated Chrome inspection could not connect because Chrome remote debugging (`DevToolsActivePort`) was not enabled in the local browser environment.

### Prompt 4 — Phase 4: Data Quality Report Page (Part B)
- **Date:** 2026-12-21
- **Model / Tool:** Antigravity (Gemini Helium — Medium)
- **Goal:** Replace the Data Quality placeholder with a complete, FX-synchronized Data Quality Report page driven dynamically from `shipments.json` and `audit_summary.json`, matching the existing executive dashboard design system, removing the `Soon` badge, and adding Vitest tests.
- **Actual Prompt (verbatim):**
```text
Phase 3 is approved. Proceed with Phase 4: implement the complete Data Quality Report page required by Part B of the SAR Logistics assignment.

Read docs/data-audit.md, docs/specification.md, src/data/audit_summary.json, the cleaned shipment records and existing analytics utilities.

Replace the Data Quality placeholder with a fully functional page matching the existing professional enterprise dashboard design.

**1. Data Quality Summary**

Display:
- 1,530 raw records.
- 1,500 unique shipment jobs.
- 30 exact duplicate records removed.
- 1,385 active jobs.
- Unresolved date ambiguities.
- Suspected financial outliers.

Use actual generated data rather than hardcoding values. Distinguish raw row counts, unique job counts and overlapping issue counts.

**2. Financial Reconciliation**

Create a clear before-and-after comparison covering raw records, deduplicated records and active business scope.

Show total revenue, cost, gross profit, weighted GP percentage, changes in INR and number of records at each stage.

Include currency-separated reconciliation for INR, USD and AED.

Reuse the existing exact financial calculation logic. Either synchronize with the selected FX settings or clearly label a fixed baseline reconciliation using the approved indicative rates.

Never directly sum mixed currencies.

**3. Data Issues Report**

Cover every issue identified in the original data audit.

For each issue, provide:
- Issue description.
- Actual affected record count.
- Representative job numbers.
- Original and normalized values where available.
- Handling classification: Fixed, Excluded, Flagged or Retained.
- Explanation of the cleaning decision.
- Impact on reporting.

Differentiate inferred date corrections from unresolved date ambiguities, and confirmed data issues from legitimate business exceptions.

**4. Financial Anomaly Analysis**

Display all 9 suspected financial outliers with job number, branch, native currency values, INR values and GP percentage.

Explain why the original values were retained.

Show the financial sensitivity with and without these outliers without presenting hypothetical exclusions as corrected accounting totals.

**5. Branch-Level Action Items**

Create a practical remediation table showing which issues need to be sent back to branches, relevant example jobs, recommended action, suggested responsible team and priority.

Cover ambiguous dates, incorrect salesperson aliases, branch-zone mismatches, suspicious financial amounts, missing invoices and nonzero cancelled shipments.

Do not falsely mark these issues as resolved.

**6. Data Governance and Assumptions**

Explain:
- Indicative currency exchange rates.
- Cancellation policy.
- Date normalization and unresolved ambiguities.
- Financial rounding policy.
- Customer pseudonymization.
- Preservation of the original workbook.

Keep the report concise, readable and useful for management. Reuse existing components and styling.

Add appropriate tests, run all frontend and Python tests, and confirm the production build passes.

Remove the Data Quality Soon badge once the page is complete.

Update the AI log with the genuine Phase 4 prompt, results and any actual issues identified.

Do not start the CRM or deploy the application yet. Provide an implementation summary and wait for my approval.
```
- **Outcome:**
  - Extended `src/types/shipment.ts` with typed `AuditSummary` reconciliation/date-quality structures (`DroppedDuplicateRow`, `CurrencyBreakdownRow`, `ReconciliationStage`).
  - Added pure dynamic helpers in `src/lib/dataQuality.ts` (`computeDynamicReconciliation`, `getFinancialOutliers`, `buildDataIssueCatalog`, `buildBranchRemediationItems`) reusing `src/lib/money.ts` (`BigInt` scaled arithmetic) so Raw/Deduplicated/Active/Sensitivity totals stay live-synchronized with the user's FX settings and never mix currencies.
  - Built `src/pages/DataQualityPage.tsx`, wired it into `src/App.tsx`, and removed the `Soon` badge from Data Quality in `src/components/layout/AppShell.tsx`.
  - Added `src/lib/dataQuality.test.ts` (**5 new tests**).
  - **Vitest (`npm test`):** `18/18` passed (`75ms`).
  - **Python ETL (`npm run test:py`):** `19/19` passed (`0.535s`).
  - **Production build (`npm run build`):** `tsc -b && vite build` passed (`1.49s`).

### Prompt 5 — Phase 5: CRM Enquiry Tracker (Part C)
- **Date:** 2026-12-22
- **Model / Tool:** Antigravity (Gemini Helium — Medium)
- **Goal:** Implement the complete CRM Enquiry Tracker with Pipeline Board (`New`, `Quoted`, `Won`, `Lost`), Follow-ups (`Overdue`, `Due Today`, `Upcoming` using local calendar date), Table View, accessible Add/Edit/Detail modals, versioned `LocalStorage` persistence, honest empty state, production Postgres/RLS design in `README.md`, and Vitest tests.
- **Actual Prompt (verbatim):**
```text
Phase 4 is approved. Proceed with Phase 5: implement the complete CRM Enquiry Tracker required by Part C of the SAR Logistics assignment.

Preserve the existing Overview dashboard, Data Quality Report, financial calculations and shared application architecture.

**1. CRM Dashboard**

Create an original, premium and responsive enquiry management interface matching the existing navy, teal and white enterprise design.

Display dynamic summary cards for:
- Total enquiries
- Open enquiries
- Won enquiries
- Due today
- Overdue follow-ups

Provide a clean pipeline board with four stages: New, Quoted, Won and Lost.

Also provide a practical searchable and filterable table view.

**2. Enquiry Form**

Implement a functional Add Enquiry form with:
- Customer name
- Contact information
- Freight mode (Air or Sea)
- Origin
- Destination
- Expected volume
- Appropriate volume unit (such as kg, CBM or TEU)
- Follow-up date

Generate a unique enquiry ID and creation timestamp automatically. Set the initial stage to New.

Validate all required fields, valid dates and positive volumes. Provide accessible validation messages and confirmation feedback.

**3. Enquiry Management**

Allow users to:
- Add and edit enquiries.
- View enquiry details.
- Move enquiries between New, Quoted, Won and Lost using accessible controls.
- Search and filter enquiries by stage, mode and follow-up status.
- Delete an enquiry only after confirmation.

All counts and pipeline views must update immediately when records change.

**4. Follow-up Management**

Create separate views for overdue, due today and upcoming follow-ups.

Use the current local calendar date, not the historical shipment dashboard reporting snapshot.

Exclude Won and Lost enquiries from pending follow-ups. Allow users to reschedule follow-up dates.

**5. Data Persistence**

Use LocalStorage with a versioned storage key and typed data models.

Ensure enquiries persist after page refresh and reopening the application.

Handle invalid stored data and storage failures gracefully without falsely reporting successful saves.

Start with an honest empty state rather than fabricated customer records. Optional demonstration data must be explicitly labeled and user-initiated.

**6. Production Architecture**

Document in README.md how this prototype would evolve into a production CRM using PostgreSQL or Supabase, authenticated salesperson accounts, server-enforced ownership-based authorization, row-level security and audit trails.

Clearly explain that LocalStorage is suitable for this assignment prototype but does not provide real authentication, shared persistence or production-grade data security.

**7. Testing and Completion**

Create automated tests covering enquiry creation, validation, stage transitions, follow-up classification and LocalStorage persistence.

Remove the Enquiry Tracker Soon badge once implemented.

Run all frontend tests, Python tests and the production build.

Update AI_LOG.md with the actual prompt and honest implementation results.

Do not deploy yet. Provide the implementation summary and test results, then wait for my approval.
```
- **Outcome:**
  - Created `src/types/enquiry.ts`, `src/lib/enquiry.ts` (validation, local-date follow-up classification, versioned `sar_logistics_enquiries_v1` LocalStorage with corrupt-JSON recovery and honest error reporting, user-initiated demo loader), `src/components/crm/EnquiryFormModal.tsx`, `src/components/crm/EnquiryDetailModal.tsx`, `src/pages/EnquiryTrackerPage.tsx`, and `src/lib/enquiry.test.ts` (**9 new tests**).
  - Wired `EnquiryTrackerPage` into `src/App.tsx`, removed the `Soon` badge from **Enquiry Tracker** in `src/components/layout/AppShell.tsx`, and updated `README.md` with run steps and production PostgreSQL/Supabase RLS & audit-trail architecture.
  - Caught and removed 1 unused TypeScript type import (`EnquiryMode`) in `EnquiryTrackerPage.tsx` during `tsc -b`.
  - **Vitest (`npm test`):** `27/27` passed (`89ms` test runtime).
  - **Python ETL (`npm run test:py`):** `19/19` passed (`0.530s`).
  - **Production build (`npm run build`):** passed cleanly after fixing the unused import.

---

## Continuation & Final Refinement (Phase 6 Polish & Pre-Submission QA)

*(Preserved outside the 5 core feature prompts above to keep the log aligned with the assignment's 3–5 key prompts guideline.)*

### Phase 6 — Final UI Polish, Product Experience & QA
- **Date:** 2026-12-23
- **Model / Tool:** Antigravity (Gemini Helium — Medium)
- **Goal:** Polish visual hierarchy, add strictly data-driven dynamic insights to Overview, improve Data Quality quick-jump navigation, remove irrelevant shipment FX/as-of controls from CRM, fix singular/plural & zero-outlier messaging, optimize bundle via lazy loading & code splitting, and verify all tests/build without committing or deploying.
- **Actual Prompt (verbatim):**
```text
Phase 5 is approved. Proceed with Phase 6:
Final UI Polish, Product Experience and Quality Assurance.

The core functionality of Parts A, B and C is complete.
Do not rebuild the application or change existing
financial calculations, data cleaning rules or CRM logic.

1. Upgrade the overall UI to a premium, modern enterprise
   logistics analytics platform with consistent typography,
   spacing, colors, cards, charts and visual hierarchy.

2. Improve the Overview dashboard with concise, actionable
   business insights dynamically derived from the selected
   data. Do not hardcode insights or invent statistics.

3. Improve Data Quality Report readability, navigation
   and visual presentation without hiding audit details.

4. Polish the CRM pipeline board, enquiry forms,
   follow-up lists, table view and empty states.

5. Remove irrelevant shipment FX controls and historical
   reporting dates from the CRM page.

6. Fix minor UX issues:
   - Singular/plural labels such as "1 zones".
   - Neutral messaging when zero outliers are present.
   - Clear filter states and reset behavior.
   - Accessible tooltips and keyboard navigation.

7. Verify responsiveness at 1440px, 1280px, 768px
   and 390px viewport widths.

8. Optimize bundle size through lazy loading and
   code splitting where appropriate.

9. Verify all existing functionality, financial benchmarks,
   CRM persistence, validation and error handling.

10. Run all frontend tests, Python tests and production build.
    Fix any regressions.

11. Review the original assignment and README against every
    mandatory requirement. Document remaining limitations.

12. Preserve honest AI usage documentation and ensure no
    confidential raw data or secrets are exposed.

Avoid unnecessary animations, decorative gradients,
fake metrics and unnecessary new dependencies.

Do not deploy or commit automatically.
Provide a detailed summary of changes, test results
and remaining issues, then wait for my approval.
```
- **Continuation Note:** Interrupted mid-phase due to usage quota limit and resumed cleanly from existing `git status` / `git diff` without reverting or duplicating work.
- **Outcome:**
  - Created `src/lib/insights.ts` (`deriveOverviewInsights`, `pluralize`) and `src/lib/insights.test.ts` (**4 new tests**).
  - Updated `OverviewPage.tsx` (dynamic Key Insights strip, neutral zero-outlier banner, pluralized labels), `FilterBar.tsx` (active filter count badge), `ZoneBranchView.tsx` & `SalespersonRanking.tsx` (pluralized labels), `AssumptionsDrawer.tsx` (Escape-to-close), `DataQualityPage.tsx` (quick-jump section nav with `scroll-mt-20`), `AppShell.tsx` (hid shipment FX/as-of controls & swapped governance note on CRM view).
  - Added `React.lazy` + `Suspense` in `src/App.tsx` and Rollup `manualChunks` in `vite.config.ts`, reducing main app entry chunk from `2,116.46 kB` (`332.92 kB` gzip) to **`97.54 kB`** (`25.52 kB` gzip).
  - **Vitest (`npm test`):** `31/31` passed across 4 test files (`150ms`).
  - **Python ETL (`npm run test:py`):** `19/19` passed (`0.588s`).
  - **Production build (`npm run build`):** passed cleanly (`1.68s`).
  - Verified no raw `.xlsx`/`.csv`/`.xls`/`.ods`/`.env` files are tracked in Git.

---

## Places Where the AI Got Something Wrong (Honest Record)

### Catch #1 — Script bug & naive date-swap over-correction during Phase 1 audit
- **What went wrong:**
  1. In the first draft of the read-only Python audit script (`audit_dataset.py`), iterating over `for jno, rs in dup_jobs.items()` treated the integer frequency count as a list of row dicts and crashed with `TypeError: 'int' object is not iterable`.
  2. More importantly, an initial naive heuristic (*"swap month and day on all Excel serial dates where `day ≤ 12`"*) mistakenly swapped **21 legitimate ISO `YYYY-MM-DD` booking dates** (e.g., `SAR27200`: `2026-10-04` → `2026-04-10`, creating a bogus 181-day invoicing lag; `SAR26164`: `2026-09-12` → `2026-12-09`, creating a bogus -85-day lag!) and masked **4+ ISO-formatted rows** inside `{9,10,11}` (`SAR26230`, `SAR27129`, `SAR26341`).
- **How it was caught:** Checking the month/day frequency histograms of the swapped dates revealed 19 unexpected bookings in Jan–Aug 2026 and 2 in Dec 2026, plus checking the invoicing lag (`invoice_date - booking_date`) against the clean `DD/MM/YYYY` baseline (`3–20 days`). Inspecting individual rows indicated that the underlying source likely mixed `DD/MM/YYYY` (inferred ~96.4%) with ISO `YYYY-MM-DD` (inferred ~3.6%) — **note: these percentages are inferred from the supplied `.xlsx` XML serial-date patterns and lag histograms, not independently confirmed against the original un-imported CSV file**. This led to the chronology-aware resolution rule and explicit `ambiguous_date` flagging instead of blind swapping.

### Catch #2 — Per-row rounded FX drift & ad-hoc verification filter slip during Phase 2
- **What went wrong:**
  1. Storing per-row 2-decimal rounded `revenueInr`/`costInr`/`grossProfitInr` in `src/data/shipments.json` creates a cumulative **₹0.05–₹0.07 drift** if a consumer naively sums those fields (`364,074,952.17` vs exact Decimal `364,074,952.12`), because 52 AED jobs converted at `× 22.90` carry 3–4 decimal digits before rounding.
  2. During an inline verification check on `raw_rows`, a quick one-liner filtered `status != 'Cancelled'` directly on `raw_rows` *without deduplicating first*, temporarily printing `369,502,126.53` instead of the true active revenue `361,720,752.12` (the ETL pipeline itself had the correct order: deduplicate first, then exclude Cancelled).
- **How it was caught:** Cross-checking `sum(shipments.json rounded rows)` against `audit_summary.json` exact `Decimal` sums immediately surfaced the ₹0.05–₹0.07 drift, and comparing the inline check against `clean_shipments.py`'s reconciliation caught the missing dedup step in the verification snippet. Documented `assumptions.roundingPolicy` in both `pipeline/clean_shipments.py` and `docs/data-audit.md` so the Phase 3 frontend will always aggregate from native `revenue`/`cost` × `fxRates` and round once for display.

### Catch #3 — Minor UI copy bug & build/QA observations during Phase 3
- **What went wrong:**
  1. In the sidebar `Source Governance` card (`src/components/layout/AppShell.tsx`), literal markdown backticks (`` `CUST-001`–`CUST-080` ``) were accidentally placed inside JSX text, which would render ugly backtick characters in the browser.
  2. Vite build warned about the single JS chunk (`2,020.11 kB` minified, `311.24 kB` gzip) because `src/data/shipments.json` (~1.67 MB) and `recharts` are bundled together into the main chunk.
  3. Initial `npm install` hung inside the sandbox (no network access) and had to be cancelled and re-run outside the sandbox.
- **How it was caught:** Reviewing written components during the Phase 3 resume caught and fixed the literal backticks in `AppShell.tsx`. The chunk-size warning is noted for optional code-splitting / JSON optimization during final polish (Phase 6/7).

---

## Verification Notes
- Original Excel dataset SHA-256 recorded pre-analysis: `3fd434d52e358cff3a696113078cfe03c1b450953e430255f091979ac3bcaef9` (unchanged).
- Original CSV date-format proportions (`~96.4% DD/MM/YYYY` vs `~3.6% YYYY-MM-DD`) are **inferred** from the `.xlsx` workbook's Excel serial-date patterns and invoice-lag histograms — **not independently confirmed** against the original un-imported CSV file, which was not provided.
- Note on attachments: 3rd uploaded attachment was the HRBP assessment invitation email screenshot (`23rd December 2026` deadline), not a separate Job Description document.
