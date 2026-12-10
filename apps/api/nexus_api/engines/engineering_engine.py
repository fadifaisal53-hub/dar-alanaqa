from __future__ import annotations

import math
from typing import Any

from .base import Engine, EngineResult

_MAX_VALUES = 1000
_MAX_MAGNITUDE = 1e12


def _finite_number(value: Any, name: str) -> float:
    if isinstance(value, bool) or not isinstance(value, (int, float)):
        raise ValueError(f"{name} must be a number")
    number = float(value)
    if not math.isfinite(number):
        raise ValueError(f"{name} must be finite")
    if abs(number) > _MAX_MAGNITUDE:
        raise ValueError(f"{name} is too large")
    return number


def _finite_list(values: Any, name: str) -> list[float]:
    if not isinstance(values, list):
        raise ValueError(f"{name} must be a list")
    if not values or len(values) > _MAX_VALUES:
        raise ValueError(f"{name} must contain between 1 and {_MAX_VALUES} values")
    result = []
    for index, value in enumerate(values):
        number = _finite_number(value, f"{name}[{index}]")
        result.append(number)
    return result


class EngineeringEngine:
    id = "engineering"

    def run(self, capability: str, payload: dict[str, Any]) -> EngineResult:
        try:
            if capability == "engineering.ohm":
                voltage = payload.get("voltage")
                current = payload.get("current")
                resistance = payload.get("resistance")
                provided = [voltage is not None, current is not None, resistance is not None]
                if sum(provided) != 2:
                    return EngineResult(False, error="provide exactly two of voltage, current, resistance")
                if voltage is not None:
                    voltage = _finite_number(voltage, "voltage")
                if current is not None:
                    current = _finite_number(current, "current")
                if resistance is not None:
                    resistance = _finite_number(resistance, "resistance")
                if voltage is None:
                    if resistance == 0:
                        return EngineResult(False, error="resistance must not be zero")
                    voltage = float(current) * float(resistance)
                elif current is None:
                    if resistance == 0:
                        return EngineResult(False, error="resistance must not be zero")
                    current = float(voltage) / float(resistance)
                else:
                    if current == 0:
                        return EngineResult(False, error="current must not be zero")
                    resistance = float(voltage) / float(current)
                return EngineResult(True, {
                    "voltage": voltage,
                    "current": current,
                    "resistance": resistance,
                    "power": float(voltage) * float(current),
                })

            if capability == "engineering.series_resistance":
                values = _finite_list(payload.get("resistances", []), "resistances")
                total = sum(values)
                if total == 0:
                    return EngineResult(False, error="total resistance must not be zero")
                return EngineResult(True, {"total": total})

            if capability == "engineering.parallel_resistance":
                values = _finite_list(payload.get("resistances", []), "resistances")
                if any(value == 0 for value in values):
                    return EngineResult(False, error="resistance must not be zero")
                reciprocal_sum = sum(1.0 / value for value in values)
                if reciprocal_sum == 0:
                    return EngineResult(False, error="total resistance is undefined")
                total = 1.0 / reciprocal_sum
                return EngineResult(True, {"total": total})

            if capability == "engineering.rlc_impedance":
                r = _finite_number(payload.get("resistance", 0), "resistance")
                l = _finite_number(payload.get("inductance", 0), "inductance")
                c = _finite_number(payload.get("capacitance", 0), "capacitance")
                f = _finite_number(payload.get("frequency", 0), "frequency")
                if r < 0 or l < 0 or c <= 0 or f < 0:
                    return EngineResult(False, error="resistance and inductance must be non-negative, capacitance must be positive, and frequency must be non-negative")
                omega = 2 * math.pi * f
                xl = omega * l
                xc = 1.0 / (omega * c) if c and omega else 0.0
                z = math.hypot(r, xl - xc)
                if not math.isfinite(z):
                    return EngineResult(False, error="impedance is not finite")
                return EngineResult(True, {
                    "impedance": z,
                    "inductive_reactance": xl,
                    "capacitive_reactance": xc,
                })

            return EngineResult(False, error=f"unknown capability: {capability}")
        except Exception as exc:
            return EngineResult(False, error=str(exc))
