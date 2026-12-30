"""Whole-date chronological splits and paired block-bootstrap uncertainty."""
import datetime as dt
import math
import random
from collections import defaultdict


def folds(rows, date, initial=600, step=120):
    """One test appearance per row. Keep each UTC date intact, even at boundaries."""
    if initial < 1 or step < 1 or len(rows) < initial + step:
        raise ValueError("Insufficient historical games for rolling backtest")
    days = [date(row) for row in rows]
    if days != sorted(days):
        raise ValueError("Chronological rows must be sorted")

    def end_of_day(index):
        while 0 < index < len(rows) and days[index] == days[index - 1]:
            index += 1
        return index

    start = end_of_day(initial)
    while start < len(rows):
        stop = end_of_day(min(start + step, len(rows)))
        yield rows[:start], rows[start:stop]
        start = stop


METRICS = ("brier", "log_loss", "accuracy")


def losses(p, y):
    return ((p - y) ** 2,
            -math.log(max(p if y else 1 - p, 1e-12)),
            float((p >= .5) == bool(y)))


def block_intervals(observations, replicates=1000, seed=610):
    """Paired percentile bootstrap over ISO weeks (UTC). Approximate, not IID games.

    observations: (date, outcome, probability_model_1, probability_model_2, ...)
    Returns CIs for each model and model 2 minus model 1, using the same weekly
    draws so the comparison preserves pairing. Weeks are sampled with replacement.
    """
    if not observations or replicates < 100:
        raise ValueError("Insufficient bootstrap observations or replicates")
    widths = len(observations[0]) - 2
    blocks = defaultdict(lambda: [0, [0.] * (3 * widths)])
    for day, y, *probabilities in observations:
        year, week, _ = dt.date.fromisoformat(day).isocalendar()
        block = blocks[year, week]
        block[0] += 1
        for j, p in enumerate(probabilities):
            for k, loss in enumerate(losses(p, y)):
                block[1][3*j+k] += loss
    weeks = list(blocks.values())
    result = {"method": "paired ISO-week block percentile bootstrap",
              "level": .95, "replicates": replicates, "seed": seed,
              "blocks": len(weeks)}
    if len(weeks) < 8:
        return {**result, "available": False, "reason": "fewer than eight UTC week blocks"}
    rng = random.Random(seed)
    samples = [[] for _ in range(3 * widths + (3 if widths == 2 else 0))]
    for _ in range(replicates):
        n = 0
        totals = [0.] * (3 * widths)
        for _ in weeks:
            size, sums = rng.choice(weeks)
            n += size
            for j, value in enumerate(sums):
                totals[j] += value
        means = [v/n for v in totals]
        if widths == 2:
            means += [means[k+3] - means[k] for k in range(3)]
        for target, value in zip(samples, means):
            target.append(value)

    def interval(values):
        values.sort()
        return [round(values[int((replicates-1)*.025)], 6),
                round(values[math.ceil((replicates-1)*.975)], 6)]

    result["available"] = True
    result["models"] = [{k: interval(samples[3*j+i]) for i, k in enumerate(METRICS)}
                        for j in range(widths)]
    if widths == 2:
        result["enhanced_minus_baseline"] = {k: interval(samples[6+i])
                                             for i, k in enumerate(METRICS)}
    return result
