from __future__ import annotations

from concurrent.futures import ThreadPoolExecutor, as_completed
from typing import Any, Callable


class Scheduler:
    def __init__(self, max_workers: int = 2) -> None:
        self.max_workers = max(1, min(max_workers, 4))

    def run(self, tasks: list[dict[str, Any]], execute_fn: Callable[[dict[str, Any]], Any], cancel_flag: dict[str, bool]) -> None:
        # tasks: list with 'id','depends_on' (ids), 'status'
        # topological execution
        remaining = {t["id"]: t for t in tasks}
        completed: set[str] = set()
        failed: set[str] = set()

        def deps_done(t):
            return all(d in completed for d in t.get("depends_on", []))

        def deps_failed(t):
            return any(d in failed for d in t.get("depends_on", []))

        while remaining and not cancel_flag.get("cancelled"):
            ready = [t for t in remaining.values() if deps_done(t)]
            if not ready:
                # if any failed deps, mark dependent failed
                for t in list(remaining.values()):
                    if deps_failed(t):
                        t["status"] = "failed"
                        t["error"] = "dependency failed"
                        failed.add(t["id"])
                        del remaining[t["id"]]
                if not remaining:
                    break
                # deadlock guard
                if not ready:
                    for t in list(remaining.values()):
                        t["status"] = "failed"
                        t["error"] = "deadlock"
                        failed.add(t["id"])
                        del remaining[t["id"]]
                    break
                continue

            # run ready in parallel bounded
            batch = ready[: self.max_workers]
            with ThreadPoolExecutor(max_workers=min(self.max_workers, len(batch))) as ex:
                futures = {ex.submit(execute_fn, t): t for t in batch}
                for fut in as_completed(futures):
                    t = futures[fut]
                    try:
                        out = fut.result()
                        t["output"] = out
                        t["status"] = "completed"
                        completed.add(t["id"])
                    except Exception as exc:
                        t["status"] = "failed"
                        t["error"] = str(exc)
                        failed.add(t["id"])
                    del remaining[t["id"]]
        # mark cancelled
        if cancel_flag.get("cancelled"):
            for t in remaining.values():
                t["status"] = "cancelled"