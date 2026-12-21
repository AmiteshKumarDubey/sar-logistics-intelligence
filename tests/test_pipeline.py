#!/usr/bin/env python3
"""
Automated unit & integration tests for the SAR Logistics Phase 2 ETL pipeline.

Run with:
    python3 -m unittest discover -s tests -v
"""

from __future__ import annotations

import json
import sys
import unittest
from datetime import date
from decimal import Decimal
from pathlib import Path

REPO_ROOT = Path(__file__).resolve().parent.parent
sys.path.insert(0, str(REPO_ROOT / "pipeline"))

import clean_shipments as cs  # noqa: E402

WORKBOOK_PATH = Path(
    "/Users/amiteshkumardubey/.gemini/antigravity/brain/"
    "78442c3a-5aab-4827-b16b-632c02c30fac/.user_uploaded/"
    "media_1797847367790_dbb82c2d.xlsx"
)
EXPECTED_SOURCE_SHA256 = "3fd434d52e358cff3a696113078cfe03c1b450953e430255f091979ac3bcaef9"


class TestNormalization(unittest.TestCase):
    def test_salesperson_aliases_and_whitespace(self) -> None:
        cases = [
            ("Priya Nair", ("Priya Nair", False)),
            ("priya nair", ("Priya Nair", True)),
            ("Priya N", ("Priya Nair", True)),
            ("Rahul Sharma", ("Rahul Sharma", False)),
            ("rahul sharma", ("Rahul Sharma", True)),
            ("RAHUL SHARMA", ("Rahul Sharma", True)),
            ("Rahul  Sharma", ("Rahul Sharma", True)),
            ("Rahul S", ("Rahul Sharma", True)),
            ("  Amit Patel  ", ("Amit Patel", True)),
            ("Amit Patel", ("Amit Patel", False)),
        ]
        for raw, expected in cases:
            with self.subTest(raw=raw):
                self.assertEqual(cs.normalize_salesperson(raw), expected)

    def test_branch_zone_mismatch_correction(self) -> None:
        self.assertEqual(cs.normalize_zone("Pune", "North"), ("West", True))
        self.assertEqual(cs.normalize_zone("Pune", "West"), ("West", False))
        self.assertEqual(cs.normalize_zone("Kolkata", "East"), ("East", False))
        self.assertEqual(cs.normalize_zone("UnknownCity", "South"), ("South", False))


class TestCurrencyAndGP(unittest.TestCase):
    def test_exact_decimal_fx_conversion(self) -> None:
        fx = {"INR": Decimal("1"), "USD": Decimal("84.00"), "AED": Decimal("22.90")}
        self.assertEqual(cs.convert_to_inr(Decimal("100.00"), "INR", fx), Decimal("100.00"))
        self.assertEqual(cs.convert_to_inr(Decimal("100.50"), "USD", fx), Decimal("8442.00"))
        self.assertEqual(cs.convert_to_inr(Decimal("10.01"), "AED", fx), Decimal("229.2290"))

    def test_unsupported_currency_raises(self) -> None:
        with self.assertRaises(ValueError):
            cs.convert_to_inr(Decimal("10"), "EUR", cs.DEFAULT_FX_RATES)

    def test_weighted_gp_and_zero_revenue(self) -> None:
        rows = [
            {"currency": "INR", "revenue_dec": Decimal("1000"), "cost_dec": Decimal("800")},
            {"currency": "USD", "revenue_dec": Decimal("10"), "cost_dec": Decimal("12")},
            {"currency": "INR", "revenue_dec": Decimal("0"), "cost_dec": Decimal("0")},
        ]
        res = cs.summarize_consolidated_inr(rows, cs.DEFAULT_FX_RATES)
        # Rev = 1000 + 840 = 1840; Cost = 800 + 1008 = 1808; GP = 32; GP% = 32/1840*100 = 1.74%
        self.assertEqual(res["jobs"], 3)
        self.assertEqual(res["revenueInr"], 1840.0)
        self.assertEqual(res["costInr"], 1808.0)
        self.assertEqual(res["grossProfitInr"], 32.0)
        self.assertEqual(res["gpPct"], 1.74)

    def test_zero_total_revenue_returns_none_gp_pct(self) -> None:
        rows = [{"currency": "INR", "revenue_dec": Decimal("0"), "cost_dec": Decimal("0")}]
        res = cs.summarize_consolidated_inr(rows, cs.DEFAULT_FX_RATES)
        self.assertIsNone(res["gpPct"])


