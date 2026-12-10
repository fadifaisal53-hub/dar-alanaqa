"""Bounded PDF parsing pool: one process per job, hard limits, guaranteed cleanup.

* at most ``workers`` jobs run, ``queue_waiting`` more may wait; excess work is
  rejected with ``resource_busy`` (HTTP 429) instead of piling up tasks;
* each job runs in a fresh spawned process with no database or network access;
* a wall-clock timeout terminates the process (terminate, then kill);
* on Windows a Job Object applies a hard process-memory limit when the API exists;
  otherwise a monitoring thread terminates over-limit workers and the degraded
  mode is reported instead of claiming a hard limit.
"""

from __future__ import annotations

import logging
import multiprocessing as mp
import threading
import time
from contextlib import contextmanager
from dataclasses import dataclass
from typing import Any, Iterator

from ..kernel.errors import NexusError
from .extract import Extracted, PageText
from .limits import PdfLimits
from .pdf_worker import _worker_entry

logger = logging.getLogger("nexus.knowledge.pdf")

import sys as _sys

# On Windows, create the worker suspended so the Job Object is attached (and
# verified) before any worker code runs. The standard multiprocessing Popen is
# replaced with one that passes CREATE_SUSPENDED and exposes resume().
SuspendedPopen = None
if _sys.platform == "win32":
    try:
        import os as _os
        import multiprocessing.popen_spawn_win32 as _psw
        from subprocess import STARTUPINFO, STARTF_FORCEOFFFEEDBACK
        import _winapi
        import win32process
        import win32api

        _CREATE_SUSPENDED = 0x00000004
        _OriginalPopen = _psw.Popen

        class SuspendedPopen(_OriginalPopen):  # type: ignore[misc]
            def __init__(self, process_obj):
                # Replicate the standard spawn, but create the process suspended.
                prep_data = _psw.spawn.get_preparation_data(process_obj._name)
                rhandle, whandle = _winapi.CreatePipe(None, 0)
                import msvcrt

                wfd = msvcrt.open_osfhandle(whandle, 0)
                cmd = _psw.spawn.get_command_line(parent_pid=_os.getpid(), pipe_handle=rhandle)
                import os as _os2

                python_exe = _psw.spawn.get_executable()
                if _psw.WINENV and _psw._path_eq(python_exe, _sys.executable):
                    cmd[0] = python_exe = _sys._base_executable
                    env = _os.environ.copy()
                    env["__PYVENV_LAUNCHER__"] = _sys.executable
                else:
                    env = None
                cmd = " ".join('"%s"' % x for x in cmd)
                with open(wfd, "wb", closefd=True) as to_child:
                    try:
                        hp, ht, pid, tid = _winapi.CreateProcess(
                            python_exe,
                            cmd,
                            None,
                            None,
                            False,
                            _CREATE_SUSPENDED,
                            env,
                            None,
                            STARTUPINFO(dwFlags=STARTF_FORCEOFFFEEDBACK),
                        )
                    except Exception:
                        _winapi.CloseHandle(rhandle)
                        raise
                    self.pid = pid
                    self.returncode = None
                    self._handle = hp
                    self._thread_handle = ht
                    self.sentinel = int(hp)
                    self.finalizer = _psw.util.Finalize(
                        self, _psw._close_handles, (self.sentinel, int(rhandle))
                    )
                    set_spawning_popen = _psw.set_spawning_popen
                    get_spawning_popen = _psw.get_spawning_popen
                    set_spawning_popen(self)
                    try:
                        _psw.reduction.dump(prep_data, to_child)
                        _psw.reduction.dump(process_obj, to_child)
                    finally:
                        set_spawning_popen(None)
                self._suspended = True

            def resume(self):
                if getattr(self, "_thread_handle", None) is not None:
                    try:
                        win32process.ResumeThread(self._thread_handle)
                    finally:
                        try:
                            win32api.CloseHandle(self._thread_handle)
                        except Exception:
                            pass
                        self._thread_handle = None
                        self._suspended = False

        _psw.Popen = SuspendedPopen
    except Exception as exc:  # pragma: no cover - import-time guard
        logger.warning("suspended worker startup unavailable: %s", type(exc).__name__)
        SuspendedPopen = None

# Reported truthfully; never upgraded to "job_object" unless assignment succeeded.
_ENFORCEMENT = "uninitialized"
_ENFORCEMENT_DETAIL = ""


def enforcement_status() -> dict[str, str]:
    return {"mode": _ENFORCEMENT, "detail": _ENFORCEMENT_DETAIL}


