"""Deterministic intent classifier and plan builder.

No model is involved. Every choice is a keyword rule over the request text and
the capability statuses in the registry, so the same request always produces the
same intent, plan and blockers.
"""

from __future__ import annotations

import re
from dataclasses import dataclass, field

from ..kernel.models import (
    LocalizedText,
    PlanBlocker,
    PlanStep,
    RunIntent,
    RunPlan,
)
from ..kernel.registry import Registry
from ..kernel.text import normalize

INTENT_ORDER: tuple[RunIntent, ...] = ("compare", "plan", "learn", "explain")

# Keywords are matched as whole words; an Arabic definite article is tolerated.
KEYWORDS: dict[RunIntent, tuple[str, ...]] = {
    "compare": (
        "compare",
        "comparison",
        "versus",
        "vs",
        "difference",
        "differences",
        "contrast",
        "قارن",
        "مقارنه",
        "الفرق",
        "فروق",
        "مقابل",
        "ايهما",
    ),
    "plan": (
        "plan",
        "roadmap",
        "steps",
        "schedule",
        "strategy",
        "outline",
        "organize",
        "organise",
        "خطه",
        "خطط",
        "خطوات",
        "جدول",
        "استراتيجيه",
        "تنظيم",
        "مخطط",
    ),
    "learn": (
        "learn",
        "lesson",
        "lessons",
        "teach",
        "exercise",
        "exercises",
        "practice",
        "study",
        "curriculum",
        "quiz",
        "تعلم",
        "درس",
        "دروس",
        "تمرين",
        "تمارين",
        "مذاكره",
        "منهج",
        "اختبرني",
    ),
    "explain": (
        "explain",
        "why",
        "how",
        "what",
        "meaning",
        "define",
        "definition",
        "summarize",
        "summary",
        "اشرح",
        "شرح",
        "لماذا",
        "كيف",
        "ما هو",
        "ماذا",
        "عرف",
        "ملخص",
        "لخص",
        "فسر",
    ),
}

def _pattern(keyword: str) -> re.Pattern[str]:
    return re.compile(rf"(?<!\w)(?:ال)?{re.escape(keyword)}(?!\w)", re.UNICODE)


COMPILED: dict[RunIntent, tuple[tuple[str, re.Pattern[str]], ...]] = {
    intent: tuple((word, _pattern(normalize(word))) for word in words)
    for intent, words in KEYWORDS.items()
}

STEP_TEMPLATES: dict[RunIntent, tuple[str, str, LocalizedText]] = {
    "explain": (
        "create",
        "create.draft",
        LocalizedText(en="Draft an answer", ar="صياغة إجابة"),
    ),
    "compare": (
        "discover",
        "discover.compare",
        LocalizedText(en="Compare the sources", ar="مقارنة المصادر"),
    ),
    "plan": (
        "create",
        "create.template",
        LocalizedText(en="Write a structured plan", ar="كتابة خطة منظّمة"),
    ),
    "learn": (
        "learn",
        "learn.lesson",
        LocalizedText(en="Build a lesson", ar="بناء درس"),
    ),
}

ASSUMPTIONS: dict[RunIntent, tuple[LocalizedText, ...]] = {
    "explain": (
        LocalizedText(
            en="The request is a question that would be answered in prose.",
            ar="الطلب سؤال ستُجاب عنه نصًّا.",
        ),
        LocalizedText(
            en="No answer is produced in this milestone: the step needs an implemented CREATE engine and a model provider.",
            ar="لا تُنتج إجابة في هذه المرحلة: الخطوة تحتاج محرّك الإنشاء مُنفَّذًا ومزوّد نموذج.",
        ),
    ),
    "compare": (
        LocalizedText(
            en="At least two sources would be compared.",
            ar="سيُقارن مصدران على الأقل.",
        ),
        LocalizedText(
            en="Comparison reports what sources claim; it does not establish factual truth.",
            ar="المقارنة تعرض ما تدّعيه المصادر، ولا تثبت صحّة الوقائع.",
        ),
    ),
    "plan": (
        LocalizedText(
            en="The request asks for an ordered set of steps.",
            ar="الطلب يطلب مجموعة خطوات مرتّبة.",
        ),
        LocalizedText(
            en="Artifact writing is not implemented in this milestone.",
            ar="كتابة المخرجات غير مُنفَّذة في هذه المرحلة.",
        ),
    ),
    "learn": (
        LocalizedText(
            en="The request asks for teaching material.",
            ar="الطلب يطلب مادة تعليمية.",
        ),
        LocalizedText(
            en="Lessons must cite the knowledge index, which is not implemented yet.",
            ar="الدروس يجب أن تستشهد بفهرس المعرفة، وهو غير مُنفَّذ بعد.",
        ),
    ),
}

BLOCK_REASONS = {
    "PLANNED": "capability_planned",
    "REQUIRES_PROVIDER": "provider_unconfigured",
    "UNAVAILABLE": "capability_unavailable",
}


@dataclass
class Classification:
    intent: RunIntent
    confidence: float
    matched: list[str] = field(default_factory=list)


class Planner:
    def __init__(self, registry: Registry) -> None:
        self._registry = registry

    def classify(self, text: str) -> Classification:
        haystack = normalize(text)
        per_intent: dict[RunIntent, list[str]] = {}
        for intent, patterns in COMPILED.items():
            hits = [word for word, pattern in patterns if pattern.search(haystack)]
            if hits:
                per_intent[intent] = hits

        if not per_intent:
            return Classification(intent="explain", confidence=0.2, matched=[])

        intent = max(
            per_intent,
            key=lambda candidate: (
                len(per_intent[candidate]),
                -INTENT_ORDER.index(candidate),
            ),
        )
        hits = per_intent[intent]
        return Classification(
            intent=intent,
            confidence=min(0.9, 0.45 + 0.15 * len(hits)),
            matched=hits,
        )

    def build_plan(self, classification: Classification) -> RunPlan:
        engine_id, capability_id, title = STEP_TEMPLATES[classification.intent]
        entry = self._registry.capability(capability_id)

        blockers: list[PlanBlocker] = []
        if entry is None:
            steps = [
                PlanStep(
                    id="step_1",
                    engine_id=engine_id,
                    capability_id=capability_id,
                    title=title,
                    status="blocked",
                    requires=[],
                )
            ]
            blockers.append(
                PlanBlocker(
                    capability_id=capability_id,
                    requirement=f"capability:{capability_id}",
                    reason="capability_planned",
                )
            )
        else:
            _, capability = entry
            reason = BLOCK_REASONS.get(capability.status)
            steps = [
                PlanStep(
                    id="step_1",
                    engine_id=engine_id,
                    capability_id=capability_id,
                    title=title,
                    status="blocked" if reason else "planned",
                    requires=list(capability.requires),
                )
            ]
            if reason:
                blockers.append(
                    PlanBlocker(
                        capability_id=capability_id,
                        requirement=f"capability:{capability_id}",
                        reason=reason,
                    )
                )

        return RunPlan(
            intent=classification.intent,
            confidence=classification.confidence,
            matched=classification.matched,
            assumptions=list(ASSUMPTIONS[classification.intent]),
            steps=steps,
            blockers=blockers,
        )