class TestDateParsingAndChronology(unittest.TestCase):
    def test_dmy_text_exact(self) -> None:
        b = cs.classify_raw_date("15/11/2026", False)
        i = cs.classify_raw_date("23/11/2026", False)
        p = cs.classify_raw_date(None, False)
        br, ir, pr, flags = cs.resolve_shipment_dates(b, i, p)
        self.assertEqual(br.resolved, date(2026, 11, 15))
        self.assertEqual(br.status, "exact_dmy")
        self.assertEqual(ir.resolved, date(2026, 11, 23))
        self.assertEqual(pr.status, "missing")
        self.assertEqual(flags, [])

    def test_swapped_excel_serial_resolved_by_window_and_lag(self) -> None:
        # 2026-03-11 (March 11) in Excel serial really meant 2026-11-03 (Nov 3)
        b = cs.classify_raw_date(date(2026, 3, 11), True)
        i = cs.classify_raw_date("19/11/2026", False)
        p = cs.classify_raw_date(None, False)
        br, ir, _, flags = cs.resolve_shipment_dates(b, i, p)
        self.assertEqual(br.resolved, date(2026, 11, 3))
        self.assertEqual(br.status, "inferred_swap")
        self.assertEqual(br.raw_display, "excel:2026-03-11")
        self.assertEqual(ir.resolved, date(2026, 11, 19))
        self.assertIn("date_swapped_inferred", flags)
        self.assertNotIn("ambiguous_date", flags)

    def test_legitimate_iso_serial_not_swapped(self) -> None:
        # 2026-10-04 -> 2026-10-08 (swapping to Apr 10 would be out of Sep-Nov booking window)
        b = cs.classify_raw_date(date(2026, 10, 4), True)
        i = cs.classify_raw_date("15/10/2026", False)
        p = cs.classify_raw_date(None, False)
        br, _, _, flags = cs.resolve_shipment_dates(b, i, p)
        self.assertEqual(br.resolved, date(2026, 10, 4))
        self.assertEqual(br.status, "inferred_iso")
        self.assertNotIn("date_swapped_inferred", flags)

    def test_ambiguous_uninvoiced_booking_stays_null(self) -> None:
        b = cs.classify_raw_date(date(2026, 9, 11), True)
        i = cs.classify_raw_date(None, False)
        p = cs.classify_raw_date(None, False)
        br, _, _, flags = cs.resolve_shipment_dates(b, i, p)
        self.assertIsNone(br.resolved)
        self.assertEqual(br.status, "ambiguous")
        self.assertEqual(br.candidates, ("2026-09-11", "2026-11-09"))
        self.assertIn("ambiguous_date", flags)

    def test_confirmed_invoice_before_booking_flagged(self) -> None:
        b = cs.classify_raw_date("22/10/2026", False)
        i = cs.classify_raw_date("17/10/2026", False)
        p = cs.classify_raw_date(None, False)
        br, ir, _, flags = cs.resolve_shipment_dates(b, i, p)
        self.assertEqual(br.resolved, date(2026, 10, 22))
        self.assertEqual(ir.resolved, date(2026, 10, 17))
        self.assertIn("invoice_before_booking", flags)

    def test_invalid_date_text_and_nulls(self) -> None:
        bad = cs.classify_raw_date("32/13/2026", False)
        self.assertEqual(bad.kind, "invalid")
        empty = cs.classify_raw_date("   ", False)
        self.assertEqual(empty.kind, "empty")
        br, ir, pr, _ = cs.resolve_shipment_dates(bad, empty, empty)
        self.assertIsNone(br.resolved)
        self.assertEqual(br.status, "invalid")
        self.assertEqual(ir.status, "missing")
        self.assertEqual(pr.status, "missing")

    def test_payment_metrics_excludes_ambiguous_and_negative_days(self) -> None:
        active = [
            # Eligible paid (30d)
            {
                "jobNo": "SAR10001",
                "invoiceDateStatus": "exact_dmy",
                "paymentDateStatus": "exact_dmy",
                "invoiceDate": "2026-10-01",
                "paymentDate": "2026-10-31",
            },
            # Excluded paid (ambiguous payment date)
            {
                "jobNo": "SAR10002",
                "invoiceDateStatus": "exact_dmy",
                "paymentDateStatus": "ambiguous",
                "invoiceDate": "2026-09-20",
                "paymentDate": None,
            },
            # Excluded paid (invalid chronology pay < inv)
            {
                "jobNo": "SAR10003",
                "invoiceDateStatus": "exact_dmy",
                "paymentDateStatus": "exact_dmy",
                "invoiceDate": "2026-10-20",
                "paymentDate": "2026-10-10",
            },
            # Eligible unpaid >60d as of 2026-12-21 (81d)
            {
                "jobNo": "SAR10004",
                "invoiceDateStatus": "exact_dmy",
                "paymentDateStatus": "missing",
                "invoiceDate": "2026-10-01",
                "paymentDate": None,
            },
            # Excluded unpaid (no invoice)
            {
                "jobNo": "SAR10005",
                "invoiceDateStatus": "missing",
                "paymentDateStatus": "missing",
                "invoiceDate": None,
                "paymentDate": None,
            },
        ]
        m = cs.compute_payment_metrics(active, date(2026, 12, 21))
        self.assertEqual(m["paidJobsEligible"], 1)
        self.assertEqual(m["avgPaymentDays"], 30.0)
        self.assertEqual(m["excludedFromAvgPaymentDays"], {"ambiguousDates": 1, "invalidChronology": 1})
        self.assertEqual(m["unpaidJobsEligible"], 1)
        self.assertEqual(m["unpaidOver60DaysCount"], 1)
        self.assertEqual(m["excludedFromUnpaidAging"], {"noInvoice": 1, "ambiguousInvoiceDate": 0})