def _set_enforcement(mode: str, detail: str) -> None:
    global _ENFORCEMENT, _ENFORCEMENT_DETAIL
    _ENFORCEMENT = mode
    _ENFORCEMENT_DETAIL = detail


@dataclass
class _Job:
    process: Any
    connection: Any
    guard: Any


class _MemoryGuard:
    """Windows Job Object first, monitoring thread as an explicit fallback."""

    def __init__(self, limit_bytes: int, process: Any) -> None:
        self.limit_bytes = limit_bytes
        self.process = process
        self.mode = "none"
        self.job_handle = None
        self._stop = threading.Event()
        self._thread: threading.Thread | None = None

    def attach(self) -> str:
        if self._attach_job_object():
            self.mode = "job_object"
            _set_enforcement(
                "job_object",
                f"hard process memory limit {self.limit_bytes // (1024 * 1024)} MB",
            )
            return self.mode
        if self._start_monitor():
            self.mode = "monitored"
            _set_enforcement(
                "monitored",
                "best-effort memory monitoring; no operating-system hard limit",
            )
            return self.mode
        self.mode = "unavailable"
        _set_enforcement("unavailable", "no memory limit could be applied to PDF workers")
        return self.mode

    def _attach_job_object(self) -> bool:
        try:
            import win32api
            import win32con
            import win32job
        except Exception:
            return False
        try:
            job = win32job.CreateJobObject(None, "")
            info = win32job.QueryInformationJobObject(
                job, win32job.JobObjectExtendedLimitInformation
            )
            info["ProcessMemoryLimit"] = self.limit_bytes
            info["BasicLimitInformation"]["LimitFlags"] = (
                win32job.JOB_OBJECT_LIMIT_PROCESS_MEMORY
            )
            win32job.SetInformationJobObject(
                job, win32job.JobObjectExtendedLimitInformation, info
            )
            handle = win32api.OpenProcess(
                win32con.PROCESS_SET_QUOTA
                | win32con.PROCESS_TERMINATE
                | win32con.PROCESS_QUERY_INFORMATION,
                False,
                self.process.pid,
            )
            try:
                win32job.AssignProcessToJobObject(job, handle)
                if not win32job.IsProcessInJob(handle, job):
                    raise RuntimeError("job assignment verification failed")
            finally:
                win32api.CloseHandle(handle)
            self.job_handle = job
            return True
        except Exception as exc:
            try:
                import win32api

                win32api.CloseHandle(job)
            except Exception:
                pass
            logger.warning("PDF job object unavailable: %s", type(exc).__name__)
            return False

    def _start_monitor(self) -> bool:
        try:
            import psutil
        except Exception:
            return False
        limit = self.limit_bytes

        def loop() -> None:
            try:
                proc = psutil.Process(self.process.pid)
            except Exception:
                return
            while not self._stop.wait(0.25):
                if not self.process.is_alive():
                    return
                try:
                    if proc.memory_info().rss > limit:
                        logger.warning("PDF worker exceeded the memory limit; terminating it")
                        self.process.terminate()
                        return
                except Exception:
                    return

        self._thread = threading.Thread(target=loop, name="nexus-pdf-memory", daemon=True)
        self._thread.start()
        return True

    def close(self) -> None:
        self._stop.set()
        if self.job_handle is not None:
            try:
                import win32api

                win32api.CloseHandle(self.job_handle)
            except Exception:
                pass
            self.job_handle = None


