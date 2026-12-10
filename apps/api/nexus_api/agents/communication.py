from __future__ import annotations

import uuid
from datetime import datetime, timezone
from typing import Any

MESSAGE_TYPES = {
    "TASK_REQUEST",
    "TASK_ACCEPTED",
    "TASK_PROGRESS",
    "TASK_RESULT",
    "TASK_FAILED",
    "VERIFICATION_REQUEST",
    "VERIFICATION_RESULT",
    "TASK_CANCELLED",
}


def new_message_id() -> str:
    return "msg-" + uuid.uuid4().hex[:12]


def now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def validate_message(msg: dict[str, Any]) -> None:
    required = ["id", "run_id", "sender", "receiver", "message_type", "payload", "created_at"]
    for r in required:
        if r not in msg:
            raise ValueError(f"missing field: {r}")
    if msg["message_type"] not in MESSAGE_TYPES:
        raise ValueError(f"unknown message_type: {msg['message_type']}")
    if not isinstance(msg["payload"], dict):
        raise ValueError("payload must be object")
    # treat payload as untrusted; no execution
    return None