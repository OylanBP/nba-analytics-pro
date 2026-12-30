# NBA Model Research — v6.1 maintenance

PR #8 was superseded by PR #11 (research integration) and PR #12 (guarded
production promotion). The ten-feature Elo/recent-form challenger is compared
with a four-feature win-rate/rest baseline. Both use the same chronological
folds and only earlier UTC-date results.

## Evaluation v2 (v6.1)

- With at least 600 earlier games, build expanding-window folds of approximately
  120 test games, extending each boundary to the end of its UTC date.
- Each held-out game is evaluated once per model. Duplicate source game IDs are
  rejected. The two models share identical train/test partitions.
- Report Brier score, log loss, accuracy, reliability bins, unique test count,
  and approximate 95% percentile intervals from 1,000 paired resamples of
  UTC ISO-week blocks. Also report enhanced-minus-baseline intervals.
  The block bootstrap accounts for some within-week dependence but not all
  serial/team correlation; it does not establish future accuracy or significance
  under repeated model selection. Below eight weeks, omit intervals with a reason.
- Promote only when both unrounded probability losses improve and at least 200
  unique held-out games exist. Confidence intervals are diagnostic, not a new
  promotion threshold. The approval artifact must match the SHA-256 of the
  latest evaluation report and schema version. If the gate fails or approval
  is missing, stale, incompatible or invalid, publish baseline predictions.
  A failed report invalidates any previously approved enhanced model.
- Prior reports used potentially overlapping date windows and are not directly
  comparable; do not present their sample count as unique held-out games.

## Injury evidence and separate gate

Official NBA injury reports are now archived, historical pre-tipoff game labels
are collected, and availability counts and player roles are evaluated separately
from Elo. See [injury-model-methodology.md](injury-model-methodology.md).
Use official source URLs/timestamps and matchup-scoped team coverage. Missing or
not-submitted reports never imply healthy players. Live probability adjustments
require fresh (within 3 hours), verified reports for both teams and the relevant
model's own chronological approval. If the enhanced model is disabled, neither
injury correction is applied to the baseline.

The Elo evaluation intentionally excludes injury features: approval of Elo does
not imply availability or player-role approval. Never invent injury labels or
probabilities. Candidate external archives still require availability, licensing,
coverage, ID mapping and timestamp checks before use.
