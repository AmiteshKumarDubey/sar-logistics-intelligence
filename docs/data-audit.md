# SAR Logistics Dataset Audit Report

**Phase:** Phase 1 — Discovery, Data Audit & Architecture Planning (read-only; no data modified)
**Source file inspected:** `media_1797847367790_dbb82c2d.xlsx` (sheet: `shipments`, 1 of 1 visible sheet; no formulas, no extra columns, no embedded objects)
**Original file SHA-256:** `3fd434d52e358cff3a696113078cfe03c1b450953e430255f091979ac3bcaef9`
**Audit date:** 2026-12-21
**Script:** Programmatic read-only inspection via Python 3.14.3 standard library (`zipfile` + `xml.etree.ElementTree`) to inspect raw XML cell types, Excel serial dates, and style number formats without spreadsheet auto-coercion.

---

## 1. Dataset Overview

| Metric | Value |
| --- | --- |
| Total rows (including header) | 1,531 |
| Total data rows (raw) | 1,530 |
| Unique `job_no` count | 1,500 (`SAR26000`–`SAR27499`, zero format errors) |
| Exact duplicate extra rows | 30 |
| Columns | 16 (`job_no`, `booking_date`, `branch`, `zone`, `salesperson`, `customer`, `mode`, `direction`, `origin`, `destination`, `revenue`, `cost`, `currency`, `invoice_date`, `payment_date`, `status`) |
| Formula cells | 0 |
| Branches | 12 (`Ahmedabad`, `Bengaluru`, `Bhubaneswar`, `Chennai`, `Delhi`, `Guwahati`, `Jaipur`, `Kochi`, `Kolkata`, `Ludhiana`, `Mumbai`, `Pune`) |
| Zones | 4 (`East`, `North`, `South`, `West`) |
| Unique customers | 80 (0 whitespace/casing collisions) |
| Modes | 2 (`Air`: 585, `Sea`: 915 dedup) |
| Directions | 2 (`Export`: 739, `Import`: 761 dedup) |
| Currencies | 3 (`INR`: 1,380, `USD`: 68, `AED`: 52 dedup) |
| Statuses | 4 (`Booked`: 115, `Cancelled`: 115, `Delivered`: 1,039, `In transit`: 231 dedup) |
| Air port codes (14) | `AMD`, `BLR`, `BOM`, `CCU`, `DEL`, `DXB`, `FRA`, `HKG`, `JFK`, `LHR`, `MAA`, `NRT`, `PVG`, `SIN` |
| Sea port codes (14) | `AEJEA`, `CNSHA`, `DEHAM`, `GBFXT`, `INCCU`, `INCOK`, `INMAA`, `INMUN`, `INNSA`, `INVTZ`, `NLRTM`, `SGSIN`, `USNYC`, `VNSGN` |
| Air/Sea code overlap / Direction anomalies | 0 / 0 (all Exports originate in India; all Imports terminate in India) |

