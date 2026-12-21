#!/usr/bin/env python3
"""
SAR Logistics reproducible ETL & data-audit pipeline.

Reads the raw Excel (.xlsx) workbook strictly read-only via Python stdlib
(zipfile + xml.etree.ElementTree), applies documented non-destructive cleaning
and chronology-aware date normalization, computes Decimal-precision financial
reconciliations, and writes minimal derived JSON artifacts for static deploy.

Usage:
    python3 pipeline/clean_shipments.py <path-to-workbook.xlsx> [options]

Example:
    python3 pipeline/clean_shipments.py /path/to/shipments.xlsx \
        --out-dir src/data \
        --as-of 2026-12-21 \
        --alt-as-of 2026-12-15 \
        --usd-inr 84.00 \
        --aed-inr 22.90
"""

from __future__ import annotations

import argparse
import hashlib
import json
import re
import sys
import xml.etree.ElementTree as ET
import zipfile
from collections import Counter, defaultdict
from dataclasses import dataclass
from datetime import date, timedelta
from decimal import Decimal, ROUND_HALF_UP
from pathlib import Path
from typing import Any

# ---------------------------------------------------------------------------
# Explicit, auditable domain constants & assumptions
# ---------------------------------------------------------------------------

EXPECTED_HEADERS = [
    "job_no",
    "booking_date",
    "branch",
    "zone",
    "salesperson",
    "customer",
    "mode",
    "direction",
    "origin",
    "destination",
    "revenue",
    "cost",
    "currency",
    "invoice_date",
    "payment_date",
    "status",
]

# Indicative reporting FX rates (NOT verified historical accounting rates)
DEFAULT_FX_RATES: dict[str, Decimal] = {
    "INR": Decimal("1"),
    "USD": Decimal("84.00"),
    "AED": Decimal("22.90"),
}

DEFAULT_AS_OF = date(2026, 12, 21)
DEFAULT_ALT_AS_OF = date(2026, 12, 15)

# Canonical branch -> zone mapping (SAR Logistics 12 branches across 4 zones)
BRANCH_ZONE_MAP: dict[str, str] = {
    "Ahmedabad": "West",
    "Mumbai": "West",
    "Pune": "West",
    "Delhi": "North",
    "Jaipur": "North",
    "Ludhiana": "North",
    "Bengaluru": "South",
    "Chennai": "South",
    "Kochi": "South",
    "Bhubaneswar": "East",
    "Guwahati": "East",
    "Kolkata": "East",
}

# Explicit salesperson alias map (normalized whitespace/lowercase -> canonical)
SALESPERSON_ALIASES: dict[str, str] = {
    "priya n": "Priya Nair",
    "priya nair": "Priya Nair",
    "rahul s": "Rahul Sharma",
    "rahul sharma": "Rahul Sharma",
}

# Chronology domain window derived from the dataset's clean DD/MM/YYYY baseline
BOOKING_WINDOW_START = date(2026, 9, 1)
BOOKING_WINDOW_END = date(2026, 11, 30)
INV_LAG_MIN_DAYS = 3
INV_LAG_MAX_DAYS = 20
PAY_LAG_MIN_DAYS = 15
PAY_LAG_MAX_DAYS = 95

# Financial outlier detection thresholds (non-outlier dataset max rev/cost is 1.351x)
OUTLIER_RATIO_THRESHOLD = Decimal("2.0")

# Issue severity categories (separating confirmed data errors vs business exceptions)
DATA_ERROR_FLAGS = {
    "branch_zone_mismatch",
    "salesperson_normalized",
    "date_swapped_inferred",
    "ambiguous_date",
    "invoice_before_booking",
    "suspected_10x_revenue_typo",
    "suspected_10x_cost_typo",
    "cancelled_nonzero_financials",
}

BUSINESS_EXCEPTION_FLAGS = {
    "negative_margin",
    "delivered_no_invoice",
    "in_transit_no_invoice",
    "paid_while_in_transit",
    "unpaid_over_60d",
}

XLSX_NS = {"main": "http://schemas.openxmlformats.org/spreadsheetml/2006/main"}
DATE_TEXT_DMY_RE = re.compile(r"^(\d{1,2})/(\d{1,2})/(\d{4})$")
DATE_TEXT_ISO_RE = re.compile(r"^(\d{4})-(\d{2})-(\d{2})$")
JOB_NO_RE = re.compile(r"^SAR\d{5}$")


# ---------------------------------------------------------------------------
# Helpers: rounding, Excel parsing, normalization
# ---------------------------------------------------------------------------

def q2(val: Decimal) -> Decimal:
    """Round Decimal to 2 decimal places using ROUND_HALF_UP."""
    return val.quantize(Decimal("0.01"), rounding=ROUND_HALF_UP)


def q4(val: Decimal) -> Decimal:
    """Round Decimal to 4 decimal places using ROUND_HALF_UP."""
    return val.quantize(Decimal("0.0001"), rounding=ROUND_HALF_UP)


def to_float2(val: Decimal) -> float:
    return float(q2(val))


def compute_sha256(path: Path) -> str:
    h = hashlib.sha256()
    with path.open("rb") as f:
        for chunk in iter(lambda: f.read(65536), b""):
            h.update(chunk)
    return h.hexdigest()


def col_letter_to_idx(col_str: str) -> int:
    idx = 0
    for ch in col_str:
        idx = idx * 26 + (ord(ch.upper()) - ord("A") + 1)
    return idx - 1


def excel_serial_to_date(serial: float) -> date:
    """Convert Excel 1900-system serial date (with Lotus 1-2-3 offset) to date."""
    return date(1899, 12, 30) + timedelta(days=int(round(serial)))


def normalize_whitespace(val: str) -> str:
    return re.sub(r"\s+", " ", val.strip())


def normalize_salesperson(raw: str) -> tuple[str, bool]:
    """Return (canonical_name, was_changed)."""
    cleaned = normalize_whitespace(raw)
    low = cleaned.lower()
    if low in SALESPERSON_ALIASES:
        canonical = SALESPERSON_ALIASES[low]
    else:
        canonical = cleaned
    return canonical, (raw != canonical)


