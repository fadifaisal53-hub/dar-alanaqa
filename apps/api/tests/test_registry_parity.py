"""The Python registry must match the TypeScript source exactly.

`registry.json` is generated from packages/contracts; this test regenerates it with
Node and fails when the committed copy has drifted.
"""

from __future__ import annotations

import json
import shutil
import subprocess
from pathlib import Path

import pytest

ROOT = Path(__file__).resolve().parents[3]
SHIPPED = Path(__file__).resolve().parents[1] / "nexus_api" / "kernel" / "registry.json"


def test_python_registry_matches_typescript_source() -> None:
    node = shutil.which("node")
    if node is None:
        pytest.skip("node is required to regenerate the registry")

    result = subprocess.run(
        [node, "packages/contracts/scripts/export-registry.mjs"],
        cwd=ROOT,
        capture_output=True,
        text=True,
        check=True,
    )
    generated = json.loads(result.stdout)
    shipped = json.loads(SHIPPED.read_text(encoding="utf-8"))

    assert generated == shipped, "registry.json is stale; run npm run registry:export"
    assert next(item for item in shipped if item["id"] == "brain")["status"] == "PROTOTYPE"
