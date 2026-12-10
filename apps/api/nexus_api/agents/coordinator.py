from __future__ import annotations

from typing import Any

from .planner import TaskPlanner
from .scheduler import Scheduler
from .executor import AgentExecutor
from .registry import AgentRegistry
from .policy import AgentPolicyEngine
from .verification import VerificationEngine
from .communication import new_message_id, now_iso, validate_message


class AgentCoordinator:
    def __init__(self, repository: Any, services: dict[str, Any], registry: AgentRegistry) -> None:
        self._repo = repository
        self._services = services
        self._registry = registry
        self._planner = TaskPlanner()
        self._executor = AgentExecutor(services)
        self._policy = AgentPolicyEngine(registry)
        self._verifier = VerificationEngine()
        self._scheduler = Scheduler(max_workers=2)

    def run(self, goal: str, payload: dict[str, Any], owner_id: str | None = None) -> str:
        run_id = self._repo.create_agent_run(goal, owner_id=owner_id)
        plan = self._planner.plan(goal, payload)
        # build task objects
        task_ids = []
        tasks_list = []
        # map index -> id
        id_map = {}
        for i, t in enumerate(plan):
            tid = self._repo.create_agent_task(
                run_id=run_id,
                agent_id=t["agent_id"],
                capability=t["capability"],
                depends_on=[],
                inp=t.get("input", {}),
            )
            id_map[i] = tid
            task_ids.append(tid)
        # resolve depends_on indices to ids
        for i, t in enumerate(plan):
            deps = [id_map[d] for d in t.get("depends_on", []) if isinstance(d, int) and d in id_map]
            # update task input? depends_on stored separately not in repo schema? we store depends_on list in task dict
            pass
        # load tasks from repo
        tasks = self._repo.list_agent_tasks(run_id)
        # attach depends_on mapping by order
        for i, t in enumerate(tasks):
            t["depends_on"] = [id_map[d] for d in plan[i].get("depends_on", []) if isinstance(d, int) and d in id_map]
            t["status"] = "pending"
            t["output"] = None
            t["error"] = None

        cancel_flag = {"cancelled": False}

        def execute_task(task):
            agent_id = task["agent_id"]
            capability = task["capability"]
            inp = task.get("input") or {}
            # policy check
            tool = None
            # map agent to tool? executor uses services directly; policy checks tool access loosely
            agent = self._registry.get(agent_id)
            if agent is None:
                raise ValueError(f"unknown agent {agent_id}")
            # permission: agent must have capability
            if capability not in (agent.capabilities or []):
                # allow orchestrator etc
                if agent_id != "orchestrator":
                    raise ValueError(f"agent {agent_id} does not support {capability}")
            # send accepted message
            self._repo.add_agent_message(run_id, task["id"], "coordinator", agent_id, "TASK_REQUEST", {"capability": capability, "input": inp}, None)
            self._repo.update_agent_task(task["id"], status="running")
            try:
                out = self._executor.execute(agent_id, capability, inp, owner_id=owner_id)
                task["output"] = out
                # verification
                vstatus = "UNVERIFIED"
                try:
                    if agent_id == "mathematics":
                        # verify math result if expression/value
                        if isinstance(out, dict) and "expression" in out:
                            vr = self._verifier.verify_math(out["expression"], out.get("value_at_x", 0), lambda e: __import__("nexus_api.visualization.service", fromlist=["_safe_eval"])._safe_eval(e, float(inp.get("x", 1.0))))
                            vstatus = vr["status"]
                    elif agent_id == "engineering":
                        if isinstance(out, dict) and "voltage" in out:
                            vr = self._verifier.verify_engineering(out.get("voltage", 0), out.get("resistance", 1) if "resistance" in out else out.get("resistances", [1])[0] if isinstance(out.get("resistances"), list) else 1, out.get("current", out.get("total_current", 0)))
                            # verify_engineering expects claimed_current
                            vstatus = vr["status"]
                    elif agent_id == "visualization":
                        vr = self._verifier.verify_visualization(out.get("data", out) if isinstance(out, dict) else {})
                        vstatus = vr["status"]
                except Exception:
                    vstatus = "UNVERIFIED"
                task["verification_status"] = vstatus
                self._repo.update_agent_task(task["id"], status="completed", output=out, verification_status=vstatus)
                self._repo.add_agent_message(run_id, task["id"], agent_id, "coordinator", "TASK_RESULT", {"output": out}, None)
                self._repo.add_agent_verification(run_id, task["id"], vstatus, {"agent": agent_id})
                return out
            except Exception as exc:
                task["status"] = "failed"
                task["error"] = str(exc)
                self._repo.update_agent_task(task["id"], status="failed", error=str(exc))
                self._repo.add_agent_message(run_id, task["id"], agent_id, "coordinator", "TASK_FAILED", {"error": str(exc)}, None)
                raise

        self._scheduler.run(tasks, execute_task, cancel_flag)

        # aggregate
        completed_tasks = [t for t in tasks if t["status"] == "completed"]
        failed_tasks = [t for t in tasks if t["status"] == "failed"]
        result = {
            "goal": goal,
            "completed": len(completed_tasks),
            "failed": len(failed_tasks),
            "outputs": {t["id"]: t.get("output") for t in completed_tasks},
            "verification": {t["id"]: t.get("verification_status") for t in tasks},
        }
        status = "completed" if not failed_tasks else "partial"
        if cancel_flag.get("cancelled"):
            status = "cancelled"
        self._repo.update_agent_run(run_id, status=status, result=result)
        return run_id

    def cancel(self, run_id: str) -> None:
        self._repo.update_agent_run(run_id, status="cancelled")