> **Source note:** The assignment PDF references `shipments.csv`, while the uploaded file is an `.xlsx` workbook (`shipments` sheet). Inspecting the raw XML revealed that importing the CSV into Excel introduced **type-level date corruption** (detailed in Issue #5 below). Requesting the original un-imported CSV is recommended.

---

## 2. Executive Summary of Issues Found

| # | Issue Category | Raw Count | Dedup Count | Severity | Recommended Action |
| --- | --- | ---: | ---: | --- | --- |
| 1 | Exact duplicate `job_no` rows | 30 extra rows (60 total rows) | 30 `job_no`s duplicated | High | **Exclude** extra copies (keep 1 per `job_no`) |
| 2 | Missing values (`invoice_date`, `payment_date`) | `invoice_date`: 254; `payment_date`: 1,066 | `invoice_date`: 251; `payment_date`: 1,051 | Context-dependent | **Keep blank**; **Flag** `Delivered` w/o invoice (18) & `In transit` w/o invoice (3) |
| 3 | Inconsistent salesperson names (Mumbai only) | 36 rows (30 unique strings) | 34 rows (30 → 24 canonical) | Medium | **Fix** via explicit audited mapping table |
| 4 | Branch-zone mismatches (`Pune` labeled `North`) | 7 rows | 6 rows | Medium | **Fix** to canonical zone (`West`) with audit flag |
| 5 | Mixed/corrupted date formats & ambiguity | `booking_date`: 644 serial / 886 text; `invoice_date`: 517 / 759; `payment_date`: 214 / 250 | 1,060 rows have ≥1 Excel serial date; **343 rows** genuinely ambiguous (`m,d ∈ {9..12}, m≠d`) | Critical | **Parse carefully + Flag** ambiguous dates; **Send back to source** for raw ISO CSV |
| 6 | Invoice date earlier than booking date | — | 7 clear cases (1 pure text-vs-text + 6 resolved) + 1 ambiguous (`SAR26306`) | Medium | **Flag** (do not overwrite dates) |
| 7 | Mixed currencies (`INR`, `USD`, `AED`) | 1,409 INR / 68 USD / 53 AED | 1,380 INR / 68 USD / 52 AED | Critical | **Never sum raw** across currencies; require explicit FX config for INR KPI view |
| 8 | Cancelled shipments (incl. non-zero financials) | 115 total (10 non-zero) | 115 total (10 non-zero) | High | **Exclude** from active sales/revenue KPIs; surface toggle/footnote |
| 9 | Negative margin shipments (incl. 5 extreme) | 20 rows | 20 rows (15 moderate + 5 extreme 10× cost) | High | **Keep & Flag** in Exceptions view (never delete or alter) |
| 10 | Suspicious 10× financial outliers (rev or cost) | 9 rows | 9 rows (4 high-rev + 5 high-cost) | Critical | **Do NOT silently modify**; **Flag** + provide sensitivity toggle |
| 11 | Operational status anomalies (`In transit` already paid) | — | 70 rows | Low–Medium | **Flag** for ops follow-up (`status_possibly_stale`) |

All other columns (`job_no`, `booking_date`, `branch`, `zone`, `salesperson`, `customer`, `mode`, `direction`, `origin`, `destination`, `revenue`, `cost`, `currency`, `status`) have **0 missing or whitespace-only values**. All `INR` revenue values are integers (0 fractional INR rows).

---

## 3. Detailed Issue Findings & Example Job Numbers

### Issue 1: Exact Duplicate `job_no` Records
- **Counts:** 1,530 raw rows contain 1,500 unique `job_no` values — **30 distinct `job_no`s appear exactly twice** (60 total rows; 30 extra duplicate rows).
- **Nature:** Every single duplicated pair is an **exact 16-column match** (0 conflicting duplicates, 0 identical rows under different `job_no`s).
- **Currency split of extra rows:**
  - `INR`: 29 extra rows → Revenue `7,691,720.00`, Cost `6,158,750.00`, GP `1,532,970.00`
  - `AED`: 1 extra row (`SAR27391`) → Revenue `3,915.04`, Cost `2,934.51`, GP `980.53`
  - `USD`: 0 extra rows
- **Example job numbers (first 10 of 30):**
  `SAR26001` (rows 904, 975), `SAR26026` (rows 160, 678), `SAR26029` (rows 701, 1171), `SAR26035` (rows 1005, 1157), `SAR26094` (rows 119, 170), `SAR26096` (rows 1092, 1359), `SAR26208` (rows 605, 1418), `SAR26217` (rows 223, 412), `SAR26305` (rows 396, 748), `SAR26416` (rows 879, 1326).
- **Notable overlap:** Two duplicates also carry non-canonical salesperson names (`SAR26915`: `Priya N`; `SAR27221`: `priya nair`), and one duplicate also carries a branch-zone mismatch (`SAR26851`: `Pune`/`North`).
- **Full list of all 30 duplicate `job_no`s:** `SAR26001`, `SAR26026`, `SAR26029`, `SAR26035`, `SAR26094`, `SAR26096`, `SAR26208`, `SAR26217`, `SAR26305`, `SAR26416`, `SAR26435`, `SAR26484`, `SAR26599`, `SAR26706`, `SAR26711`, `SAR26728`, `SAR26732`, `SAR26758`, `SAR26793`, `SAR26799`, `SAR26825`, `SAR26851`, `SAR26915`, `SAR27133`, `SAR27212`, `SAR27221`, `SAR27321`, `SAR27390`, `SAR27391`, `SAR27474`.

---

### Issue 2: Missing Values (`invoice_date` & `payment_date`)
- **Counts (raw / dedup):**
  - `invoice_date` missing: **254 raw / 251 dedup**
  - `payment_date` missing: **1,066 raw / 1,051 dedup**
  - `payment_date` present while `invoice_date` missing: **0**
- **Breakdown by `status` (raw rows, n = 1,530):**
  - `Booked` (118 raw / 115 dedup): 0 invoiced, 0 paid — **expected**.
  - `Cancelled` (115 raw / 115 dedup): 0 invoiced, 0 paid — **expected**.
  - `Delivered` (1,065 raw / 1,039 dedup): 1,047 raw invoiced, **18 raw & dedup NOT invoiced** (revenue at risk: `4,110,500.00 INR`, cost `3,473,080.00 INR`, all INR).
  - `In transit` (232 raw / 231 dedup): 229 raw invoiced, **3 raw & dedup NOT invoiced** (`SAR27153`, `SAR26713`, `SAR27198` — booked late Nov 2026, `459,410.00 INR` combined revenue).
- **Delivered without invoice (all 18 `job_no`s):**
  `SAR26291`, `SAR27046`, `SAR27056`, `SAR26492`, `SAR26325`, `SAR26049`, `SAR27008`, `SAR26015`, `SAR26927`, `SAR26130`, `SAR27113`, `SAR26785`, `SAR26548`, `SAR26509`, `SAR27422`, `SAR26781`, `SAR27156`, `SAR26461`.
- **Unpaid receivables (dedup):** 800 invoiced jobs have blank `payment_date` (all non-cancelled). Under the corrected date interpretation (see Issue #5):
  - As of **2026-12-15** (max invoice/payment date in dataset): **175 / 800** unpaid > 60 days.
  - As of **2026-12-21** (audit date): **227 / 800** unpaid > 60 days (example oldest: `SAR26205`, `SAR26060`, `SAR27124`, `SAR26474`, `SAR26803`).
  - Under un-corrected raw Excel dates, unpaid > 60 days is falsely inflated to **369** (as of Dec 15) / **421** (as of Dec 21), with absurd ages up to 345 days (`SAR27122`, `SAR26273`, `SAR26861`, `SAR27322`, `SAR26664`).

---

### Issue 3: Inconsistent Salesperson Names
- **Scope:** Every branch except **Mumbai** has exactly 2 clean salesperson names (24 canonical people across 12 branches). **Mumbai** has **8 raw strings** representing just 2 people (`Priya Nair` and `Rahul Sharma`), inflating the distinct salesperson count from **24 → 30**.
- **Counts:** **36 raw rows / 34 deduplicated rows** affected.

| Raw String | Canonical Name | Raw Rows | Dedup Rows | INR Non-Cancelled Rev (Dedup) | Example `job_no`s |
| --- | --- | ---: | ---: | ---: | --- |
| `'priya nair'` | `Priya Nair` | 10 | 9 | 2,029,160 | `SAR27221`, `SAR27250`, `SAR27063`, `SAR26896`, `SAR26912` |
| `'Priya N'` | `Priya Nair` | 4 | 3 | 497,690 | `SAR26915`, `SAR27350`, `SAR26586` |
| `'rahul sharma'` | `Rahul Sharma` | 7 | 7 | 1,174,410 | `SAR26511`, `SAR27452`, `SAR27098`, `SAR26151`, `SAR27377` |
| `'Rahul  Sharma'` (double space) | `Rahul Sharma` | 7 | 7 | 2,067,350 | `SAR26886`, `SAR27096`, `SAR26192`, `SAR26553`, `SAR27427` |
| `'RAHUL SHARMA'` | `Rahul Sharma` | 6 | 6 | 924,260 | `SAR27305`, `SAR26780`, `SAR26523`, `SAR26845`, `SAR27277` |
| `'Rahul S'` | `Rahul Sharma` | 2 | 2 | 726,120 | `SAR26400`, `SAR27095` |

- **Impact:** Without normalization, `Rahul Sharma` appears to have ~₹5.13M revenue instead of ~₹10.02M (losing ~49% of his revenue across 4 variants — dropping him artificially down the leaderboard!), and `Priya Nair` loses ~₹2.53M across 2 variants.

---

### Issue 4: Branch–Zone Mismatches
- **Counts:** **7 raw rows / 6 deduplicated rows** (`SAR26851` is duplicated).
- **Pattern:** All 6 affected records have `branch = Pune` (canonically **West**, 127 of 133 dedup jobs) mis-tagged as `zone = North`. No other branch has any zone inconsistency.
- **Financial impact (INR, dedup, all non-cancelled):** Revenue `1,376,440.00`, Cost `1,222,110.00`, GP `154,330.00` misattributed from West → North.
- **All 6 affected `job_no`s:**
  - `SAR26851` (row 250, dup row 903) — Sneha Iyer, `59,670 INR`, Delivered
  - `SAR26002` (row 468) — Amit Patel, `267,590 INR`, Booked
  - `SAR26989` (row 960) — Amit Patel, `166,860 INR`, Booked
  - `SAR27357` (row 1131) — Amit Patel, `169,730 INR`, Delivered
  - `SAR26229` (row 1338) — Amit Patel, `225,770 INR`, In transit
  - `SAR27464` (row 1423) — Sneha Iyer, `486,820 INR`, Delivered

---

### Issue 5: Ambiguous / Corrupted Date Formats (Critical XML Discovery)
Inspecting the raw `.xlsx` XML (`xl/styles.xml` and `xl/worksheets/sheet1.xml`) uncovered a **two-layer date corruption**:

1. **Storage mismatch inside `.xlsx`:** Each date column mixes **Excel numeric serial dates** (formatted with custom US styles `mm/dd/yyyy` [style id 164] and `m/d/yyyy` [style id 165]) with **raw `DD/MM/YYYY` text strings**:

   | Column | Excel Serial Dates (dedup / raw) | `DD/MM/YYYY` Text (dedup / raw) | Blank (dedup / raw) |
   | --- | ---: | ---: | ---: |
   | `booking_date` | 631 / 644 (`505 mm/dd/yyyy`, `126 m/d/yyyy`) | 869 / 886 | 0 / 0 |
   | `invoice_date` | 509 / 517 (`400 mm/dd/yyyy`, `109 m/d/yyyy`) | 740 / 759 | 251 / 254 |
   | `payment_date` | 205 / 214 (`146 mm/dd/yyyy`, `59 m/d/yyyy`) | 244 / 250 | 1,051 / 1,066 |

   Total dedup rows with **≥1 Excel serial date cell**: **1,060 / 1,500 (70.7%)**.

2. **Root cause proof (US-locale auto-parse month/day swap):**
   - The original source CSV appears to contain ~96.4% `DD/MM/YYYY` dates covering **Sep–Nov 2026** (matching the assignment brief: *"last 3 months"*) plus ~3.6% ISO `YYYY-MM-DD` dates (`booking_date` has **54 unambiguous ISO serials**: 33 with `day > 12` and 21 with `day ∈ {1..8, 12}` and `month ∈ {9,10,11}`, all with `invoice_date - booking_date ∈ [3, 20]` days).
   - When the CSV was imported into US-locale Excel/Sheets, every `DD/MM/YYYY` date with `day ≤ 12` was parsed as `MM/DD/YYYY` — **silently swapping month and day** (e.g., `03/11/2026` meaning 3 Nov became Excel serial `46092` = **2026-03-11**, March 11!). Every `DD/MM/YYYY` date with `day ≥ 13` failed US parsing and remained raw text (`15/11/2026`).
   - Statistical proof across the entire dataset:

   | Metric | As Stored in Excel (No Correction) | With Month/Day Swap on Ambiguous Serials (`day ≤ 12`, excl. 54 known ISO) |
   | --- | --- | --- |
   | `booking_date` month spread | Jan–Dec 2026 (all 12 months!) | Sep–Nov 2026 (519 / 486 / 474 — uniform 3 months!) |
   | `invoice_date` month spread | Jan–Dec 2026 | Sep–Dec 2026 (273 / 432 / 395 / 149) |
   | `payment_date` month spread | Jan–Dec 2026 | Sep–Dec 2026 (1 / 87 / 218 / 143) |
   | `invoice_date < booking_date` count | **460** (lags down to **-333 days**!) | **11** (6 true errors + 5 ISO-vs-swap edge cases; baseline text→text is 3–20d) |
   | `payment_date < invoice_date` count | **146** (lags down to **-333 days**!) | **0** (all 449 paid jobs cleanly within **15–94 days**!) |
   | Mean days invoice → payment (paid, non-cancelled, n=449) | **14.32 days** (nonsensical!) | **42.66 days** (median 41.0d — realistic B2B freight credit!) |

3. **Irreducible ambiguity:** For **343 dedup rows**, at least one date column is an Excel serial where **both month and day are in `{9, 10, 11, 12}` and `month ≠ day`** (e.g., `2026-10-11` could be Oct 11 ISO or Nov 10 swapped). Chronology (`invoice_date - booking_date ∈ [3, 20]`) resolves most of them (137 of 180 `booking_date` pairs favor swapped, 4 favor ISO, 37 fit both, 2 fit neither), but **15 invoiced pairs** and uninvoiced `Booked`/`Cancelled` pairs with `m,d ∈ {9,10,11}` cannot be proven with 100% certainty without the raw CSV.
   - Example swapped serials (`month < 9`): `SAR27047` (`2026-03-11` → inv `19/11/2026`), `SAR27460` (`2026-05-10`), `SAR26825` (`2026-08-09` → inv `23/09/2026`), `SAR27294` (`invoice_date`: `2026-05-12`).
   - Example unambiguous ISO serials (`day > 12`): `SAR26099` (`2026-09-19`), `SAR27352` (`2026-10-26`), `SAR26334` (`2026-10-17`).
   - Example ISO-only edge cases inside `{9,10,11}`: `SAR26230` (`2026-09-10` → inv `16/09/2026`, +6d), `SAR27129` (`2026-09-10` → inv `26/09/2026`, +16d), `SAR26341` (`2026-11-10` → inv `15/11/2026`, +5d), `SAR26164` (`2026-09-12` → inv `15/09/2026`, +3d).

---

### Issue 6: Invoice Date Earlier Than Booking Date
- **Counts (dedup):** **7 confirmed anomalies** (including 1 pure text-vs-text case proving the source data contains real chronology errors) + **1 ambiguous case** (`SAR26306`).
- **Examples:**
  - `SAR27312`: booking `'22/10/2026'` → invoice `'17/10/2026'` (**-5 days**, both raw `DD/MM/YYYY` text — 100% confirmed!)
  - `SAR26205`: `2026-09-08` → `2026-09-03` (-5d)
  - `SAR27164`: `2026-09-12` → `2026-09-05` (-7d)
  - `SAR27450`: `2026-10-16` → `2026-10-07` (-9d)
  - `SAR26848`: `2026-09-19` → `2026-09-09` (-10d)
  - `SAR26544`: `2026-09-22` → `2026-09-07` (-15d)
  - `SAR27467`: `2026-10-07` → `2026-10-01` (-6d)
  - `SAR26306` (ambiguous): `2026-11-09` → `2026-10-28` (-12d) OR ISO `2026-09-11` → `2026-10-28` (+47d)

---

### Issue 7: Mixed Currencies (`INR`, `USD`, `AED`)
- **Counts (raw / dedup):**
  - `INR`: 1,409 raw / 1,380 dedup (92.0%)
  - `USD`: 68 raw / 68 dedup (4.5%)
  - `AED`: 53 raw / 52 dedup (3.5%)
- **Why naive summation fails:** Adding `543,894.68 AED + 204,598.79 USD + 342,214,840 INR` produces a meaningless hybrid number and drastically understates foreign-currency jobs.
- **Implied dataset FX bands (median non-outlier revenue comparison by mode):**
  - **Air:** `INR/USD ≈ 76.7`, `INR/AED ≈ 26.8`
  - **Sea:** `INR/USD ≈ 79.5`, `INR/AED ≈ 21.2`
  - *(Note: these are statistical sanity checks only, NOT official FX rates! The assignment requires INR KPIs, so we must document an explicit configurable FX rate table and never hard-code silent guesses — see Section 6.)*
- **Example non-INR jobs:**
  - `USD`: `SAR27341` (`6,098.92 USD`), `SAR27035` (`417.23 USD`), `SAR27272` (`2,846.51 USD`), `SAR26345` (`2,018.07 USD`), `SAR26489` (`1,565.18 USD`)
  - `AED`: `SAR27127` (`17,631.86 AED`), `SAR26690` (`14,880.09 AED`), `SAR26582` (`6,994.69 AED`), `SAR27298` (`5,742.04 AED`), `SAR26363` (`26,509.73 AED`)

---

### Issue 8: Cancelled Shipments (Zero & Non-Zero Financials)
- **Counts (raw / dedup):** **115** cancelled shipments (all `INR`, 0 duplicates, 0 invoiced, 0 paid):
  - **105** cancelled with `revenue = 0` and `cost = 0` (e.g., `SAR27435`, `SAR26694`, `SAR27167`, `SAR26180`, `SAR26686`).
  - **10** cancelled with **non-zero** `revenue` and `cost` — total Revenue `2,354,200.00 INR`, Cost `2,105,000.00 INR`, GP `249,200.00 INR` (GP% `10.59%`).
- **All 10 non-zero cancelled `job_no`s:**
  `SAR26655` (Mumbai, Air, `291,340`), `SAR26178` (Chennai, Sea, `432,920`), `SAR27256` (Kolkata, Sea, `370,750`), `SAR26909` (Pune, Sea, `327,070`), `SAR27424` (Guwahati, Air, `116,420`), `SAR26914` (Kochi, Sea, `125,000`), `SAR26504` (Bhubaneswar, Sea, `104,100`), `SAR27348` (Bengaluru, Sea, `264,690`), `SAR26983` (Kolkata, Air, `199,420`), `SAR26679` (Ahmedabad, Air, `122,490`).

---

### Issue 9: Negative Margin Shipments
- **Counts (raw / dedup):** **20 jobs** (all `INR`, 0 duplicates). Split clearly into two distinct populations:
  - **15 moderate/realistic negative margins** (`cost/rev` between `1.05×` and `1.28×`, GP% `-5.45%` to `-27.54%`): total Rev `3,758,630.00`, Cost `4,450,340.00`, GP `-691,710.00 INR`.
    - Statuses: `Delivered` (9), `In transit` (5), `Booked` (1: `SAR27033`).
    - All 15 `job_no`s: `SAR27033` (-27.54%, Booked), `SAR27043` (-26.87%), `SAR26304` (-25.84%), `SAR27052` (-25.11%), `SAR26362` (-18.91%), `SAR26105` (-18.89%), `SAR27364` (-18.82%), `SAR26846` (-18.61%), `SAR27207` (-18.49%), `SAR26082` (-13.97%), `SAR26756` (-13.25%), `SAR26446` (-11.76%), `SAR27048` (-10.54%), `SAR26428` (-7.61%), `SAR26027` (-5.45%).
  - **5 extreme 10× cost outliers** (`cost/rev` between `7.63×` and `8.89×`, GP% `-662.83%` to `-788.93%`) — detailed in Issue #10 below.
- Overall status split of all 20 negative-margin jobs: `Delivered`: 13, `In transit`: 6, `Booked`: 1.

---

### Issue 10: Suspicious 10× Financial Outliers (Critical)
Normal non-outlier shipments in **all 3 currencies** have `rev/cost` strictly ≤ `1.351×` (GP% `5.2%` to `26.0%`). Exactly **9 INR jobs** shatter this boundary by an order of magnitude (`7.6×` to `12.7×`) — strongly indicating accidental extra-zero (`10×`) data entry typos:

**A. 4 Suspected 10× Revenue Outliers** (Total Rev `8,895,900.00 INR`, Cost `796,790.00 INR`, GP `+8,099,110.00 INR`):

| `job_no` | Branch | Mode | Status | Revenue (INR) | Cost (INR) | Rev/Cost | GP% |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: |
| `SAR27487` | Chennai | Sea | Delivered | 5,445,100.00 | 492,510.00 | 11.06× | 90.95% |
| `SAR26726` | Bengaluru | Air | Delivered | 1,415,300.00 | 123,900.00 | 11.42× | 91.25% |
| `SAR26703` | Bengaluru | Air | Delivered | 1,344,200.00 | 125,760.00 | 10.69× | 90.64% |
| `SAR27037` | Delhi | Sea | Delivered | 691,300.00 | 54,620.00 | 12.66× | 92.10% |

**B. 5 Suspected 10× Cost Outliers** (Total Rev `1,445,100.00 INR`, Cost `11,823,700.00 INR`, GP `-10,378,600.00 INR`):

| `job_no` | Branch | Mode | Status | Revenue (INR) | Cost (INR) | Cost/Rev | GP% |
| --- | --- | --- | --- | ---: | ---: | ---: | ---: |
| `SAR26691` | Chennai | Sea | Delivered | 494,460.00 | 3,771,900.00 | 7.63× | -662.83% |
| `SAR26802` | Bengaluru | Sea | Delivered | 413,910.00 | 3,403,000.00 | 8.22× | -722.16% |
| `SAR27472` | Delhi | Air | Delivered | 191,920.00 | 1,645,700.00 | 8.57× | -757.49% |
| `SAR26626` | Guwahati | Sea | Delivered | 180,340.00 | 1,603,100.00 | 8.89× | -788.93% |
| `SAR27266` | Jaipur | Sea | In transit | 164,470.00 | 1,400,000.00 | 8.51× | -751.22% |

> **Governance Rule:** We **MUST NOT** silently divide these 9 values by 10 or delete them. We preserve the original values, flag them explicitly, show sensitivity numbers side by side, and escalate them to branch finance teams for invoice/voucher verification.

---

### Issue 11: Operational Status Anomaly (`In transit` Already Paid)
- **Count (dedup):** **70 jobs** (`63 INR`, `7 USD`) have `status = "In transit"` yet already carry a `payment_date`.
- **Examples:** `SAR26858`, `SAR27200`, `SAR27341`, `SAR26401`, `SAR27355`, `SAR27202`, `SAR27485`, `SAR26100`, `SAR27172`, `SAR27066`.
- **Interpretation:** Either legitimate advance/pre-delivery settlement terms exist, OR operations failed to update status from `In transit` → `Delivered`. Flag for clarification.

---

## 4. Revenue & Gross Profit by Currency (No Cross-Currency Mixing)

### INR
| Dataset Stage | Rows | Revenue (INR) | Cost (INR) | Gross Profit (INR) | GP % | Delta vs Previous (GP) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Raw (all rows) | 1,409 | 342,214,840.00 | 293,768,430.00 | 48,446,410.00 | 14.16% | — |
| Deduplicated (unique `job_no`) | 1,380 | 334,523,120.00 | 287,609,680.00 | 46,913,440.00 | 14.02% | -1,532,970.00 (29 dups) |
| Dedup excl. Cancelled *(active baseline)* | 1,265 | 332,168,920.00 | 285,504,680.00 | 46,664,240.00 | 14.05% | -249,200.00 (10 non-zero canc.) |
| *Sensitivity only:* excl. 9 suspected 10× outliers | 1,256 | 321,827,920.00 | 272,884,190.00 | 48,943,730.00 | 15.21% | +2,279,490.00 (net of 4 rev / 5 cost) |

### AED
| Dataset Stage | Rows | Revenue (AED) | Cost (AED) | Gross Profit (AED) | GP % | Delta vs Previous (GP) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Raw (all rows) | 53 | 543,894.68 | 452,734.05 | 91,160.63 | 16.76% | — |
| Deduplicated (unique `job_no`) | 52 | 539,979.64 | 449,799.54 | 90,180.10 | 16.70% | -980.53 (1 dup: `SAR27391`) |
| Dedup excl. Cancelled *(active baseline)* | 52 | 539,979.64 | 449,799.54 | 90,180.10 | 16.70% | 0.00 (no AED cancelled) |

### USD
| Dataset Stage | Rows | Revenue (USD) | Cost (USD) | Gross Profit (USD) | GP % | Delta vs Previous (GP) |
| --- | ---: | ---: | ---: | ---: | ---: | ---: |
| Raw (all rows) | 68 | 204,598.79 | 173,096.51 | 31,502.28 | 15.40% | — |
| Deduplicated (unique `job_no`) | 68 | 204,598.79 | 173,096.51 | 31,502.28 | 15.40% | 0.00 (0 USD dups) |
| Dedup excl. Cancelled *(active baseline)* | 68 | 204,598.79 | 173,096.51 | 31,502.28 | 15.40% | 0.00 (no USD cancelled) |

> **Headline note:** Even after deduplicating and excluding cancelled jobs, the 9 unverified 10× INR outliers swing INR Gross Profit by **-₹2.28M** (GP% `14.05%` vs `15.21%`) and swing individual branch/salesperson rankings massively (e.g., Chennai Sea `SAR27487` adds +₹4.95M GP while `SAR26691` subtracts -₹3.28M GP!).

---

## 5. Recommended Cleaning Rules (Non-Destructive & Auditable)

| Rule ID | Issue | Action | Rule Details | Send Back to Branch? |
| --- | --- | --- | --- | --- |
| `CLN-01` | Exact duplicates (30 extra rows) | **Exclude** | Deduplicate by `job_no` keeping first occurrence; assert all dropped copies are byte-identical (fail fast if a future file has conflicting duplicates). Log every dropped row to `cleaning_report.json`. | Yes — ask why exports double-counted `job_no`s (likely manual copy-paste). |
| `CLN-02` | Salesperson variants (34 dedup rows, Mumbai) | **Fix** | Normalize whitespace/case + apply explicit alias map (`priya n` → `Priya Nair`, `rahul s` → `Rahul Sharma`). Store `salesperson_raw` alongside `salesperson`. | Yes — enforce dropdown validation in branch sheets/CRM. |
| `CLN-03` | Branch–zone mismatches (6 dedup rows, Pune) | **Fix** | Derive `zone` from canonical `BRANCH_ZONE_MAP` (`Pune → West`). Preserve `zone_raw` and add flag `branch_zone_mismatch`. | Yes — lock zone as lookup formula from branch code. |
| `CLN-04` | Mixed/swapped Excel dates | **Fix + Flag** | Parse `DD/MM/YYYY` text strictly as DMY. For Excel serial dates: keep unambiguously ISO rows (`day > 12` or `day ∈ {1..8, 12}, month ∈ {9..11}`) as ISO; evaluate swap (`YYYY-DD-MM → YYYY-MM-DD`) using `invoice_date - booking_date ∈ [3, 20]` and `payment_date >= invoice_date`. Preserve raw serial/text + add `date_resolution` status (`exact_dmy`, `exact_iso`, `inferred_swap`, `ambiguous_date`). | **YES (Critical)** — request original un-imported CSV and standardize all inputs to `YYYY-MM-DD`. |
| `CLN-05` | `invoice_date < booking_date` (7 confirmed + 1 ambig.) | **Flag** | Never alter dates. Tag `invoice_before_booking` for audit & Exceptions view. | Yes — verify billing vs booking date entry. |
| `CLN-06` | Cancelled jobs (115 total, 10 non-zero) | **Exclude from active KPIs** | Exclude `status === "Cancelled"` from default revenue/cost/GP/job-count KPIs; retain in cleaned JSON with toggle to inspect cancelled records separately. | Yes — confirm whether 10 non-zero cancelled jobs had cancellation fees or stale estimates. |
| `CLN-07` | Delivered w/o invoice (18) & In transit w/o invoice (3) | **Flag** | Keep blank dates as `null` (never invent dates). Surface in Exceptions view as billing leakage risk (`delivered_no_invoice`, `in_transit_no_invoice`). | Yes — raise missing customer invoices immediately. |
| `CLN-08` | Negative margins (20 total: 15 moderate + 5 extreme) | **Keep & Flag** | Do **not** drop or modify. Tag `negative_margin` on all 20; also tag extreme ones separately (see `CLN-09`). | Yes — commercial review on 15 losses; accounting check on 5 extreme losses. |
| `CLN-09` | Suspected 10× outliers (9 INR jobs) | **Flag (DO NOT modify)** | Tag `suspected_10x_revenue_typo` (`rev/cost > 2.0`) and `suspected_10x_cost_typo` (`cost/rev > 2.0`). Provide optional dashboard toggle *"Exclude 9 unverified 10× outliers (sensitivity)"* — defaulting to **included with warning banner** so no numbers are silently hidden! | **YES (Critical)** — attach original vendor bills & customer invoices for all 9 jobs. |
| `CLN-10` | `In transit` with `payment_date` (70 jobs) | **Flag** | Tag `paid_while_in_transit` for ops/finance verification. | Yes — update delivery status or confirm advance-payment terms. |
| `CLN-11` | Mixed currencies (`INR`, `USD`, `AED`) | **Convert explicitly + label** | Store native `revenue`, `cost`, `currency`. Convert to INR for consolidated KPIs using **explicit, documented, user-configurable FX rates** (never silently mix currencies). Show original currency badge in tables and allow toggling native breakdown. | Yes — capture booking-date FX rate column at source in ERP/sheet. |

---

## 6. Assumptions & Business Rules Requiring Clarification

Before finalizing production KPIs (email to `nishant.sharma@sartransport.com` if desired, or document transparently in README):

1. **FX Rates for INR Consolidation:** What official/accounting INR conversion rates should be used for `USD` and `AED` (booking-date spot rates, monthly average, or fixed reporting rates, e.g., `1 USD = ₹84` / `1 AED = ₹22.9` vs statistical dataset medians `~78` / `~23`)?
2. **Original Un-Imported CSV (`shipments.csv`):** Can we confirm whether the 54 unambiguous ISO booking dates were intentional and verify the **343 ambiguous Excel-serial rows** (especially the 15 `m,d ∈ {9,10,11}` pairs)?
3. **Reference ("As-Of") Date for `> 60 days unpaid`:** Should aging be computed against `2026-12-21` (current date — 227 jobs), the submission deadline `2026-12-23`, or the dataset max invoice/payment date `2026-12-15` (175 jobs)?
4. **Booked & Cancelled Job Inclusion:**
   - Should **`Booked`** jobs (115, uninvoiced) be included in headline Revenue/GP/Job Count KPIs, or only invoiced/active (`In transit` + `Delivered`) jobs?
   - Are the **10 non-zero `Cancelled`** jobs (`₹2.35M`) dead estimates to exclude, or cancellation/demurrage charges to recognize?
5. **Treatment of 9 Suspected 10× Outliers:** Should headline leadership KPIs include them with a prominent warning banner + sensitivity toggle (recommended for audit honesty), or exclude them by default while displaying them in Exceptions?
6. **Salesperson Ranking Metric:** Should rankings default to `Active Non-Cancelled Revenue (INR)` or `Gross Profit (INR)`, and should `Booked` uninvoiced jobs count toward salesperson credit?
7. **`In transit` with `payment_date` (70 jobs):** Are these advance-paid shipments (normal credit rule) or stale operational status updates?
8. **Negative-margin `Booked` / `In transit` jobs:** Should `SAR27033` (Booked, -27.54%) and the 6 `In transit` negative-margin jobs be flagged as *estimated loss risk* rather than *realized loss*?
9. **Job Description Attachment:** The 3rd uploaded file was the assessment invitation email screenshot (confirming submission deadline **23rd December 2026**, HRBP contact `aman.varma@sarlogisolutions.com`, and company info `SAR Transport Systems Pvt. Ltd.`). No separate formal JD document was present in the attachments.

---

## 7. Phase 2 Implemented ETL Reconciliation & Verification

**Pipeline:** `pipeline/clean_shipments.py` (Python 3 stdlib, strictly read-only on source workbook)  
**Outputs:** `src/data/shipments.json` (1,500 records, customer names pseudonymized as `CUST-001`..`CUST-080`, 0 real names leaked) and `src/data/audit_summary.json`  
**Automated tests:** `tests/test_pipeline.py` — **19/19 passed** (`python3 -m unittest discover -s tests -v`)  
**Approved indicative FX assumptions:** `INR = 1`, `USD = 84.00`, `AED = 22.90` *(indicative reporting assumptions, NOT verified historical accounting spot rates)*

### 7.1 Consolidated INR Reconciliation (Identical FX Assumptions)

| Stage | Jobs | Revenue (INR) | Cost (INR) | Gross Profit (INR) | GP % | Benchmark Check |
| --- | ---: | ---: | ---: | ---: | ---: | --- |
| Raw (all rows) | 1,530 | 371,856,326.53 | 318,676,146.59 | 53,180,179.95 | 14.30% | Exact match (`rev`, `gp`) |
| Deduplicated (unique `job_no`) | 1,500 | 364,074,952.12 | 312,450,196.31 | 51,624,755.81 | 14.18% | Exact match (`rev`, `gp`) |
| Cancelled excluded (10 non-zero) | 115 | 2,354,200.00 | 2,105,000.00 | 249,200.00 | 10.59% | — |
| **Active** (`Booked`, `In transit`, `Delivered`) | **1,385** | **361,720,752.12** | **310,345,196.31** | **51,375,555.81** | **14.20%** | Exact match (`jobs`, `rev`, `gp`, `gp%`) |
| *Sensitivity only:* Active excl. 9 unverified 10× outliers | 1,376 | 351,379,752.12 | 297,724,706.31 | 53,655,045.81 | 15.27% | Originals untouched |
| Suspected 10× outliers only (4 rev + 5 cost) | 9 | 10,341,000.00 | 12,620,490.00 | -2,279,490.00 | -22.04% | Flagged for branch verification |

> **Rounding notes (verified to 4 decimal places in Python `Decimal`):**
> - Exact unrounded Raw sums: `rev = 371,856,326.5320`, `cost = 318,676,146.5850`, `gp = 53,180,179.9470`. Independently rounding each displayed total with `ROUND_HALF_UP` yields `371,856,326.53 − 318,676,146.59` vs `gp = 53,180,179.95` (₹0.01 display difference, driven by 4-decimal AED conversions at `× 22.90`).
> - Summing per-row rounded `revenueInr` / `costInr` / `grossProfitInr` from `shipments.json` drifts by **₹0.05–₹0.07** vs exact `Decimal` totals (`364,074,952.17` vs `364,074,952.12`). Downstream frontend analytics (Phase 3) **must** aggregate from native `revenue`/`cost` × `fxRates` and round once for display.

### 7.2 Date-Resolution Breakdown & Metric Exclusions (Dedup / Active)

| Field | `exact_dmy` | `exact_iso` | `exact_symmetric` | `inferred_swap` | `inferred_iso` | `ambiguous` *(kept `null`)* | `missing` |
| --- | ---: | ---: | ---: | ---: | ---: | ---: | ---: |
| `bookingDate` | 869 | 33 | 48 | 511 | 24 | **15** (11 active, 4 cancelled) | 0 |
| `invoiceDate` | 740 | 0 | 48 | 461 | 0 | **0** | 251 |
| `paymentDate` | 244 | 0 | 21 | 166 | 0 | **18** (all active) | 1,051 |

- **Excluded from `bookingMonth` grouping (active):** **11** jobs with unresolved ambiguous `booking_date` (`SAR27084`, `SAR26394`, `SAR27400`, `SAR26818`, `SAR26543`, `SAR26522`, `SAR27303`, `SAR26842`, `SAR27468`, `SAR26306`, `SAR27375`). Active resolved months: `2026-09` (485), `2026-10` (445), `2026-11` (444).
- **Avg days invoice → payment (active paid jobs):** **42.15 days** (median 40.0d, min 15d, max 88d) across **431 eligible jobs**; **18** paid jobs excluded due to ambiguous `payment_date` (`m,d ∈ {9..12}`, both candidates inside `[15, 95]` days); **0** excluded for invalid chronology.
- **Unpaid > 60 days (active, 800 eligible unpaid invoiced jobs; 136 excluded with no invoice, 0 ambiguous invoice dates):**
  - Default snapshot **`2026-12-21`**: **227** jobs unpaid > 60 days.
  - Alternative snapshot **`2026-12-15`**: **175** jobs unpaid > 60 days.
- **Separation of confirmed data errors vs legitimate business exceptions (`flagCountsDedup`):**
  - *Data-error / normalization flags:* `date_swapped_inferred` (931), `salesperson_normalized` (34), `ambiguous_date` (33), `cancelled_nonzero_financials` (10), `invoice_before_booking` (7), `branch_zone_mismatch` (6), `suspected_10x_cost_typo` (5), `suspected_10x_revenue_typo` (4).
  - *Business-exception flags:* `unpaid_over_60d` (227 as of 2026-12-21), `paid_while_in_transit` (70), `negative_margin` (20), `delivered_no_invoice` (18), `in_transit_no_invoice` (3).
  - *Mathematical note on `invoiceDate`:* All 134 `invoiceDate` Excel serials with `m,d ∈ {9..12}, m ≠ d` resolved uniquely (`0` had both candidates inside the `[3, 20]` day lag window, because swapping `m ≠ d` shifts dates by ≥ 29 days).
