# AI Usage Log — SAR Logistics Intelligence

This log documents the key prompts used to build this project, how AI output was directed and verified, and honest records of where the AI got things wrong and how they were caught. *(Assignment requirement: 3–5 most important prompts + at least 2 places where AI got something wrong and how you noticed.)*

---

## Key Prompts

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

---

## Places Where the AI Got Something Wrong (To Be Updated Honestly During Build)

*(Will be populated with ≥2 verified real mistakes caught during Phases 1–7, including initial bugs/wrong assumptions during coding and analysis.)*

### Catch #1 — Script bug & naive date-swap over-correction during Phase 1 audit
- **What went wrong:**
  1. In the first draft of the read-only Python audit script (`audit_dataset.py`), iterating over `for jno, rs in dup_jobs.items()` treated the integer frequency count as a list of row dicts and crashed with `TypeError: 'int' object is not iterable`.
  2. More importantly, an initial naive heuristic (*"swap month and day on all Excel serial dates where `day ≤ 12`"*) mistakenly swapped **21 legitimate ISO `YYYY-MM-DD` booking dates** (e.g., `SAR27200`: `2026-10-04` → `2026-04-10`, creating a bogus 181-day invoicing lag; `SAR26164`: `2026-09-12` → `2026-12-09`, creating a bogus -85-day lag!) and masked **4+ ISO-formatted rows** inside `{9,10,11}` (`SAR26230`, `SAR27129`, `SAR26341`).
- **How it was caught:** Checking the month/day frequency histograms of the swapped dates revealed 19 unexpected bookings in Jan–Aug 2026 and 2 in Dec 2026, plus checking the invoicing lag (`invoice_date - booking_date`) against the clean `DD/MM/YYYY` baseline (`3–20 days`). Inspecting individual rows proved the source CSV mixed ~96.4% `DD/MM/YYYY` with ~3.6% `YYYY-MM-DD`, which led to the chronology-aware resolution rule and explicit `ambiguous_date` flagging instead of blind swapping.

---

## Verification Notes
- Original Excel dataset SHA-256 recorded pre-analysis: `3fd434d52e358cff3a696113078cfe03c1b450953e430255f091979ac3bcaef9` (unchanged).
- Note on attachments: 3rd uploaded attachment was the HRBP assessment invitation email screenshot (`23rd December 2026` deadline), not a separate Job Description document.