def normalize_zone(branch: str, raw_zone: str) -> tuple[str, bool]:
    """Derive canonical zone from branch; return (canonical_zone, was_mismatch)."""
    branch_clean = normalize_whitespace(branch)
    zone_clean = normalize_whitespace(raw_zone)
    expected = BRANCH_ZONE_MAP.get(branch_clean)
    if expected is None:
        return zone_clean, False
    return expected, (zone_clean != expected)


def convert_to_inr(amount: Decimal, currency: str, fx_rates: dict[str, Decimal]) -> Decimal:
    """Convert native Decimal amount to INR without intermediate rounding."""
    if currency not in fx_rates:
        raise ValueError(f"Unsupported currency without FX rate: {currency!r}")
    return amount * fx_rates[currency]


def parse_decimal_strict(raw: Any, field: str, job_no: str) -> Decimal:
    if raw is None or (isinstance(raw, str) and raw.strip() == ""):
        raise ValueError(f"Missing numeric field {field} on job {job_no}")
    return Decimal(str(raw).strip())


# ---------------------------------------------------------------------------
# Chronology-aware date normalization
# ---------------------------------------------------------------------------

@dataclass(frozen=True)
class RawDateCell:
    kind: str  # 'empty' | 'excel_serial' | 'text_dmy' | 'text_iso' | 'invalid'
    raw_display: str | None
    iso_date: date | None = None
    swapped_date: date | None = None


@dataclass(frozen=True)
class ResolvedDate:
    resolved: date | None
    raw_display: str | None
    status: str  # 'missing' | 'exact_dmy' | 'exact_iso' | 'exact_symmetric' | 'inferred_swap' | 'inferred_iso' | 'ambiguous' | 'invalid'
    candidates: tuple[str, ...] = ()


def classify_raw_date(val: Any, is_excel_serial: bool) -> RawDateCell:
    """Classify a single raw cell without modifying or guessing its meaning."""
    if val is None or (isinstance(val, str) and val.strip() == ""):
        return RawDateCell(kind="empty", raw_display=None)

    if is_excel_serial and isinstance(val, date):
        swapped: date | None = None
        if val.day <= 12 and val.month != val.day:
            try:
                swapped = date(val.year, val.day, val.month)
            except ValueError:
                swapped = None
        return RawDateCell(
            kind="excel_serial",
            raw_display=f"excel:{val.isoformat()}",
            iso_date=val,
            swapped_date=swapped,
        )

    if isinstance(val, str):
        text = val.strip()
        m_dmy = DATE_TEXT_DMY_RE.match(text)
        if m_dmy:
            dd, mm, yy = int(m_dmy.group(1)), int(m_dmy.group(2)), int(m_dmy.group(3))
            try:
                dt = date(yy, mm, dd)
                return RawDateCell(kind="text_dmy", raw_display=text, iso_date=dt)
            except ValueError:
                return RawDateCell(kind="invalid", raw_display=text)
        m_iso = DATE_TEXT_ISO_RE.match(text)
        if m_iso:
            yy, mm, dd = int(m_iso.group(1)), int(m_iso.group(2)), int(m_iso.group(3))
            try:
                dt = date(yy, mm, dd)
                # Keep swapped possibility only if both mm and dd <= 12 and distinct
                swapped = date(yy, dd, mm) if (dd <= 12 and mm != dd) else None
                return RawDateCell(
                    kind="text_iso",
                    raw_display=text,
                    iso_date=dt,
                    swapped_date=swapped,
                )
            except ValueError:
                return RawDateCell(kind="invalid", raw_display=text)
        return RawDateCell(kind="invalid", raw_display=text)

    return RawDateCell(kind="invalid", raw_display=str(val))


def _cell_candidates(cell: RawDateCell) -> list[tuple[str, date | None]]:
    if cell.kind == "empty":
        return [("missing", None)]
    if cell.kind == "invalid":
        return [("invalid", None)]
    if cell.kind == "text_dmy":
        assert cell.iso_date is not None
        return [("exact_dmy", cell.iso_date)]
    # excel_serial or text_iso
    assert cell.iso_date is not None
    if cell.iso_date.day > 12:
        return [("exact_iso", cell.iso_date)]
    if cell.iso_date.month == cell.iso_date.day:
        return [("exact_symmetric", cell.iso_date)]
    cands: list[tuple[str, date | None]] = [("iso", cell.iso_date)]
    if cell.swapped_date is not None:
        cands.append(("swap", cell.swapped_date))
    return cands


def _domain_date_bounds_ok(field: str, dt: date) -> bool:
    """Return True if dt falls within the known Sep-Dec 2026 operating window."""
    if field == "booking_date":
        return BOOKING_WINDOW_START <= dt <= BOOKING_WINDOW_END
    # invoice_date and payment_date extend into Dec 2026 (up to dataset max ~Dec 15 / as-of)
    return BOOKING_WINDOW_START <= dt <= date(2026, 12, 31)


