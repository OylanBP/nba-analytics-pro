"""Promote enhanced Elo only on the latest verified chronological evaluation."""
import datetime as dt
import hashlib
import json
import math
from pathlib import Path
from enhanced_model import fit, evaluate, EVALUATION_VERSION
from enhanced_features import FEATURES, build
import strength

ROOT = Path(__file__).resolve().parents[1]
HISTORY = ROOT/"data/model/enhanced_history.json"
REPORT = ROOT/"data/model/enhanced_evaluation.json"
CHAMPION = ROOT/"data/model/enhanced_champion.json"
MIN_TEST = 200


def write_json(path, value):
    tmp = path.with_suffix(path.suffix + ".tmp")
    tmp.write_text(json.dumps(value, ensure_ascii=False, indent=2)+"\n", encoding="utf-8")
    tmp.replace(path)


def digest(path):
    return hashlib.sha256(path.read_bytes()).hexdigest()


def gate_passed(report):
    try:
        n = report["unique_test_games"]
        return (report["evaluation_version"] == EVALUATION_VERSION
                and report["status"] == "evaluated"
                and report["enhanced_outperformed_baseline"] is True
                and report["features"] == list(FEATURES)
                and type(n) is int and n >= MIN_TEST
                and report["models"]["baseline"]["n"] == n == report["models"]["enhanced"]["n"])
    except (KeyError, TypeError):
        return False


def load_approved(champion_path, report_path):
    """Reject legacy, disabled, corrupt or mismatched approvals; use baseline instead."""
    try:
        candidate = json.loads(champion_path.read_text())
        report_bytes = report_path.read_bytes()
        report = json.loads(report_bytes)
        if not gate_passed(report):
            return None
        weights = candidate.get("weights", [])
        if (candidate.get("approved") is not True
                or candidate.get("evaluation_version") != EVALUATION_VERSION
                or candidate.get("evaluation_sha256") != hashlib.sha256(report_bytes).hexdigest()
                or candidate.get("features") != list(FEATURES)
                or len(weights) != len(FEATURES)+1
                or not all(type(w) in (int, float) and math.isfinite(w) for w in weights)
                or not isinstance(candidate.get("trained_utc"), str)):
            return None
        return candidate
    except (OSError, ValueError, TypeError, AttributeError, OverflowError):
        return None


def main():
    try:
        rows = json.loads(HISTORY.read_text())
        reference = {}
        result = evaluate(rows, reference=reference)
        if reference:
            games = json.loads((ROOT/"data/games.json").read_text())["games"]
            if build(games) != rows:
                raise ValueError("History and game snapshot differ")
            result["strength"] = strength.compare(games, rows, reference)
            if not strength.valid(result):
                raise ValueError("Unverified model comparison")
    except (OSError, ValueError, TypeError, KeyError) as exc:
        result = {"generated_utc": dt.datetime.now(dt.timezone.utc).isoformat(),
                  "evaluation_version": EVALUATION_VERSION, "status": "invalid",
                  "features": list(FEATURES), "enhanced_outperformed_baseline": False,
                  "reason": str(exc)}
    # Write the latest report first. A crash before replacing the model causes a
    # hash mismatch, so prediction readers fail closed to the baseline.
    write_json(REPORT, result)
    artifact = {"approved": False, "evaluation_version": EVALUATION_VERSION,
                "evaluation_sha256": digest(REPORT), "features": list(FEATURES),
                "reason": "Latest rolling evaluation did not pass; baseline required."}
    if not gate_passed(result):
        write_json(CHAMPION, artifact)
        print("Enhanced model disabled; baseline retained.", result.get("reason", "Rolling gate failed"))
        return
    weights = fit(rows, True)
    baseline, enhanced = result["models"]["baseline"], result["models"]["enhanced"]
    artifact = {"approved": True, "evaluation_version": EVALUATION_VERSION,
                "evaluation_sha256": digest(REPORT),
                "features": list(FEATURES), "weights": weights,
                "trained_utc": dt.datetime.now(dt.timezone.utc).isoformat(),
                "training_games": len(rows), "rolling_brier": enhanced["brier"],
                "baseline_rolling_brier": baseline["brier"],
                "rolling_log_loss": enhanced["log_loss"],
                "injuries_in_model": False,
                "model_type": "logistic_regression_elo_recent_form"}
    write_json(CHAMPION, artifact)
    print("Enhanced Elo model promoted:", {k: enhanced[k] for k in ("n", "brier", "log_loss", "accuracy")})


if __name__ == "__main__":
    main()