@unittest.skipUnless(WORKBOOK_PATH.exists(), "Source Excel workbook not available")
class TestEndToEndPipeline(unittest.TestCase):
    @classmethod
    def setUpClass(cls) -> None:
        cls.records, cls.summary = cs.run_pipeline(WORKBOOK_PATH)

    def test_source_workbook_unchanged(self) -> None:
        self.assertEqual(cs.compute_sha256(WORKBOOK_PATH), EXPECTED_SOURCE_SHA256)

    def test_deduplication_and_canonical_dimensions(self) -> None:
        self.assertEqual(len(self.records), 1500)
        self.assertEqual(len({r["jobNo"] for r in self.records}), 1500)
        self.assertEqual(self.summary["issues"]["exactDuplicatesDropped"]["count"], 30)
        self.assertEqual(self.summary["issues"]["exactDuplicatesDropped"]["conflictingDuplicates"], 0)
        self.assertEqual(self.summary["meta"]["distinctSalespersonsRaw"], 30)
        self.assertEqual(self.summary["meta"]["distinctSalespersonsCanonical"], 24)
        self.assertEqual(self.summary["issues"]["flagCountsDedup"]["branch_zone_mismatch"], 6)
        self.assertEqual(self.summary["issues"]["flagCountsDedup"]["salesperson_normalized"], 34)
        # Ensure Pune always maps to West after cleaning
        self.assertTrue(all(r["zone"] == "West" for r in self.records if r["branch"] == "Pune"))

    def test_financial_reconciliation_benchmarks(self) -> None:
        rec = self.summary["reconciliation"]
        # Raw
        self.assertEqual(rec["raw"]["jobs"], 1530)
        self.assertAlmostEqual(rec["raw"]["revenueInr"], 371856326.53, places=2)
        self.assertAlmostEqual(rec["raw"]["grossProfitInr"], 53180179.95, places=2)
        # Deduplicated
        self.assertEqual(rec["deduplicated"]["jobs"], 1500)
        self.assertAlmostEqual(rec["deduplicated"]["revenueInr"], 364074952.12, places=2)
        self.assertAlmostEqual(rec["deduplicated"]["grossProfitInr"], 51624755.81, places=2)
        # Active (Booked + In transit + Delivered; excludes Cancelled)
        self.assertEqual(rec["active"]["jobs"], 1385)
        self.assertAlmostEqual(rec["active"]["revenueInr"], 361720752.12, places=2)
        self.assertAlmostEqual(rec["active"]["grossProfitInr"], 51375555.81, places=2)
        self.assertAlmostEqual(rec["active"]["gpPct"], 14.20, places=2)
        # Cancelled check
        self.assertEqual(rec["cancelledExcluded"]["jobs"], 115)
        self.assertEqual(rec["cancelledNonZeroOnly"]["jobs"], 10)
        self.assertAlmostEqual(rec["cancelledExcluded"]["revenueInr"], 2354200.00, places=2)
        # Sensitivity (excl. 9 unverified 10x outliers; originals untouched!)
        self.assertEqual(rec["outliers10xOnly"]["jobs"], 9)
        self.assertEqual(rec["sensitivityActiveExcl10xOutliers"]["jobs"], 1376)

    def test_exception_detection_and_separation(self) -> None:
        fc = self.summary["issues"]["flagCountsDedup"]
        self.assertEqual(fc["negative_margin"], 20)
        self.assertEqual(fc["suspected_10x_revenue_typo"], 4)
        self.assertEqual(fc["suspected_10x_cost_typo"], 5)
        self.assertEqual(fc["delivered_no_invoice"], 18)
        self.assertEqual(fc["in_transit_no_invoice"], 3)
        self.assertEqual(fc["paid_while_in_transit"], 70)
        self.assertEqual(fc["cancelled_nonzero_financials"], 10)
        self.assertEqual(fc["invoice_before_booking"], 7)
        self.assertEqual(fc["unpaid_over_60d"], 227)
        # Zero Cancelled records flagged as unpaid_over_60d
        self.assertFalse(any(r["status"] == "Cancelled" and "unpaid_over_60d" in r["flags"] for r in self.records))
        # Zero negative payment days
        self.assertFalse(any(r["paymentDays"] is not None and r["paymentDays"] < 0 for r in self.records))
        # Suspected outliers retain original unmodified revenue/cost
        sar27487 = next(r for r in self.records if r["jobNo"] == "SAR27487")
        self.assertEqual(sar27487["revenue"], 5445100.0)
        self.assertEqual(sar27487["cost"], 492510.0)
        self.assertIn("suspected_10x_revenue_typo", sar27487["flags"])

    def test_snapshot_aging_dates(self) -> None:
        dq = self.summary["dateQuality"]
        self.assertEqual(dq["defaultSnapshot"]["asOfDate"], "2026-12-21")
        self.assertEqual(dq["defaultSnapshot"]["unpaidOver60DaysCount"], 227)
        self.assertEqual(dq["alternativeSnapshot"]["asOfDate"], "2026-12-15")
        self.assertEqual(dq["alternativeSnapshot"]["unpaidOver60DaysCount"], 175)
        self.assertEqual(dq["defaultSnapshot"]["paidJobsEligible"], 431)
        self.assertEqual(dq["defaultSnapshot"]["excludedFromAvgPaymentDays"]["ambiguousDates"], 18)
        self.assertEqual(dq["activeExcludedFromMonthFilter"], 11)

    def test_generated_json_data_minimization(self) -> None:
        ship_txt = (REPO_ROOT / "src/data/shipments.json").read_text(encoding="utf-8")
        audit_txt = (REPO_ROOT / "src/data/audit_summary.json").read_text(encoding="utf-8")
        # No raw workbook customer names should appear in derived deployment JSON
        _, raw_rows, _ = cs.load_xlsx_rows(WORKBOOK_PATH)
        for r in raw_rows:
            cust = str(r["customer"]).strip()
            self.assertNotIn(cust, ship_txt)
            self.assertNotIn(cust, audit_txt)
        # Validate JSON matches schema & count
        loaded = json.loads(ship_txt)
        self.assertEqual(len(loaded), 1500)
        self.assertTrue(all(r["customerCode"].startswith("CUST-") for r in loaded))
        self.assertTrue(all("customer" not in r for r in loaded))


if __name__ == "__main__":
    unittest.main()