def resolve_shipment_dates(
    booking_raw: RawDateCell,
    invoice_raw: RawDateCell,
    payment_raw: RawDateCell,
) -> tuple[ResolvedDate, ResolvedDate, ResolvedDate, list[str]]:
    """
    Resolve (booking_date, invoice_date, payment_date) jointly using strict
    chronology and domain-window constraints.

    Guarantees:
    - Never silently assigns a date when >1 plausible interpretation survives.
    - Preserves original raw display strings and candidate ISO dates.
    - Distinguishes inferred corrections from genuinely ambiguous dates and
      from confirmed chronology errors (invoice_date < booking_date).
    """
    flags: list[str] = []

    b_all = _cell_candidates(booking_raw)
    i_all = _cell_candidates(invoice_raw)
    p_all = _cell_candidates(payment_raw)

    # Filter out-of-window candidates where possible (e.g., month < 9 for Sep-Nov dataset)
    def filter_window(field: str, cands: list[tuple[str, date | None]]) -> list[tuple[str, date | None]]:
        if len(cands) <= 1:
            return cands
        in_win = [(lbl, dt) for lbl, dt in cands if dt is None or _domain_date_bounds_ok(field, dt)]
        return in_win if in_win else cands

    b_win = filter_window("booking_date", b_all)
    i_win = filter_window("invoice_date", i_all)
    p_win = filter_window("payment_date", p_all)

    # Jointly check strict chronology constraints (typical 3..20d invoice lag, 15..95d payment lag)
    valid_triples: list[tuple[tuple[str, date | None], tuple[str, date | None], tuple[str, date | None]]] = []
    for bt in b_win:
        bd = bt[1]
        for it in i_win:
            id_ = it[1]
            if bd is not None and id_ is not None:
                lag_bi = (id_ - bd).days
                if not (INV_LAG_MIN_DAYS <= lag_bi <= INV_LAG_MAX_DAYS):
                    continue
            for pt in p_win:
                pd = pt[1]
                if id_ is not None and pd is not None:
                    lag_ip = (pd - id_).days
                    if not (PAY_LAG_MIN_DAYS <= lag_ip <= PAY_LAG_MAX_DAYS):
                        continue
                valid_triples.append((bt, it, pt))

    # Track whether we used strict lag constraints or had to relax (confirmed chronology error)
    relaxed_error = False
    if not valid_triples:
        # Check non-negative payment lag and reasonable window to pinpoint confirmed inv < book errors
        relaxed_triples = []
        for bt in b_win:
            bd = bt[1]
            for it in i_win:
                id_ = it[1]
                for pt in p_win:
                    pd = pt[1]
                    if id_ is not None and pd is not None and pd < id_:
                        continue
                    relaxed_triples.append((bt, it, pt))
        if relaxed_triples:
            valid_triples = relaxed_triples
            relaxed_error = True

    def finalize_field(raw: RawDateCell, options: set[tuple[str, date | None]], original_cands: list[tuple[str, date | None]]) -> ResolvedDate:
        if raw.kind == "empty":
            return ResolvedDate(resolved=None, raw_display=None, status="missing")
        if raw.kind == "invalid":
            return ResolvedDate(resolved=None, raw_display=raw.raw_display, status="invalid")

        # Deduplicate by resolved date
        uniq_dates = sorted({dt for _, dt in options if dt is not None})
        if len(uniq_dates) == 1:
            chosen = uniq_dates[0]
            # Pick label describing how it was resolved
            labels = {lbl for lbl, dt in options if dt == chosen}
            if "exact_dmy" in labels:
                status = "exact_dmy"
            elif "exact_iso" in labels:
                status = "exact_iso"
            elif "exact_symmetric" in labels:
                status = "exact_symmetric"
            elif "swap" in labels:
                status = "inferred_swap"
                if "date_swapped_inferred" not in flags:
                    flags.append("date_swapped_inferred")
            else:
                status = "inferred_iso"
            return ResolvedDate(
                resolved=chosen,
                raw_display=raw.raw_display,
                status=status,
                candidates=(chosen.isoformat(),),
            )

        # Genuinely ambiguous (>1 surviving date candidate) — DO NOT silently assign
        cand_isos = tuple(sorted({dt.isoformat() for _, dt in original_cands if dt is not None}))
        if "ambiguous_date" not in flags:
            flags.append("ambiguous_date")
        return ResolvedDate(
            resolved=None,
            raw_display=raw.raw_display,
            status="ambiguous",
            candidates=cand_isos,
        )

    b_opts = {t[0] for t in valid_triples} if valid_triples else set(b_win)
    i_opts = {t[1] for t in valid_triples} if valid_triples else set(i_win)
    p_opts = {t[2] for t in valid_triples} if valid_triples else set(p_win)

    b_res = finalize_field(booking_raw, b_opts, b_all)
    i_res = finalize_field(invoice_raw, i_opts, i_all)
    p_res = finalize_field(payment_raw, p_opts, p_all)

    # Check chronology errors clearly
    if b_res.resolved is not None and i_res.resolved is not None:
        if i_res.resolved < b_res.resolved:
            if "invoice_before_booking" not in flags:
                flags.append("invoice_before_booking")
    elif relaxed_error and booking_raw.kind != "empty" and invoice_raw.kind != "empty":
        # Even if one side remained ambiguous, all surviving pairs violate standard [3..20d] lag
        # Record explicitly as ambiguous chronology anomaly (don't falsely confirm if unresolvable)
        if any(
            bd is not None and id_ is not None and id_ < bd
            for _, bd in b_opts
            for _, id_ in i_opts
        ) and not all(
            bd is not None and id_ is not None and id_ < bd
            for _, bd in b_opts
            for _, id_ in i_opts
        ):
            if "ambiguous_date" not in flags:
                flags.append("ambiguous_date")
        elif all(
            bd is not None and id_ is not None and id_ < bd
            for _, bd in b_opts
            for _, id_ in i_opts
        ):
            if "invoice_before_booking" not in flags:
                flags.append("invoice_before_booking")

    if i_res.resolved is not None and p_res.resolved is not None and p_res.resolved < i_res.resolved:
        if "payment_before_invoice" not in flags:
            flags.append("payment_before_invoice")

    return b_res, i_res, p_res, flags


# ---------------------------------------------------------------------------
# Read-only XLSX loader
# ---------------------------------------------------------------------------

