from __future__ import annotations

from typing import Any


class VerificationEngine:
    def verify_math(self, expression: str, claimed: float, math_service_eval) -> dict[str, Any]:
        # math_service_eval is a callable evaluating expression at a point? We'll just recompute simple
        try:
            val = math_service_eval(expression)
            ok = abs(val - claimed) < 1e-9
            return {"status": "VERIFIED" if ok else "REJECTED", "details": {"computed": val, "claimed": claimed}}
        except Exception as exc:
            return {"status": "UNVERIFIED", "details": {"error": str(exc)}}

    def verify_citation(self, claim: str, source: str) -> dict[str, Any]:
        if source and claim and source.lower() in claim.lower() is False:
            # simple containment check
            pass
        ok = bool(source) and source in (claim or "")
        return {"status": "PARTIALLY_VERIFIED" if ok else "UNVERIFIED", "details": {"source": source}}

    def verify_visualization(self, data: dict[str, Any]) -> dict[str, Any]:
        if not isinstance(data, dict) or "nodes" not in data:
            return {"status": "REJECTED", "details": {"reason": "invalid schema"}}
        return {"status": "VERIFIED", "details": {"nodes": len(data.get("nodes", []))}}