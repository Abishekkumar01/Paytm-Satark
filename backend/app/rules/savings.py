"""Galla smart savings: a bootstrap Monte Carlo of "when will I reach my goal?".

WHY bootstrap: her weekly sales are irregular and not normally distributed (festival spikes,
monsoon dips). Resampling her own historical weeks keeps that real shape without assuming a
distribution. The seed is fixed, so the same inputs always give the same answer.

Semantics (careful!):
* weeks_p10 = the optimistic, fast case (only 10% of runs finish sooner),
  weeks_p50 = the typical case, weeks_p90 = the slow case.
* fan[w].p10/p50/p90 = percentiles of the cumulative amount saved after week w
  (so fan p10 is the *pessimistic* amount line).
Rules:
* percent mode: each week saves `value`% of that week's QR sales.
* fixed mode: each week saves `value` rupees, but the sweep is SKIPPED in a week whose net
  income (sales − business spending) is below 3 × the amount, so a bad week never hurts her.
"""
from __future__ import annotations

import math
import random
from datetime import datetime, timedelta
from functools import lru_cache
from typing import Sequence

from ..config import IST, SEED
from ..schemas import FanPoint, SavingsSim
from ..util import inr, iso, percentile, r2

RUNS = 2000
FAN_WEEKS = 52
MAX_WEEKS = 520  # cap for "never in a sensible horizon"
FIXED_SKIP_FACTOR = 3


def _weekly_saving(mode: str, value: float, sales: float, net: float) -> float:
    if mode == "percent":
        return sales * value / 100.0
    return value if net >= value * FIXED_SKIP_FACTOR else 0.0


def _nearest_rank(sorted_vals: list[int], p: float) -> int:
    k = max(1, math.ceil(p / 100 * len(sorted_vals)))
    return sorted_vals[k - 1]


@lru_cache(maxsize=256)
def _simulate_cached(history: tuple[tuple[float, float], ...], target: float, saved: float, mode: str,
                     value: float) -> tuple:
    rng = random.Random(SEED)
    n_hist = len(history)
    weeks_needed: list[int] = []
    fan_paths: list[list[float]] = [[] for _ in range(FAN_WEEKS)]
    per_week_all: list[float] = []
    remaining = target - saved
    for _ in range(RUNS):
        cum = saved
        reached = 0 if remaining <= 0 else None
        w = 0
        while w < MAX_WEEKS:
            if reached is not None and w >= FAN_WEEKS:
                break
            sales, net = history[rng.randrange(n_hist)]
            s = _weekly_saving(mode, value, sales, net)
            cum += s
            if w < FAN_WEEKS:
                fan_paths[w].append(min(cum, max(target, cum)))
                per_week_all.append(s)
            w += 1
            if reached is None and cum >= target:
                reached = w
        weeks_needed.append(reached if reached is not None else MAX_WEEKS + 1)
    weeks_needed.sort()
    fan = tuple((i + 1, r2(percentile(col, 10)), r2(percentile(col, 50)), r2(percentile(col, 90)))
                for i, col in enumerate(fan_paths))
    reach52 = sum(1 for x in weeks_needed if x <= FAN_WEEKS) / RUNS
    return (_nearest_rank(weeks_needed, 10), _nearest_rank(weeks_needed, 50), _nearest_rank(weeks_needed, 90),
            r2(percentile(per_week_all, 50)), fan, reach52)


def simulate(*, history: Sequence[tuple[float, float]], target: float, saved: float, mode: str, value: float,
             now: datetime) -> SavingsSim:
    """history = [(weekly_sales, weekly_net), ...] of her completed weeks."""
    hist = tuple((round(s, 2), round(n, 2)) for s, n in history) or ((0.0, 0.0),)
    w10, w50, w90, per_week, fan, reach = _simulate_cached(hist, round(target, 2), round(saved, 2), mode,
                                                           round(value, 4))
    lean_sales, lean_net = sorted(hist)[max(0, math.ceil(0.10 * len(hist)) - 1)]
    lean_saving = r2(_weekly_saving(mode, value, lean_sales, lean_net))
    eta = now.astimezone(IST) + timedelta(weeks=min(w50, MAX_WEEKS))
    if mode == "percent":
        note = (f"Saves {value:g}% of every week's QR sales, so good weeks save more and slow weeks save less. "
                f"Simulated {RUNS} times by replaying your own past weeks in random order.")
    else:
        note = (f"Saves {inr(value)} a week, but skips any week when your net income is below "
                f"{inr(value * FIXED_SKIP_FACTOR)} (3 × the amount), so a bad week is never squeezed. "
                f"Simulated {RUNS} times by replaying your own past weeks in random order.")
    if w50 > MAX_WEEKS:
        note += " At this rate the goal is not reached within 10 years; try a higher amount."
    return SavingsSim(
        weeks_p10=w10, weeks_p50=w50, weeks_p90=w90, eta_p50=iso(eta), per_week_p50=per_week,
        fan=[FanPoint(week=w, p10=a, p50=b, p90=c) for w, a, b, c in fan],
        lean_week_saving=lean_saving, note=note, reach_prob_52w=round(reach, 3),
    )