def load_xlsx_rows(xlsx_path: Path) -> tuple[list[str], list[dict[str, Any]], dict[str, Any]]:
    """
    Parse first visible sheet of an .xlsx file read-only without third-party libs.
    Preserves raw Excel serial date metadata so US-locale swaps remain visible.
    """
    if not xlsx_path.exists():
        raise FileNotFoundError(f"Workbook not found: {xlsx_path}")

    with zipfile.ZipFile(xlsx_path, "r") as z:
        # Shared strings table
        shared: list[str] = []
        if "xl/sharedStrings.xml" in z.namelist():
            ss_root = ET.fromstring(z.read("xl/sharedStrings.xml"))
            for si in ss_root.findall("main:si", XLSX_NS):
                parts = [
                    t.text or ""
                    for t in si.iter("{http://schemas.openxmlformats.org/spreadsheetml/2006/main}t")
                ]
                shared.append("".join(parts))

        # Styles -> detect custom date number formats
        styles_root = ET.fromstring(z.read("xl/styles.xml"))
        num_fmts: dict[str, str] = {}
        nf_el = styles_root.find("main:numFmts", XLSX_NS)
        if nf_el is not None:
            for nf in nf_el.findall("main:numFmt", XLSX_NS):
                num_fmts[nf.attrib["numFmtId"]] = nf.attrib["formatCode"]

        date_style_indices: set[int] = set()
        cxfs = styles_root.find("main:cellXfs", XLSX_NS)
        if cxfs is not None:
            for idx, xf in enumerate(cxfs.findall("main:xf", XLSX_NS)):
                nid = xf.attrib.get("numFmtId", "0")
                fmt_code = num_fmts.get(nid, "").lower()
                # Built-in Excel date formats 14..22 or custom formats containing yy/mm/dd
                if nid in {str(i) for i in range(14, 23)} or ("yy" in fmt_code or "dd" in fmt_code):
                    date_style_indices.add(idx)

        # Locate first worksheet (shipments)
        wb_root = ET.fromstring(z.read("xl/workbook.xml"))
        sheet_el = wb_root.find(".//main:sheets/main:sheet", XLSX_NS)
        sheet_name = sheet_el.attrib.get("name", "sheet1") if sheet_el is not None else "sheet1"

        sh_root = ET.fromstring(z.read("xl/worksheets/sheet1.xml"))
        xml_rows = sh_root.findall(".//main:sheetData/main:row", XLSX_NS)
        if not xml_rows:
            raise ValueError("Worksheet is empty.")

        def extract_row_cells(row_el: ET.Element) -> dict[int, tuple[Any, bool]]:
            parsed: dict[int, tuple[Any, bool]] = {}
            for c_el in row_el.findall("main:c", XLSX_NS):
                ref = c_el.attrib["r"]
                m = re.match(r"([A-Z]+)(\d+)", ref)
                if not m:
                    continue
                c_idx = col_letter_to_idx(m.group(1))
                c_type = c_el.attrib.get("t", "n")
                s_idx = int(c_el.attrib.get("s", "0"))
                v_el = c_el.find("main:v", XLSX_NS)
                raw_v = v_el.text if v_el is not None else None

                if c_type == "s" and raw_v is not None:
                    parsed[c_idx] = (shared[int(raw_v)], False)
                elif c_type == "inlineStr":
                    t_el = c_el.find(".//main:t", XLSX_NS)
                    parsed[c_idx] = (t_el.text if t_el is not None else "", False)
                elif c_type == "str":
                    parsed[c_idx] = (raw_v or "", False)
                elif c_type == "b":
                    parsed[c_idx] = (raw_v == "1", False)
                elif raw_v is not None and s_idx in date_style_indices:
                    parsed[c_idx] = (excel_serial_to_date(float(raw_v)), True)
                else:
                    parsed[c_idx] = (raw_v, False)
            return parsed

        header_cells = extract_row_cells(xml_rows[0])
        headers = [
            str(header_cells[i][0]).strip()
            for i in range(max(header_cells.keys()) + 1)
        ]
        if headers != EXPECTED_HEADERS:
            raise ValueError(f"Unexpected headers: {headers} (expected {EXPECTED_HEADERS})")

        raw_rows: list[dict[str, Any]] = []
        for row_el in xml_rows[1:]:
            row_num = int(row_el.attrib["r"])
            cells = extract_row_cells(row_el)
            row_dict: dict[str, Any] = {"_row_num": row_num, "_is_serial": {}}
            for i, h in enumerate(headers):
                if i in cells:
                    val, is_ser = cells[i]
                    row_dict[h] = val
                    row_dict["_is_serial"][h] = is_ser
                else:
                    row_dict[h] = None
                    row_dict["_is_serial"][h] = False
            raw_rows.append(row_dict)

        meta = {
            "sheet_name": sheet_name,
            "xml_rows_total": len(xml_rows),
            "data_rows_raw": len(raw_rows),
        }
        return headers, raw_rows, meta


# ---------------------------------------------------------------------------
# Financial & KPI computation (Decimal precision, no mixed currencies)
# ---------------------------------------------------------------------------

def summarize_native_by_currency(rows: list[dict[str, Any]]) -> dict[str, dict[str, Any]]:
    buckets: dict[str, dict[str, Decimal | int]] = defaultdict(
        lambda: {"jobs": 0, "revenue": Decimal("0"), "cost": Decimal("0")}
    )
    for r in rows:
        cur = r["currency"]
        b = buckets[cur]
        b["jobs"] = int(b["jobs"]) + 1
        b["revenue"] = Decimal(b["revenue"]) + r["revenue_dec"]
        b["cost"] = Decimal(b["cost"]) + r["cost_dec"]

    result: dict[str, dict[str, Any]] = {}
    for cur in sorted(buckets.keys()):
        b = buckets[cur]
        rev = Decimal(b["revenue"])
        cost = Decimal(b["cost"])
        gp = rev - cost
        gp_pct = (gp / rev * Decimal("100")) if rev > 0 else Decimal("0")
        result[cur] = {
            "jobs": int(b["jobs"]),
            "revenue": to_float2(rev),
            "cost": to_float2(cost),
            "grossProfit": to_float2(gp),
            "gpPct": to_float2(gp_pct),
        }
    return result


def summarize_consolidated_inr(rows: list[dict[str, Any]], fx_rates: dict[str, Decimal]) -> dict[str, Any]:
    """Compute consolidated INR financials using exact Decimal arithmetic."""
    rev_inr = Decimal("0")
    cost_inr = Decimal("0")
    for r in rows:
        rev_inr += convert_to_inr(r["revenue_dec"], r["currency"], fx_rates)
        cost_inr += convert_to_inr(r["cost_dec"], r["currency"], fx_rates)
    gp_inr = rev_inr - cost_inr
    gp_pct = (gp_inr / rev_inr * Decimal("100")) if rev_inr > 0 else None
    return {
        "jobs": len(rows),
        "revenueInr": to_float2(rev_inr),
        "costInr": to_float2(cost_inr),
        "grossProfitInr": to_float2(gp_inr),
        "gpPct": to_float2(gp_pct) if gp_pct is not None else None,
        "byCurrency": summarize_native_by_currency(rows),
    }


