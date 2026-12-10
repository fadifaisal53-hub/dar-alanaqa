"""Windows Job Object startup lifecycle for the PDF worker.

These tests exercise the suspended-start sequence: the worker is created
suspended, the Job Object is attached and verified, and only then is the
worker resumed. Failures at any stage must not leave a running worker.
"""

from __future__ import annotations

import sys

import pytest

from nexus_api.kernel.errors import NexusError
from nexus_api.knowledge.pdf_pool import PdfPool, _MemoryGuard, enforcement_status
from nexus_api.knowledge.limits import PdfLimits

from test_documents import build_pdf

_HAS_WIN32_JOB = sys.platform == "win32"
try:
    import win32job  # noqa: F401

    _HAS_WIN32_JOB = True
except Exception:
    _HAS_WIN32_JOB = False

pytestmark = pytest.mark.skipif(not _HAS_WIN32_JOB, reason="Windows Job Object support unavailable")


def _make_limits(**overrides):
    base = PdfLimits().as_dict()
    base.update(overrides)
    return PdfLimits(**base)


def test_successful_assignment_and_run():
    pool = PdfPool(_make_limits(workers=1, queue_waiting=1))
    try:
        result = pool._run(build_pdf(["Alpha passage"]), "ok.pdf")
        assert result["ok"] is True
    finally:
        pool.close()
    assert enforcement_status()["mode"] in {"job_object", "monitored", "unavailable"}


def test_attach_happens_before_resume(monkeypatch):
    import nexus_api.knowledge.pdf_pool as mod

    order: list[str] = []
    original_attach = mod._MemoryGuard.attach
    original_resume = mod.PdfPool._resume_worker

    def tracked_attach(self):
        order.append("attach")
        return original_attach(self)

    def tracked_resume(self, process):
        order.append("resume")
        return original_resume(self, process)

    monkeypatch.setattr(mod._MemoryGuard, "attach", tracked_attach)
    monkeypatch.setattr(mod.PdfPool, "_resume_worker", tracked_resume)

    pool = PdfPool(_make_limits(workers=1, queue_waiting=1))
    try:
        result = pool._run(build_pdf(["Alpha passage"]), "ok.pdf")
        assert result["ok"] is True
    finally:
        pool.close()
    assert order == ["attach", "resume"]


def test_assignment_failure_does_not_resume(monkeypatch):
    import nexus_api.knowledge.pdf_pool as mod

    calls = {"attach": 0, "resume": 0, "stop": 0}
    original_stop = mod.PdfPool._stop_job

    def fake_attach(self):
        calls["attach"] += 1
        return "unavailable"

    def fake_resume(self, process):
        calls["resume"] += 1

    def tracked_stop(job):
        calls["stop"] += 1
        return original_stop(job)

    monkeypatch.setattr(mod._MemoryGuard, "attach", fake_attach)
    monkeypatch.setattr(mod.PdfPool, "_resume_worker", fake_resume)
    monkeypatch.setattr(mod.PdfPool, "_stop_job", staticmethod(tracked_stop))

    pool = PdfPool(_make_limits(workers=1, queue_waiting=1))
    with pytest.raises(NexusError) as exc:
        pool._run(build_pdf(["Alpha passage"]), "fail.pdf")
    assert "could not be assigned" in exc.value.detail
    assert calls["attach"] == 1
    assert calls["resume"] == 0
    assert calls["stop"] >= 1


def test_assignment_failure_cleanup_recorded(monkeypatch):
    import nexus_api.knowledge.pdf_pool as mod

    calls = {"stop": 0}
    original_stop = mod.PdfPool._stop_job

    def fake_attach(self):
        return "monitored"

    def tracked_stop(job):
        calls["stop"] += 1
        return original_stop(job)

    monkeypatch.setattr(mod._MemoryGuard, "attach", fake_attach)
    monkeypatch.setattr(mod.PdfPool, "_resume_worker", lambda self, process: None)
    monkeypatch.setattr(mod.PdfPool, "_stop_job", staticmethod(tracked_stop))

    pool = PdfPool(_make_limits(workers=1, queue_waiting=1))
    with pytest.raises(NexusError):
        pool._run(build_pdf(["Alpha passage"]), "fail.pdf")
    assert calls["stop"] >= 1


def test_resume_failure_cleans_up(monkeypatch):
    import nexus_api.knowledge.pdf_pool as mod

    calls = {"stop": 0}
    original_stop = mod.PdfPool._stop_job

    def tracked_stop(job):
        calls["stop"] += 1
        return original_stop(job)

    def failing_resume(self, process):
        raise RuntimeError("resume boom")

    monkeypatch.setattr(mod.PdfPool, "_resume_worker", failing_resume)
    monkeypatch.setattr(mod.PdfPool, "_stop_job", staticmethod(tracked_stop))

    pool = PdfPool(_make_limits(workers=1, queue_waiting=1))
    with pytest.raises(NexusError) as exc:
        pool._run(build_pdf(["Alpha passage"]), "resume.pdf")
    assert "could not be resumed" in exc.value.detail
    assert calls["stop"] >= 1


def test_repeated_worker_creation_and_shutdown():
    for i in range(3):
        pool = PdfPool(_make_limits(workers=1, queue_waiting=1))
        try:
            result = pool._run(build_pdf([f"Alpha {i}"]), f"r{i}.pdf")
            assert result["ok"] is True
        finally:
            pool.close()