class PdfPool:
    def __init__(self, limits: PdfLimits) -> None:
        self.limits = limits
        self._active = threading.BoundedSemaphore(limits.workers)
        self._admission = threading.BoundedSemaphore(limits.workers + limits.queue_waiting)
        self._context = mp.get_context("spawn")
        self._closed = False

    # ------------------------------------------------------------ admission --
    def reserve(self) -> "_Ticket":
        """Reserve queue capacity before the upload body is read."""
        if self._closed:
            raise NexusError("resource_busy", detail="the PDF parser is shutting down")
        if not self._admission.acquire(blocking=False):
            raise NexusError(
                "resource_busy",
                detail=(
                    "the PDF parser is busy; "
                    f"{self.limits.workers} running and {self.limits.queue_waiting} waiting. "
                    "Try again shortly."
                ),
                status_code=429,
                retryable=True,
            )
        return _Ticket(self._admission)

    # -------------------------------------------------------------- extract --
    def extract(
        self, data: bytes, filename: str, *, reserved: bool = False
    ) -> Extracted:
        ticket = None if reserved else self.reserve()
        try:
            if not self._active.acquire(timeout=self.limits.timeout_seconds):
                raise NexusError(
                    "resource_busy",
                    detail="no PDF worker became free in time; try again shortly",
                    status_code=429,
                    retryable=True,
                )
            try:
                result = self._run(data, filename)
            finally:
                self._active.release()
        finally:
            if ticket is not None:
                ticket.release()

        if not result.get("ok"):
            raise NexusError(
                str(result.get("code") or "parse_failed"),
                detail=str(result.get("detail") or "the PDF could not be parsed"),
            )
        pages = [
            PageText(page=int(page), text=str(text))
            for page, text in result.get("pages", [])
        ]
        return Extracted(pages=pages, mime_type=str(result.get("mime_type") or "application/pdf"))

    def _run(self, data: bytes, filename: str) -> dict[str, Any]:
        parent, child = self._context.Pipe(duplex=False)
        process = self._context.Process(
            target=_worker_entry,
            args=(child, data, filename, self.limits.as_dict()),
            daemon=True,
        )
        process.start()
        child.close()

        guard = _MemoryGuard(self.limits.memory_mb * 1024 * 1024, process)
        mode = guard.attach()
        # On Windows, pywin32 is expected to provide a real Job Object. If it
        # is available but assignment (or verification) failed, never resume the
        # worker: a process without the required hard limit must not run.
        require_hard = False
        popen = getattr(process, "_popen", None)
        try:
            import win32job  # noqa: F401

            require_hard = (
                _sys.platform == "win32"
                and popen is not None
                and hasattr(popen, "resume")
            )
        except Exception:
            require_hard = False
        if require_hard and mode != "job_object":
            self._stop_job(_Job(process=process, connection=parent, guard=guard))
            raise NexusError(
                "parse_failed",
                detail="the PDF worker could not be assigned to the Job Object; "
                "it was not started",
                status_code=422,
            )
        # Only resume the (suspended) worker after successful assignment. If resume
        # fails, the worker must never be left running without cleanup.
        try:
            self._resume_worker(process)
        except Exception as exc:
            self._stop_job(_Job(process=process, connection=parent, guard=guard))
            raise NexusError(
                "parse_failed",
                detail="the PDF worker could not be resumed after Job Object assignment",
                status_code=422,
            ) from exc
        job = _Job(process=process, connection=parent, guard=guard)
        try:
            if not parent.poll(self.limits.timeout_seconds):
                self._stop_job(job)
                raise NexusError(
                    "parse_failed",
                    detail=(
                        f"{filename} took longer than {self.limits.timeout_seconds:g}s "
                        "to parse; the worker was stopped"
                    ),
                    status_code=422,
                )
            try:
                result = parent.recv()
            except EOFError as exc:
                raise NexusError(
                    "parse_failed",
                    detail=f"{filename} could not be parsed; the worker stopped unexpectedly",
                ) from exc
        finally:
            self._stop_job(job)
        if not isinstance(result, dict):
            raise NexusError("parse_failed", detail=f"{filename} produced an invalid parse result")
        return result

    def _resume_worker(self, process: Any) -> None:
        """Resume a suspended worker. No-op when the process was not suspended."""
        popen = getattr(process, "_popen", None)
        if popen is not None and hasattr(popen, "resume"):
            try:
                popen.resume()
            except Exception:
                # Ensure the suspended thread handle is released on failure.
                handle = getattr(popen, "_thread_handle", None)
                if handle is not None:
                    try:
                        import win32api

                        win32api.CloseHandle(handle)
                    except Exception:
                        pass
                    popen._thread_handle = None
                raise

    @staticmethod
    def _stop_job(job: _Job) -> None:
        process = job.process
        try:
            # Close a suspended thread handle if resume never happened.
            popen = getattr(process, "_popen", None)
            if popen is not None and getattr(popen, "_thread_handle", None) is not None:
                try:
                    import win32api

                    win32api.CloseHandle(popen._thread_handle)
                except Exception:
                    pass
                popen._thread_handle = None
            if process.is_alive():
                process.terminate()
                process.join(2.0)
            if process.is_alive():
                process.kill()
                process.join(2.0)
        except Exception:
            logger.warning("PDF worker cleanup did not complete cleanly")
        finally:
            try:
                job.connection.close()
            except Exception:
                pass
            job.guard.close()

    def close(self) -> None:
        self._closed = True


class _Ticket:
    def __init__(self, semaphore: threading.BoundedSemaphore) -> None:
        self._semaphore = semaphore
        self._released = False

    def release(self) -> None:
        if not self._released:
            self._released = True
            self._semaphore.release()


@contextmanager
def reserved_slot(pool: PdfPool) -> Iterator[None]:
    ticket = pool.reserve()
    try:
        yield
    finally:
        ticket.release()