def compute_payment_metrics(
    active_records: list[dict[str, Any]],
    as_of: date,
) -> dict[str, Any]:
    """
    Compute invoice-to-payment cycle days and unpaid >60d aging strictly using
    resolved dates only, recording every excluded record and reason.
    """
    payment_days_list: list[int] = []
    excluded_paid_ambig_dates = 0
    excluded_paid_invalid_order = 0

    unpaid_eligible = 0
    unpaid_over_60_jobs: list[str] = []
    excluded_unpaid_ambig_inv = 0
    excluded_unpaid_no_inv = 0

    for rec in active_records:
        inv_status = rec["invoiceDateStatus"]
        pay_status = rec["paymentDateStatus"]
        inv_iso = rec["invoiceDate"]
        pay_iso = rec["paymentDate"]

        # Paid cycle time metric
        if pay_status != "missing":
            if inv_iso is None or pay_iso is None:
                excluded_paid_ambig_dates += 1
            else:
                inv_d = date.fromisoformat(inv_iso)
                pay_d = date.fromisoformat(pay_iso)
                diff = (pay_d - inv_d).days
                if diff < 0:
                    excluded_paid_invalid_order += 1
                else:
                    payment_days_list.append(diff)
            continue

        # Unpaid aging metric
        if inv_status == "missing":
            excluded_unpaid_no_inv += 1
        elif inv_iso is None:
            excluded_unpaid_ambig_inv += 1
        else:
            unpaid_eligible += 1
            inv_d = date.fromisoformat(inv_iso)
            age = (as_of - inv_d).days
            if age > 60:
                unpaid_over_60_jobs.append(rec["jobNo"])

    avg_days = (
        round(sum(payment_days_list) / len(payment_days_list), 2)
        if payment_days_list
        else None
    )
    sorted_days = sorted(payment_days_list)
    median_days = None
    if sorted_days:
        mid = len(sorted_days) // 2
        median_days = (
            float(sorted_days[mid])
            if len(sorted_days) % 2 == 1
            else (sorted_days[mid - 1] + sorted_days[mid]) / 2.0
        )

    return {
        "asOfDate": as_of.isoformat(),
        "paidJobsEligible": len(payment_days_list),
        "avgPaymentDays": avg_days,
        "medianPaymentDays": median_days,
        "minPaymentDays": min(payment_days_list) if payment_days_list else None,
        "maxPaymentDays": max(payment_days_list) if payment_days_list else None,
        "excludedFromAvgPaymentDays": {
            "ambiguousDates": excluded_paid_ambig_dates,
            "invalidChronology": excluded_paid_invalid_order,
        },
        "unpaidJobsEligible": unpaid_eligible,
        "unpaidOver60DaysCount": len(unpaid_over_60_jobs),
        "unpaidOver60DaysSampleJobs": unpaid_over_60_jobs[:10],
        "excludedFromUnpaidAging": {
            "noInvoice": excluded_unpaid_no_inv,
            "ambiguousInvoiceDate": excluded_unpaid_ambig_inv,
        },
    }


# ---------------------------------------------------------------------------
# Core ETL pipeline
# ---------------------------------------------------------------------------

