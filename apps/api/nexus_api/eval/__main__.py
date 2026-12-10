"""Run the retrieval baseline: python -m nexus_api.eval (from apps/api)."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from .runner import CORPUS_DIR, QUERIES_PATH, evaluate


def main() -> None:
    parser = argparse.ArgumentParser(
        prog="python -m nexus_api.eval",
        description="Evaluate keyword retrieval on the sample corpus.",
    )
    parser.add_argument("--json", action="store_true", help="print the full result as JSON")
    parser.add_argument(
        "--write-baseline",
        type=Path,
        metavar="PATH",
        help="write the metrics to PATH as the new baseline",
    )
    args = parser.parse_args()

    result = evaluate(CORPUS_DIR, QUERIES_PATH)
    metrics = result["metrics"]

    if args.json:
        print(json.dumps(result, ensure_ascii=False, indent=2))
    else:
        print(f"{'query':<8} {'expected':<24} {'top-3':<46} ok")
        for row in result["rows"]:
            print(
                f"{row['id']:<8} {str(row['expected']):<24} "
                f"{', '.join(row['top'])[:46]:<46} {'yes' if row['ok'] else 'no'}"
            )
        print()
        for key, value in metrics.items():
            print(f"{key:<18} {value}")

    if args.write_baseline:
        args.write_baseline.write_text(
            json.dumps(metrics, indent=2) + "\n", encoding="utf-8"
        )
        print(f"\nbaseline written to {args.write_baseline}")

    healthy = (
        metrics["citationSupport"] == 1.0
        and metrics["recallAt3"] >= 0.8
        and metrics["refusalAccuracy"] == 1.0
    )
    sys.exit(0 if healthy else 1)


if __name__ == "__main__":
    main()
