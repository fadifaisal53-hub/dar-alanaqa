"""The sample retrieval baseline must not regress."""

from __future__ import annotations

import json

from nexus_api.eval.runner import BASELINE_PATH, evaluate


def test_retrieval_meets_the_committed_baseline() -> None:
    result = evaluate()
    metrics = result["metrics"]
    baseline = json.loads(BASELINE_PATH.read_text(encoding="utf-8"))

    assert metrics["citationSupport"] == 1.0
    assert metrics["arabicQueries"] >= 7
    assert metrics["recallAt3"] >= baseline["recallAt3"]
    assert metrics["arabicRecallAt3"] >= baseline["arabicRecallAt3"]
    assert metrics["mrr"] >= baseline["mrr"]
    assert metrics["refusalAccuracy"] >= baseline["refusalAccuracy"]