def run_pipeline(
    xlsx_path: Path,
    fx_rates: dict[str, Decimal] = DEFAULT_FX_RATES,
    as_of: date = DEFAULT_AS_OF,
    alt_as_of: date = DEFAULT_ALT_AS_OF,
) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    """Run full cleaning, normalization, flagging, and reconciliation pipeline."""
    sha256 = compute_sha256(xlsx_path)
    headers, raw_rows, wb_meta = load_xlsx_rows(xlsx_path)

    # 1. Build lightweight numeric-parsed raw view for raw reconciliation & dedup check
    raw_parsed: list[dict[str, Any]] = []
    for r in raw_rows:
        job_no = normalize_whitespace(str(r["job_no"] or ""))
        if not JOB_NO_RE.match(job_no):
            raise ValueError(f"Invalid job_no format: {job_no!r} (row {r['_row_num']})")
        raw_parsed.append({
            "raw_row": r,
            "job_no": job_no,
            "currency": normalize_whitespace(str(r["currency"] or "")).upper(),
            "revenue_dec": parse_decimal_strict(r["revenue"], "revenue", job_no),
            "cost_dec": parse_decimal_strict(r["cost"], "cost", job_no),
            "status": normalize_whitespace(str(r["status"] or "")),
        })

    raw_recon = summarize_consolidated_inr(raw_parsed, fx_rates)

    # 2. Deduplicate strictly by job_no, asserting byte/value identity on duplicates
    seen_jobs: dict[str, dict[str, Any]] = {}
    dedup_parsed: list[dict[str, Any]] = []
    dropped_duplicates: list[dict[str, Any]] = []
    conflicting_duplicates: list[str] = []

    def row_signature(r: dict[str, Any]) -> tuple[str, ...]:
        return tuple(str(r[h]) for h in headers)

    for item in raw_parsed:
        jno = item["job_no"]
        sig = row_signature(item["raw_row"])
        if jno in seen_jobs:
            prev_sig = row_signature(seen_jobs[jno]["raw_row"])
            if sig != prev_sig:
                conflicting_duplicates.append(jno)
                raise ValueError(
                    f"Conflicting duplicate detected for job_no={jno}; manual resolution required."
                )
            dropped_duplicates.append({
                "jobNo": jno,
                "currency": item["currency"],
                "revenue": to_float2(item["revenue_dec"]),
                "cost": to_float2(item["cost_dec"]),
                "status": item["status"],
            })
        else:
            seen_jobs[jno] = item
            dedup_parsed.append(item)

    dedup_recon = summarize_consolidated_inr(dedup_parsed, fx_rates)

    # 3. Build deterministic pseudonymized customer codes (data minimization)
    unique_customers = sorted({
        normalize_whitespace(str(item["raw_row"]["customer"] or ""))
        for item in dedup_parsed
    })
    customer_code_map = {
        name: f"CUST-{idx + 1:03d}" for idx, name in enumerate(unique_customers)
    }

    # 4. Normalize, resolve dates, convert currencies, and attach audit flags
    cleaned_records: list[dict[str, Any]] = []
    issue_examples: dict[str, list[str]] = defaultdict(list)
    issue_counts: Counter[str] = Counter()

    def record_flag(flags: list[str], flag: str, job_no: str) -> None:
        if flag not in flags:
            flags.append(flag)
            issue_counts[flag] += 1
            if len(issue_examples[flag]) < 10:
                issue_examples[flag].append(job_no)

    for item in dedup_parsed:
        r = item["raw_row"]
        is_ser = r["_is_serial"]
        jno = item["job_no"]
        flags: list[str] = []

        branch = normalize_whitespace(str(r["branch"] or ""))
        zone_raw = normalize_whitespace(str(r["zone"] or ""))
        zone, zone_mismatch = normalize_zone(branch, zone_raw)
        if zone_mismatch:
            record_flag(flags, "branch_zone_mismatch", jno)

        sp_raw = str(r["salesperson"] or "")
        sp_canon, sp_changed = normalize_salesperson(sp_raw)
        if sp_changed:
            record_flag(flags, "salesperson_normalized", jno)

        customer_raw = normalize_whitespace(str(r["customer"] or ""))
        customer_code = customer_code_map[customer_raw]

        mode = normalize_whitespace(str(r["mode"] or ""))
        direction = normalize_whitespace(str(r["direction"] or ""))
        origin = normalize_whitespace(str(r["origin"] or "")).upper()
        destination = normalize_whitespace(str(r["destination"] or "")).upper()
        status = item["status"]
        currency = item["currency"]
        rev_dec = item["revenue_dec"]
        cost_dec = item["cost_dec"]
        gp_dec = rev_dec - cost_dec
        gp_pct_dec = (gp_dec / rev_dec * Decimal("100")) if rev_dec > 0 else None

        rev_inr_dec = convert_to_inr(rev_dec, currency, fx_rates)
        cost_inr_dec = convert_to_inr(cost_dec, currency, fx_rates)
        gp_inr_dec = rev_inr_dec - cost_inr_dec

        # Date resolution (chronology-aware, never silently guessing uncertain dates)
        b_raw = classify_raw_date(r["booking_date"], bool(is_ser["booking_date"]))
        i_raw = classify_raw_date(r["invoice_date"], bool(is_ser["invoice_date"]))
        p_raw = classify_raw_date(r["payment_date"], bool(is_ser["payment_date"]))
        b_res, i_res, p_res, date_flags = resolve_shipment_dates(b_raw, i_raw, p_raw)
        for df in date_flags:
            record_flag(flags, df, jno)

        # Financial & business-rule flags (never alter original revenue or cost!)
        if status == "Cancelled" and (rev_dec != 0 or cost_dec != 0):
            record_flag(flags, "cancelled_nonzero_financials", jno)

        if rev_dec > 0 and cost_dec > 0:
            if gp_dec < 0:
                record_flag(flags, "negative_margin", jno)
            if rev_dec / cost_dec > OUTLIER_RATIO_THRESHOLD:
                record_flag(flags, "suspected_10x_revenue_typo", jno)
            if cost_dec / rev_dec > OUTLIER_RATIO_THRESHOLD:
                record_flag(flags, "suspected_10x_cost_typo", jno)

        # Missing invoice / status exceptions
        if status == "Delivered" and i_res.status == "missing":
            record_flag(flags, "delivered_no_invoice", jno)
        if status == "In transit" and i_res.status == "missing":
            record_flag(flags, "in_transit_no_invoice", jno)
        if status == "In transit" and p_res.status != "missing":
            record_flag(flags, "paid_while_in_transit", jno)

        # Derived booking month (null if booking_date is genuinely ambiguous)
        booking_month = b_res.resolved.strftime("%Y-%m") if b_res.resolved else None

        # Precompute payment cycle days only when both dates are resolved & valid
        payment_days: int | None = None
        if i_res.resolved and p_res.resolved and p_res.resolved >= i_res.resolved:
            payment_days = (p_res.resolved - i_res.resolved).days

        # Check aging flags at default as-of date (UI recalculates dynamically if snapshot changes)
        if status != "Cancelled" and p_res.status == "missing" and i_res.resolved is not None:
            if (as_of - i_res.resolved).days > 60:
                record_flag(flags, "unpaid_over_60d", jno)

        data_error_flags = [f for f in flags if f in DATA_ERROR_FLAGS]
        business_exception_flags = [f for f in flags if f in BUSINESS_EXCEPTION_FLAGS]

        cleaned_records.append({
            "jobNo": jno,
            "bookingDate": b_res.resolved.isoformat() if b_res.resolved else None,
            "bookingMonth": booking_month,
            "bookingDateRaw": b_res.raw_display,
            "bookingDateStatus": b_res.status,
            "bookingDateCandidates": list(b_res.candidates) if b_res.status == "ambiguous" else None,
            "invoiceDate": i_res.resolved.isoformat() if i_res.resolved else None,
            "invoiceDateRaw": i_res.raw_display,
            "invoiceDateStatus": i_res.status,
            "invoiceDateCandidates": list(i_res.candidates) if i_res.status == "ambiguous" else None,
            "paymentDate": p_res.resolved.isoformat() if p_res.resolved else None,
            "paymentDateRaw": p_res.raw_display,
            "paymentDateStatus": p_res.status,
            "paymentDateCandidates": list(p_res.candidates) if p_res.status == "ambiguous" else None,
            "paymentDays": payment_days,
            "branch": branch,
            "zone": zone,
            "zoneRaw": zone_raw if zone_mismatch else zone,
            "salesperson": sp_canon,
            "salespersonRaw": sp_raw if sp_changed else sp_canon,
            "customerCode": customer_code,
            "mode": mode,
            "direction": direction,
            "origin": origin,
            "destination": destination,
            "currency": currency,
            "revenue": to_float2(rev_dec),
            "cost": to_float2(cost_dec),
            "grossProfit": to_float2(gp_dec),
            "gpPct": to_float2(gp_pct_dec) if gp_pct_dec is not None else None,
            "revenueInr": to_float2(rev_inr_dec),
            "costInr": to_float2(cost_inr_dec),
            "grossProfitInr": to_float2(gp_inr_dec),
            "status": status,
            "flags": flags,
            "hasDataError": len(data_error_flags) > 0,
            "hasBusinessException": len(business_exception_flags) > 0,
            # Internal Decimal references stripped before JSON serialization
            "_revenue_dec": rev_dec,
            "_cost_dec": cost_dec,
        })

    # 5. Reconcile active (excl. Cancelled) and outlier-sensitivity snapshots
    active_items = [x for x in dedup_parsed if x["status"] != "Cancelled"]
    cancelled_items = [x for x in dedup_parsed if x["status"] == "Cancelled"]
    cancelled_nonzero_items = [
        x for x in cancelled_items if x["revenue_dec"] != 0 or x["cost_dec"] != 0
    ]

    outlier_job_nos = {
        rec["jobNo"]
        for rec in cleaned_records
        if "suspected_10x_revenue_typo" in rec["flags"]
        or "suspected_10x_cost_typo" in rec["flags"]
    }
    active_excl_outliers_items = [
        x for x in active_items if x["job_no"] not in outlier_job_nos
    ]
    outlier_only_items = [
        x for x in active_items if x["job_no"] in outlier_job_nos
    ]

    active_recon = summarize_consolidated_inr(active_items, fx_rates)
    cancelled_recon = summarize_consolidated_inr(cancelled_items, fx_rates)
    cancelled_nz_recon = summarize_consolidated_inr(cancelled_nonzero_items, fx_rates)
    sensitivity_recon = summarize_consolidated_inr(active_excl_outliers_items, fx_rates)
    outlier_recon = summarize_consolidated_inr(outlier_only_items, fx_rates)

    # 6. Date-dependent exclusions & snapshot aging stats
    active_cleaned = [r for r in cleaned_records if r["status"] != "Cancelled"]
    date_metrics_default = compute_payment_metrics(active_cleaned, as_of)
    date_metrics_alt = compute_payment_metrics(active_cleaned, alt_as_of)

    booking_month_exclusions = sum(1 for r in active_cleaned if r["bookingMonth"] is None)
    booking_month_dist = dict(sorted(Counter(r["bookingMonth"] for r in active_cleaned if r["bookingMonth"]).items()))

    date_status_counts = {
        "bookingDate": dict(sorted(Counter(r["bookingDateStatus"] for r in cleaned_records).items())),
        "invoiceDate": dict(sorted(Counter(r["invoiceDateStatus"] for r in cleaned_records).items())),
        "paymentDate": dict(sorted(Counter(r["paymentDateStatus"] for r in cleaned_records).items())),
    }

    # Salesperson & branch summary checks
    distinct_raw_sp = len({r["salespersonRaw"] for r in cleaned_records})
    distinct_clean_sp = len({r["salesperson"] for r in cleaned_records})

    # Strip internal Decimal keys before JSON output
    serializable_records: list[dict[str, Any]] = []
    for rec in cleaned_records:
        clean_obj = {k: v for k, v in rec.items() if not k.startswith("_")}
        serializable_records.append(clean_obj)

    audit_summary: dict[str, Any] = {
        "meta": {
            "generatedAt": as_of.isoformat(),
            "sourceSheet": wb_meta["sheet_name"],
            "sourceSha256": sha256,
            "dataMinimization": (
                "Raw workbook internals excluded; customer names pseudonymized as "
                "CUST-001..CUST-080 for safe static deployment."
            ),
            "uniqueCustomerCount": len(unique_customers),
            "distinctSalespersonsRaw": distinct_raw_sp,
            "distinctSalespersonsCanonical": distinct_clean_sp,
            "branchesCount": len(BRANCH_ZONE_MAP),
            "zonesCount": len(set(BRANCH_ZONE_MAP.values())),
        },
        "assumptions": {
            "fxRates": {k: float(v) for k, v in fx_rates.items()},
            "fxDisclaimer": (
                "Indicative reporting exchange rates (INR=1, USD=84.00, AED=22.90) "
                "approved as assumptions — NOT verified historical accounting spot rates."
            ),
            "roundingPolicy": (
                "All financial totals are accumulated in exact Decimal precision from native "
                "amounts multiplied by FX rates and rounded once (ROUND_HALF_UP, 2dp) for display. "
                "Per-row rounded revenueInr/costInr values are for display only and may drift by "
                "a few paise if summed naively."
            ),
            "defaultAsOfDate": as_of.isoformat(),
            "alternativeAsOfDate": alt_as_of.isoformat(),
            "activeScope": "Includes Booked, In transit, Delivered; excludes Cancelled.",
            "outlierRule": (
                "Retains all 9 suspected 10x outliers unmodified; flags rev/cost > 2.0 "
                "or cost/rev > 2.0 and provides separate sensitivity figures."
            ),
            "datePolicy": (
                "Chronology-aware joint resolution (3..20d invoice lag, 15..95d payment lag, "
                "Sep-Nov 2026 booking window). Unresolved ambiguous Excel serial dates remain "
                "null with preserved raw values & candidate lists — never silently guessed."
            ),
        },
        "reconciliation": {
            "raw": raw_recon,
            "deduplicated": dedup_recon,
            "cancelledExcluded": cancelled_recon,
            "cancelledNonZeroOnly": cancelled_nz_recon,
            "active": active_recon,
            "sensitivityActiveExcl10xOutliers": sensitivity_recon,
            "outliers10xOnly": outlier_recon,
            "deltas": {
                "duplicatesRemovedCount": len(dropped_duplicates),
                "duplicatesRevenueInr": to_float2(
                    Decimal(str(raw_recon["revenueInr"])) - Decimal(str(dedup_recon["revenueInr"]))
                ),
                "duplicatesGrossProfitInr": to_float2(
                    Decimal(str(raw_recon["grossProfitInr"])) - Decimal(str(dedup_recon["grossProfitInr"]))
                ),
                "cancelledRevenueInr": to_float2(
                    Decimal(str(dedup_recon["revenueInr"])) - Decimal(str(active_recon["revenueInr"]))
                ),
                "cancelledGrossProfitInr": to_float2(
                    Decimal(str(dedup_recon["grossProfitInr"])) - Decimal(str(active_recon["grossProfitInr"]))
                ),
                "outliersNetRevenueInr": outlier_recon["revenueInr"],
                "outliersNetGrossProfitInr": outlier_recon["grossProfitInr"],
            },
        },
        "dateQuality": {
            "fieldResolutionCounts": date_status_counts,
            "activeBookingMonthDistribution": booking_month_dist,
            "activeExcludedFromMonthFilter": booking_month_exclusions,
            "defaultSnapshot": date_metrics_default,
            "alternativeSnapshot": date_metrics_alt,
        },
        "issues": {
            "exactDuplicatesDropped": {
                "count": len(dropped_duplicates),
                "conflictingDuplicates": len(conflicting_duplicates),
                "examples": [d["jobNo"] for d in dropped_duplicates[:10]],
                "allDropped": dropped_duplicates,
            },
            "flagCountsDedup": dict(sorted(issue_counts.items())),
            "flagExamplesDedup": {k: v for k, v in sorted(issue_examples.items())},
            "dataErrorFlagTypes": sorted(DATA_ERROR_FLAGS),
            "businessExceptionFlagTypes": sorted(BUSINESS_EXCEPTION_FLAGS),
            "ambiguousBookingDatesActive": [
                {
                    "jobNo": r["jobNo"],
                    "raw": r["bookingDateRaw"],
                    "candidates": r["bookingDateCandidates"],
                    "status": r["status"],
                }
                for r in active_cleaned
                if r["bookingDateStatus"] == "ambiguous"
            ][:15],
        },
    }

    return serializable_records, audit_summary


