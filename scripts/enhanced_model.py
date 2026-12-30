"""Research-only expanding-window comparison of baseline and enhanced logistic models."""
import datetime as dt
import json
import math
from pathlib import Path
from enhanced_features import FEATURES
from chronological import folds as chronological_folds, block_intervals, losses

EVALUATION_VERSION = 2

ROOT = Path(__file__).resolve().parents[1]
BASE = FEATURES[:4]

def vector(row, enhanced):
    result = [row["home_win_pct_before"], row["away_win_pct_before"],
              row["home_rest_days"]/7, row["away_rest_days"]/7]
    if enhanced:
        result += [(row["home_elo"] - 1500)/400, (row["away_elo"] - 1500)/400,
                   row["home_last10_win_pct"], row["away_last10_win_pct"],
                   row["home_last10_margin"]/20, row["away_last10_margin"]/20]
    return result

def sigmoid(z):
    return 1/(1+math.exp(-max(-35, min(35, z))))

def fit(rows, enhanced, steps=900, rate=.12):
    width = len(FEATURES if enhanced else BASE)
    w = [0.] * (width+1)
    samples = [(vector(r, enhanced), int(r["home_win"])) for r in rows]
    for _ in range(steps):
        gradient = [0.] * len(w)
        for x, y in samples:
            err = sigmoid(w[0] + sum(a*b for a,b in zip(w[1:], x))) - y
            gradient[0] += err
            for j, value in enumerate(x):
                gradient[j+1] += err * value
        for j in range(len(w)):
            w[j] -= rate * (gradient[j]/len(samples) + (.001*w[j] if j else 0))
    return w

def forecast(weights, row, enhanced):
    return sigmoid(weights[0] + sum(a*b for a,b in zip(weights[1:], vector(row, enhanced))))

def evaluate(rows, initial=600, step=120, reference=None):
    rows = sorted(rows, key=lambda r: (r["date"], str(r["id"])))
    ids = [str(r["id"]) for r in rows]
    if len(set(ids)) != len(ids):
        raise ValueError("Duplicate game IDs in enhanced history")
    if any(r["home_win"] not in (0, 1) for r in rows):
        raise ValueError("Invalid game outcome")
    outcomes, folds = [], []
    for training, testing in chronological_folds(rows, lambda r: r["date"], initial, step):
        baseline, enhanced = fit(training, False), fit(training, True)
        outcomes.extend((r["date"], int(r["home_win"]),
                         forecast(baseline, r, False), forecast(enhanced, r, True))
                        for r in testing)
        if reference is not None:
            for r in testing:
                reference[r["id"]] = forecast(enhanced, r, True)
        folds.append({"start": testing[0]["date"], "end": testing[-1]["date"],
                      "train_games": len(training), "test_games": len(testing),
                      "train_end": training[-1]["date"]})
    if not outcomes:
        raise ValueError("No valid chronological folds")
    results, raw = {}, {}
    uncertainty = block_intervals(outcomes)
    for j, label in enumerate(("baseline", "enhanced")):
        points = [(r[2+j], r[1]) for r in outcomes]
        metrics = [sum(values)/len(points) for values in zip(*(losses(p, y) for p,y in points))]
        raw[label] = metrics
        calibration = []
        for bucket in range(10):
            subset = [(p,y) for p,y in points if bucket/10 <= p < (bucket+1)/10 or (bucket==9 and p==1)]
            if subset:
                calibration.append({"range": f"{bucket*10}-{(bucket+1)*10}%",
                                    "n": len(subset),
                                    "predicted": round(sum(p for p,_ in subset)/len(subset), 4),
                                    "observed": round(sum(y for _,y in subset)/len(subset), 4)})
        results[label] = {"n": len(points), "brier": round(metrics[0], 6),
                          "log_loss": round(metrics[1], 6), "accuracy": round(metrics[2], 6),
                          "folds": folds, "calibration": calibration}
        if uncertainty["available"]:
            results[label]["confidence_intervals_95"] = uncertainty["models"][j]
    b, e = raw["baseline"], raw["enhanced"]
    # Both probability losses must improve; use unrounded values.
    return {"generated_utc": dt.datetime.now(dt.timezone.utc).isoformat(),
            "evaluation_version": EVALUATION_VERSION, "status": "evaluated",
            "features": list(FEATURES), "methods": "expanding window; whole UTC days; each test game once",
            "models": results, "uncertainty": uncertainty,
            "unique_test_games": len(outcomes),
            "enhanced_outperformed_baseline": e[0] < b[0] and e[1] < b[1],
            "injuries_included": False,
            "note": "Elo/form evaluation excludes injuries; separate availability model has its own gate."}

if __name__ == "__main__":
    rows = json.loads((ROOT/"data/model/enhanced_history.json").read_text())
    result = evaluate(rows)
    (ROOT/"data/model/enhanced_evaluation.json").write_text(json.dumps(result, ensure_ascii=False, indent=2)+"\n")
    print(json.dumps({k: {m: v[m] for m in ("n", "brier", "log_loss", "accuracy")}
                      for k,v in result["models"].items()}))
