# SAR Logistics Intelligence

Executive sales & operations analytics dashboard, auditable data-quality report, and CRM enquiry tracker built for the **SAR Logistics AI Product Engineer Intern** take-home assignment.

---

## Features Implemented

### Part A — Sales & Operations Overview
- **5 Dynamic KPI Cards (INR):** Total Revenue, Gross Profit, Weighted GP %, Total Jobs, Average Payment Days.
- **Global Filters:** Month, Zone, Branch, Salesperson, Mode (`Air`/`Sea`), Direction (`Import`/`Export`), plus Status (`Active` default excluding `Cancelled`).
- **Exact Multi-Currency Math:** Aggregates exact native currency amounts (`INR`, `USD`, `AED`) × configured FX rates using scaled `BigInt` arithmetic (`src/lib/money.ts`) and rounds once for display — never summing pre-rounded INR values.
- **Interactive Views:** Zone & Branch comparisons (Chart/Table toggle), Monthly trend, Salesperson ranking (sortable by Revenue or GP), and Operational Exceptions table (search, category pills, sorting, pagination).
- **Assumptions & FX Drawer:** Editable indicative FX rates (`USD = ₹84.00`, `AED = ₹22.90`), AR aging snapshot switcher (`2026-12-21` default vs `2026-12-15`), and 10× outlier sensitivity toggle without modifying source data.

### Part B — Data Quality Report
- **Summary & Reconciliation:** `1,530` raw rows → `1,500` unique jobs (`30` exact duplicates removed) → `1,385` active jobs (`115` cancelled excluded by scope policy), with consolidated INR deltas (`Δ Rev`, `Δ GP`) and separate native `INR`, `USD`, and `AED` reconciliations.
- **Issues Catalog:** Distinguishes `Confirmed Data Error`, `Inferred Correction`, `Unresolved Ambiguity`, `Suspected Anomaly — Needs Verification`, `Business Scope Exclusion`, and `Business Exception`.
- **Financial Anomaly Analysis:** Lists all `9` suspected 10× outliers (`revenue/cost > 2.0` or `cost/revenue > 2.0`) unmodified with side-by-side hypothetical sensitivity totals.
- **Recommended Remediation Actions:** Open action items for branch and IT owners.

### Part C — Enquiry Tracker (CRM Slice)
- **Pipeline Board, Follow-ups & Table Views:** Four stages (`New`, `Quoted`, `Won`, `Lost`) with accessible stage transitions, search, filtering (stage, mode, follow-up status), detail view, edit, and delete with confirmation.
- **Follow-up Management:** Separate **Overdue**, **Due Today**, and **Upcoming** queues calculated from the user's **local calendar date** (not the historical shipment reporting snapshot). `Won` and `Lost` enquiries are excluded from pending follow-ups. Supports inline follow-up rescheduling.
- **Versioned LocalStorage Persistence:** Uses key `sar_logistics_enquiries_v1` with schema validation, corrupt-JSON recovery, and honest error reporting on quota/storage failures. Starts with an honest empty state (optional clearly labeled demo records are user-initiated only).

---

## How to Run Locally

```bash
# Install frontend dependencies
npm install

# Start development server (http://localhost:5173)
npm run dev

# Run frontend tests (Vitest)
npm test

# Run Python ETL unit & reconciliation tests
npm run test:py

# Type-check and build production bundle
npm run build
```

To regenerate derived JSON from a local copy of the raw workbook (raw `.xlsx`/`.csv` files remain strictly gitignored):

```bash
python3 pipeline/clean_shipments.py <path-to-shipments.xlsx> \
  --out-dir src/data \
  --as-of 2026-12-21 \
  --alt-as-of 2026-12-15 \
  --usd-inr 84.00 \
  --aed-inr 22.90
```

---

## Part C — Production Architecture & Login / Authorization Design

> **Important limitation of this prototype:** Browser `LocalStorage` is appropriate for a single-user take-home prototype so the static app persists enquiries between visits without a backend server. It does **not** provide real authentication, shared multi-user persistence, backup/recovery, concurrency control, or production-grade data security.

### Proposed Production Stack
- **Database:** Managed **PostgreSQL** (e.g., **Supabase Postgres**) storing normalized `enquiries`, `users`, `branches`, `zones`, and immutable `enquiry_audit_log` tables.
- **Authentication:** **Supabase Auth** (or corporate SSO via OIDC/SAML) issuing short-lived signed JWTs containing the authenticated user's `sub` (`user_id`).
- **API / Backend Layer:** Parameterized server/RPC endpoints (e.g., FastAPI or Supabase PostgREST) validating inputs with schema validators and deriving `owner_id` server-side from the verified JWT — never trusting a client-supplied `salesperson_id`.

### Per-Salesperson Login & Ownership-Based Authorization (RLS)
To ensure each salesperson sees only their own enquiries while regional/zonal managers retain appropriate oversight:

```sql
-- Example Supabase / PostgreSQL Row-Level Security (RLS) policy
ALTER TABLE enquiries ENABLE ROW LEVEL SECURITY;

-- Salespeople: read, create, update only their own enquiries
CREATE POLICY enquiries_owner_select ON enquiries
  FOR SELECT USING (
    owner_id = auth.uid()
    OR EXISTS (
      SELECT 1 FROM user_profiles p
      WHERE p.user_id = auth.uid()
        AND (p.role = 'admin' OR (p.role = 'zonal_head' AND p.zone = enquiries.zone))
    )
  );

CREATE POLICY enquiries_owner_insert ON enquiries
  FOR INSERT WITH CHECK (owner_id = auth.uid());

CREATE POLICY enquiries_owner_update ON enquiries
  FOR UPDATE USING (owner_id = auth.uid())
  WITH CHECK (owner_id = auth.uid());
```

- **Audit Trail:** Trigger-based or service-layer inserts into `enquiry_audit_log` recording `(enquiry_id, actor_user_id, action, old_values, new_values, changed_at)` for every stage change, reschedule, edit, or soft delete.
- **Soft Deletes & Retention:** Prefer `deleted_at` timestamps over hard deletes so commercial history and attribution remain auditable.

---

## Documentation
- [docs/specification.md](docs/specification.md) — requirements, architecture, and phased plan
- [docs/data-audit.md](docs/data-audit.md) — full dataset audit and Phase 2 reconciliation
- [docs/AI_LOG.md](docs/AI_LOG.md) — key prompts, outcomes, and honest record of AI mistakes caught