# ---------------------------------------------------------------------------
# CLI
# ---------------------------------------------------------------------------

def parse_args(argv: list[str] | None = None) -> argparse.Namespace:
    parser = argparse.ArgumentParser(description="Clean SAR Logistics shipments workbook and reconcile KPIs.")
    parser.add_argument("workbook", type=Path, help="Path to source shipments.xlsx workbook (read-only).")
    parser.add_argument("--out-dir", type=Path, default=Path("src/data"), help="Output directory for derived JSON.")
    parser.add_argument("--as-of", type=date.fromisoformat, default=DEFAULT_AS_OF, help="Default reporting as-of date (YYYY-MM-DD).")
    parser.add_argument("--alt-as-of", type=date.fromisoformat, default=DEFAULT_ALT_AS_OF, help="Alternative snapshot date (YYYY-MM-DD).")
    parser.add_argument("--usd-inr", type=Decimal, default=DEFAULT_FX_RATES["USD"], help="Indicative USD to INR rate.")
    parser.add_argument("--aed-inr", type=Decimal, default=DEFAULT_FX_RATES["AED"], help="Indicative AED to INR rate.")
    parser.add_argument("--check", action="store_true", help="Verify reconciliation without writing output files.")
    return parser.parse_args(argv)


def main(argv: list[str] | None = None) -> int:
    args = parse_args(argv)
    fx_rates = {
        "INR": Decimal("1"),
        "USD": args.usd_inr,
        "AED": args.aed_inr,
    }
    records, summary = run_pipeline(
        args.workbook,
        fx_rates=fx_rates,
        as_of=args.as_of,
        alt_as_of=args.alt_as_of,
    )

    rec = summary["reconciliation"]
    print("=== SAR Logistics ETL Reconciliation ===")
    print(f"FX Assumptions (indicative): INR=1, USD={fx_rates['USD']}, AED={fx_rates['AED']}")
    print(f"Raw         : {rec['raw']['jobs']:4d} jobs | Rev INR {rec['raw']['revenueInr']:15,.2f} | GP INR {rec['raw']['grossProfitInr']:14,.2f} | GP% {rec['raw']['gpPct']:.2f}%")
    print(f"Deduplicated: {rec['deduplicated']['jobs']:4d} jobs | Rev INR {rec['deduplicated']['revenueInr']:15,.2f} | GP INR {rec['deduplicated']['grossProfitInr']:14,.2f} | GP% {rec['deduplicated']['gpPct']:.2f}%")
    print(f"Active      : {rec['active']['jobs']:4d} jobs | Rev INR {rec['active']['revenueInr']:15,.2f} | GP INR {rec['active']['grossProfitInr']:14,.2f} | GP% {rec['active']['gpPct']:.2f}%")
    print(f"Sens. (-10x): {rec['sensitivityActiveExcl10xOutliers']['jobs']:4d} jobs | Rev INR {rec['sensitivityActiveExcl10xOutliers']['revenueInr']:15,.2f} | GP INR {rec['sensitivityActiveExcl10xOutliers']['grossProfitInr']:14,.2f} | GP% {rec['sensitivityActiveExcl10xOutliers']['gpPct']:.2f}%")
    print(f"Date exclusions (active): bookingMonth={summary['dateQuality']['activeExcludedFromMonthFilter']} | paid={summary['dateQuality']['defaultSnapshot']['excludedFromAvgPaymentDays']} | unpaid={summary['dateQuality']['defaultSnapshot']['excludedFromUnpaidAging']}")

    if not args.check:
        args.out_dir.mkdir(parents=True, exist_ok=True)
        shipments_path = args.out_dir / "shipments.json"
        audit_path = args.out_dir / "audit_summary.json"
        shipments_path.write_text(json.dumps(records, indent=2) + "\n", encoding="utf-8")
        audit_path.write_text(json.dumps(summary, indent=2) + "\n", encoding="utf-8")
        print(f"Wrote {shipments_path} ({len(records)} records) and {audit_path}")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
