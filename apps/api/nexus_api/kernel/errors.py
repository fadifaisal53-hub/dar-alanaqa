"""One error type and one message catalogue for the whole API."""

from __future__ import annotations

from dataclasses import dataclass
from typing import Any

# Codes mirror NexusErrorCode in packages/contracts/src/index.ts.
https_status = {
    "invalid_input": 400,
    "not_found": 404,
    "capability_unavailable": 503,
    "capability_planned": 503,
    "provider_unconfigured": 503,
    "provider_unauthorized": 401,
    "provider_unreachable": 503,
    "provider_rate_limited": 429,
    "budget_exceeded": 429,
    "resource_busy": 429,
    "parse_failed": 422,
    "verification_failed": 422,
    "storage_error": 500,
    "internal_error": 500,
}

MESSAGES: dict[str, dict[str, str]] = {
    "invalid_input": {
        "en": "The request could not be accepted as sent.",
        "ar": "تعذّر قبول الطلب كما أُرسل.",
    },
    "not_found": {
        "en": "That resource does not exist.",
        "ar": "هذا المورد غير موجود.",
    },
    "capability_unavailable": {
        "en": "This capability is not available in this build.",
        "ar": "هذه القدرة غير متاحة في هذه النسخة.",
    },
    "capability_planned": {
        "en": "This capability is planned but not implemented yet.",
        "ar": "هذه القدرة مخطّطة ولم تُنفَّذ بعد.",
    },
    "provider_unauthorized": {
        "en": "The model provider rejected the configured credentials.",
        "ar": "رفض مزوّد النموذج بيانات الاعتماد المُهيّأة.",
    },
    "provider_unconfigured": {
        "en": "This capability needs a configured model provider.",
        "ar": "هذه القدرة تحتاج مزوّد نموذج مُهيّأ.",
    },
    "provider_unreachable": {
        "en": "The model provider could not be reached.",
        "ar": "تعذّر الوصول إلى مزوّد النموذج.",
    },
    "provider_rate_limited": {
        "en": "The model provider is rate limiting requests.",
        "ar": "مزوّد النموذج يحدّ من معدّل الطلبات.",
    },
    "budget_exceeded": {
        "en": "The run exceeded its step or time budget.",
        "ar": "تجاوز الطلب ميزانية الخطوات أو الوقت.",
    },
    "resource_busy": {
        "en": "The resource is busy. Try again shortly.",
        "ar": "المورد مشغول الآن. أعد المحاولة بعد قليل.",
    },
    "parse_failed": {
        "en": "The input could not be parsed.",
        "ar": "تعذّر تحليل المدخل.",
    },
    "verification_failed": {
        "en": "A verification check failed.",
        "ar": "فشل أحد فحوص التحقّق.",
    },
    "storage_error": {
        "en": "Stored data could not be read or written.",
        "ar": "تعذّرت قراءة البيانات المحفوظة أو كتابتها.",
    },
    "internal_error": {
        "en": "The server hit an unexpected condition.",
        "ar": "واجه الخادم حالة غير متوقعة.",
    },
}


def message_for(code: str, locale: str) -> str:
    catalogue = MESSAGES.get(code, MESSAGES["internal_error"])
    return catalogue["ar"] if locale == "ar" else catalogue["en"]


@dataclass
class NexusError(Exception):
    """Raised anywhere in the API; rendered as the documented envelope."""

    code: str
    detail: str = ""
    locale: str = "en"
    retryable: bool = False
    action: dict[str, Any] | None = None
    status_code: int | None = None

    def __post_init__(self) -> None:
        super().__init__(self.detail or self.code)
        if self.code not in https_status:
            self.code = "internal_error"

    @property
    def http_status(self) -> int:
        return self.status_code or https_status[self.code]

    @property
    def message(self) -> str:
        return message_for(self.code, self.locale)
