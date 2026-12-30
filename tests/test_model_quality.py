import datetime as dt
import json
import sys
import tempfile
import unittest
from pathlib import Path
from unittest.mock import patch

sys.path.insert(0, str(Path(__file__).resolve().parents[1] / "scripts"))
from chronological import folds, block_intervals
import enhanced_model as enhanced
import rolling_backtest as rolling
import promote_enhanced as promotion


def history():
    rows = []
    for day, count in enumerate((2, 4, 3, 2, 5, 1, 4)):
        for _ in range(count):
            rows.append(dict(id=str(len(rows)), date=(dt.date(2025, 10, 1)+dt.timedelta(days=day)).isoformat(),
                             home_win=len(rows)%2))
    return rows


def good_report():
    return dict(evaluation_version=enhanced.EVALUATION_VERSION, status="evaluated",
                features=list(enhanced.FEATURES), unique_test_games=200,
                enhanced_outperformed_baseline=True,
                models={"baseline": {"n": 200, "brier": .25, "log_loss": .7, "accuracy": .5},
                        "enhanced": {"n": 200, "brier": .2, "log_loss": .6, "accuracy": .6}})


class ChronologicalTests(unittest.TestCase):
    def test_complete_days_no_duplicate_or_skipped_test_rows(self):
        rows = history()
        partitions = list(folds(rows, lambda r:r["date"], initial=3, step=4))
        self.assertEqual(len(partitions[0][0]), 6)
        tested = []
        for training, testing in partitions:
            self.assertLess(training[-1]["date"], testing[0]["date"])
            tested.extend(r["id"] for r in testing)
        self.assertEqual(tested, [r["id"] for r in rows[6:]])
        self.assertEqual(len(tested), len(set(tested)))

    def test_same_folds_for_both_models_and_exact_sample_count(self):
        with patch.object(enhanced, "fit", return_value=[]), patch.object(enhanced, "forecast", side_effect=lambda w,r,e: .8 if r["home_win"] and e else .2 if e else .5):
            result = enhanced.evaluate(history(), initial=3, step=4)
        b,e = result["models"]["baseline"],result["models"]["enhanced"]
        self.assertEqual(b["folds"],e["folds"])
        self.assertEqual(b["n"],15)
        self.assertEqual(e["n"],result["unique_test_games"])
        self.assertTrue(result["enhanced_outperformed_baseline"])
        self.assertTrue(all(a["end"]<b["start"] for a,b in zip(e["folds"],e["folds"][1:])))
        self.assertFalse(result["uncertainty"]["available"])

    def test_duplicate_id_rejected(self):
        rows = history()
        with self.assertRaisesRegex(ValueError,"Duplicate"):
            enhanced.evaluate(rows+[rows[-1]], initial=3, step=4)

    def test_baseline_rolling_uses_same_date_boundary(self):
        rows = [(r["date"],[.5,.5,1,1],r["home_win"]) for r in history()]
        with patch.object(rolling,"train",return_value=[0.]*5):
            result=rolling.evaluate(rows,initial=3,step=4)
        self.assertEqual(result["evaluated_games"],15)
        for fold in result["folds"]:
            self.assertLess(fold["train_end"],fold["test_start"])

    def test_week_bootstrap_is_paired_reproducible_and_finite(self):
        rows = []
        for week in range(12):
            for y in (0,1):
                day=(dt.date(2025,1,6)+dt.timedelta(weeks=week)).isoformat()
                rows.append((day,y,.5,.8 if y else .2))
        a=block_intervals(rows,replicates=200)
        self.assertEqual(a,block_intervals(rows,replicates=200))
        self.assertTrue(a["available"])
        self.assertEqual(a["blocks"],12)
        self.assertLess(a["enhanced_minus_baseline"]["brier"][1],0)
        self.assertLess(a["enhanced_minus_baseline"]["log_loss"][1],0)
        self.assertEqual(a["models"][0]["accuracy"],[.5,.5])


class ApprovalTests(unittest.TestCase):
    def test_rejects_old_artifact_and_mismatched_report_and_bad_weights(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp); report=root/"report.json"; champion=root/"champion.json"
            r=good_report()
            promotion.write_json(report,r)
            a={"features":list(enhanced.FEATURES),"weights":[0.]*11,"trained_utc":"2026-01-01"}
            promotion.write_json(champion,a)
            self.assertIsNone(promotion.load_approved(champion,report))
            a.update(approved=True,evaluation_version=enhanced.EVALUATION_VERSION,evaluation_sha256=promotion.digest(report))
            promotion.write_json(champion,a)
            self.assertIsNotNone(promotion.load_approved(champion,report))
            promotion.write_json(champion,{**a,"weights":[float("nan")]*11})
            self.assertIsNone(promotion.load_approved(champion,report))
            promotion.write_json(champion,a)
            promotion.write_json(report,{**r,"new_evaluation":True})
            self.assertIsNone(promotion.load_approved(champion,report))
            promotion.write_json(report,{**r,"enhanced_outperformed_baseline":False})
            self.assertIsNone(promotion.load_approved(champion,report))

    def test_promotion_replaces_previously_approved_artifact_on_failure(self):
        with tempfile.TemporaryDirectory() as tmp:
            root=Path(tmp);report=root/"report.json";champion=root/"champion.json";history=root/"history.json"
            promotion.write_json(history,[])
            with patch.multiple(promotion,HISTORY=history,REPORT=report,CHAMPION=champion), patch.object(promotion,"fit",return_value=[0.]*11):
                with patch.object(promotion,"evaluate",return_value=good_report()):
                    promotion.main()
                    self.assertIsNotNone(promotion.load_approved(champion,report))
                with patch.object(promotion,"evaluate",return_value={**good_report(),"enhanced_outperformed_baseline":False}):
                    promotion.main()
                    self.assertIsNone(promotion.load_approved(champion,report))
                    self.assertFalse(json.loads(champion.read_text())["approved"])
                with patch.object(promotion,"evaluate",side_effect=ValueError("insufficient history")):
                    promotion.main()
                    self.assertIsNone(promotion.load_approved(champion,report))
                    self.assertEqual(json.loads(report.read_text())["status"],"invalid")

    def test_minimum_sample_and_version_are_required(self):
        r=good_report()
        self.assertTrue(promotion.gate_passed(r))
        self.assertFalse(promotion.gate_passed({**r,"unique_test_games":199}))
        self.assertFalse(promotion.gate_passed({**r,"evaluation_version":1}))


if __name__ == "__main__":
    unittest.main()
