from __future__ import annotations

import ast
import json
import math
from typing import Any

from ..kernel.errors import NexusError
from ..knowledge.retrieval import KnowledgeService


def validate_graph(data: dict[str, Any]) -> None:
    if not isinstance(data, dict):
        raise NexusError("invalid_input", detail="visualization data must be an object")
    nodes = data.get("nodes")
    edges = data.get("edges", [])
    if not isinstance(nodes, list) or not nodes:
        raise NexusError("invalid_input", detail="nodes must be a non-empty list")
    if not isinstance(edges, list):
        raise NexusError("invalid_input", detail="edges must be a list")
    ids = set()
    for n in nodes:
        if not isinstance(n, dict) or "id" not in n or "label" not in n:
            raise NexusError("invalid_input", detail="each node needs id and label")
        if n["id"] in ids:
            raise NexusError("invalid_input", detail=f"duplicate node id {n['id']}")
        ids.add(n["id"])
    for e in edges:
        if not isinstance(e, dict) or "source" not in e or "target" not in e:
            raise NexusError("invalid_input", detail="each edge needs source and target")
        if e["source"] not in ids or e["target"] not in ids:
            raise NexusError("invalid_input", detail="edge references unknown node")


class _SafeMathEvaluator(ast.NodeVisitor):
    _FUNCS = {
        "sin": math.sin,
        "cos": math.cos,
        "tan": math.tan,
        "asin": math.asin,
        "acos": math.acos,
        "atan": math.atan,
        "sqrt": math.sqrt,
        "abs": abs,
        "log": math.log,
        "log10": math.log10,
        "exp": math.exp,
        "min": min,
        "max": max,
    }
    _CONSTS = {"pi": math.pi, "e": math.e}

    def __init__(self, x: float) -> None:
        self.x = x
        self.nodes = 0

    def evaluate(self, expr: str) -> float:
        if not isinstance(expr, str) or not expr.strip():
            raise NexusError("invalid_input", detail="expression must be non-empty string")
        if len(expr) > 200:
            raise NexusError("invalid_input", detail="expression too long")
        try:
            tree = ast.parse(expr, mode="eval")
        except SyntaxError:
            raise NexusError("invalid_input", detail="invalid expression syntax")
        self.nodes = 0
        value = self.visit(tree.body)
        if not isinstance(value, (int, float)) or not math.isfinite(value):
            raise NexusError("invalid_input", detail="non-finite result")
        return float(value)

    def _check_node(self) -> None:
        self.nodes += 1
        if self.nodes > 100:
            raise NexusError("invalid_input", detail="expression too complex")

    def visit_Constant(self, node):  # type: ignore[override]
        self._check_node()
        if isinstance(node.value, bool) or not isinstance(node.value, (int, float)):
            raise NexusError("invalid_input", detail="only numeric constants allowed")
        return node.value

    def visit_Num(self, node):  # type: ignore[override]
        self._check_node()
        return node.n

    def visit_Name(self, node):  # type: ignore[override]
        self._check_node()
        if node.id == "x":
            return self.x
        if node.id in self._CONSTS:
            return self._CONSTS[node.id]
        raise NexusError("invalid_input", detail=f"unknown identifier: {node.id}")

    def visit_BinOp(self, node):  # type: ignore[override]
        self._check_node()
        left = self.visit(node.left)
        right = self.visit(node.right)
        if isinstance(node.op, ast.Add):
            return left + right
        if isinstance(node.op, ast.Sub):
            return left - right
        if isinstance(node.op, ast.Mult):
            return left * right
        if isinstance(node.op, ast.Div):
            if right == 0:
                raise NexusError("invalid_input", detail="division by zero")
            return left / right
        if isinstance(node.op, ast.Pow):
            if abs(right) > 100:
                raise NexusError("invalid_input", detail="exponent too large")
            return left ** right
        if isinstance(node.op, ast.Mod):
            if right == 0:
                raise NexusError("invalid_input", detail="modulo by zero")
            return left % right
        raise NexusError("invalid_input", detail="unsupported operator")

    def visit_UnaryOp(self, node):  # type: ignore[override]
        self._check_node()
        v = self.visit(node.operand)
        if isinstance(node.op, ast.USub):
            return -v
        if isinstance(node.op, ast.UAdd):
            return +v
        raise NexusError("invalid_input", detail="unsupported unary operator")

    def visit_Call(self, node):  # type: ignore[override]
        self._check_node()
        if not isinstance(node.func, ast.Name):
            raise NexusError("invalid_input", detail="invalid function call")
        if node.func.id not in self._FUNCS:
            raise NexusError("invalid_input", detail=f"unsupported function: {node.func.id}")
        if node.keywords:
            raise NexusError("invalid_input", detail="keyword arguments not allowed")
        args = [self.visit(a) for a in node.args]
        try:
            return self._FUNCS[node.func.id](*args)
        except Exception:
            raise NexusError("invalid_input", detail="invalid function arguments")

    def generic_visit(self, node):  # type: ignore[override]
        raise NexusError("invalid_input", detail=f"unsupported expression element: {type(node).__name__}")


def _safe_eval(expr: str, x: float) -> float:
    return _SafeMathEvaluator(x).evaluate(expr)


def _validate_expression(expr: str) -> None:
    if not isinstance(expr, str) or not expr.strip():
        raise NexusError("invalid_input", detail="expression must be non-empty string")
    if len(expr) > 200:
        raise NexusError("invalid_input", detail="expression too long")
    try:
        tree = ast.parse(expr, mode="eval")
    except SyntaxError:
        raise NexusError("invalid_input", detail="invalid expression syntax")
    # structural validation
    class V(ast.NodeVisitor):
        def visit_Constant(self, node):
            if isinstance(node.value, bool) or not isinstance(node.value, (int, float)):
                raise NexusError("invalid_input", detail="only numeric constants allowed")
        def visit_Name(self, node):
            if node.id not in ("x", "pi", "e") and node.id not in _SafeMathEvaluator._FUNCS:
                # allow function names as names only in Call context; handled in Call
                if node.id not in _SafeMathEvaluator._FUNCS:
                    raise NexusError("invalid_input", detail=f"unknown identifier: {node.id}")
        def visit_Call(self, node):
            if not isinstance(node.func, ast.Name) or node.func.id not in _SafeMathEvaluator._FUNCS:
                raise NexusError("invalid_input", detail="unsupported function")
            if node.keywords:
                raise NexusError("invalid_input", detail="keyword arguments not allowed")
            self.generic_visit(node)
        def visit_BinOp(self, node):
            if not isinstance(node.op, (ast.Add, ast.Sub, ast.Mult, ast.Div, ast.Pow, ast.Mod)):
                raise NexusError("invalid_input", detail="unsupported operator")
            self.generic_visit(node)
        def visit_UnaryOp(self, node):
            if not isinstance(node.op, (ast.UAdd, ast.USub)):
                raise NexusError("invalid_input", detail="unsupported unary operator")
            self.generic_visit(node)
        def generic_visit(self, node):
            allowed = (
                ast.Expression, ast.BinOp, ast.UnaryOp, ast.Call, ast.Name, ast.Constant,
                ast.Load, ast.Add, ast.Sub, ast.Mult, ast.Div, ast.Pow, ast.Mod,
                ast.UAdd, ast.USub,
            )
            if not isinstance(node, allowed):
                raise NexusError("invalid_input", detail=f"unsupported expression element: {type(node).__name__}")
            super().generic_visit(node)
    V().visit(tree.body)
    # complexity bound
    if len(expr) > 200:
        raise NexusError("invalid_input", detail="expression too long")


class VisualizationService:
    def __init__(self, knowledge: KnowledgeService, repository: Any, provider: Any, document_service: Any) -> None:
        self._knowledge = knowledge
        self._repo = repository
        self._provider = provider
        self._doc_service = document_service

    def create(self, *, title: str, viz_type: str, document_id: str | None, pages: list[int] | None, data: dict[str, Any], owner_id: str | None = None) -> str:
        validate_graph(data) if viz_type in ("concept_map", "knowledge_graph", "mind_map", "flowchart", "tree") else None
        if not isinstance(data, dict):
            raise NexusError("invalid_input", detail="data must be object")
        return self._repo.create_visualization(title=title, viz_type=viz_type, document_id=document_id, pages=pages, data=data, owner_id=owner_id)

    def get(self, viz_id: str, owner_id: str | None = None) -> dict[str, Any] | None:
        return self._repo.get_visualization(viz_id, owner_id=owner_id)

    def list(self, owner_id: str | None = None) -> list[dict[str, Any]]:
        return self._repo.list_visualizations(owner_id=owner_id)

    def update(self, viz_id: str, title: str | None = None, data: dict[str, Any] | None = None, owner_id: str | None = None) -> bool:
        if data is not None and isinstance(data, dict) and data.get("nodes") is not None:
            validate_graph(data)
        return self._repo.update_visualization(viz_id, title=title, data=data, owner_id=owner_id)

    def delete(self, viz_id: str, owner_id: str | None = None) -> bool:
        return self._repo.delete_visualization(viz_id, owner_id=owner_id)

    def from_document(self, document_id: str, viz_type: str = "concept_map", locale: str = "en", owner_id: str | None = None) -> dict[str, Any]:
        doc = self._knowledge.require_document(document_id, locale, owner_id=owner_id)
        chunks = self._doc_service._chunks(document_id) if hasattr(self._doc_service, "_chunks") else []
        # bounded
        concepts = []
        try:
            res = self._doc_service.concepts(document_id, locale)
            concepts = res.get("items", []) or []
        except Exception:
            concepts = []
        # Build graph from concepts
        nodes = [{"id": "doc", "label": doc.title, "type": "document"}]
        edges = []
        for i, c in enumerate(concepts[:30]):
            term = c.get("term") if isinstance(c, dict) else str(c)
            nid = f"c{i}"
            nodes.append({"id": nid, "label": str(term), "type": "concept", "page": c.get("source_page") if isinstance(c, dict) else None})
            edges.append({"source": "doc", "target": nid, "label": "mentions"})
        data = {"nodes": nodes, "edges": edges, "title": doc.title}
        validate_graph(data)
        vid = self._repo.create_visualization(title=f"{viz_type}: {doc.title}", viz_type=viz_type, document_id=document_id, pages=None, data=data, owner_id=owner_id)
        return {"id": vid, "data": data}

    def math_plot(self, expression: str, x_min: float = -5, x_max: float = 5, points: int = 100, owner_id: str | None = None) -> dict[str, Any]:
        _validate_expression(expression)
        if points < 2 or points > 2000:
            raise NexusError("invalid_input", detail="points must be between 2 and 2000")
        if x_min >= x_max:
            raise NexusError("invalid_input", detail="x_min must be less than x_max")
        # safe eval using math functions
        samples = []
        for i in range(points):
            x = x_min + (x_max - x_min) * i / (points - 1)
            try:
                y = _safe_eval(expression, x)
            except NexusError:
                y = None
            samples.append({"x": x, "y": y})
        data = {"type": "math_plot", "expression": expression, "samples": samples, "x_range": [x_min, x_max]}
        vid = self._repo.create_visualization(title=f"Plot: {expression}", viz_type="math_plot", document_id=None, pages=None, data=data, owner_id=owner_id)
        return {"id": vid, "data": data}

    def series_circuit(self, voltage: float, resistances: list[float], owner_id: str | None = None) -> dict[str, Any]:
        total = sum(resistances)
        current = voltage / total if total else 0
        data = {
            "type": "series_circuit",
            "voltage": voltage,
            "resistances": resistances,
            "total_resistance": total,
            "current": current,
            "power": voltage * current,
            "nodes": [{"id": f"r{i}", "label": f"R{i+1} {r}Ω", "type": "resistor"} for i, r in enumerate(resistances)] + [{"id": "source", "label": f"{voltage}V", "type": "source"}],
            "edges": [],
        }
        validate_graph(data)
        vid = self._repo.create_visualization(title="Series Circuit", viz_type="series_circuit", document_id=None, pages=None, data=data, owner_id=owner_id)
        return {"id": vid, "data": data}

    def parallel_circuit(self, voltage: float, resistances: list[float], owner_id: str | None = None) -> dict[str, Any]:
        if not resistances:
            raise NexusError("invalid_input", detail="resistances required")
        total = 1.0 / sum(1.0 / r for r in resistances if r)
        total_current = voltage / total if total else 0
        data = {
            "type": "parallel_circuit",
            "voltage": voltage,
            "resistances": resistances,
            "total_resistance": total,
            "total_current": total_current,
            "power": voltage * total_current,
            "nodes": [{"id": f"r{i}", "label": f"R{i+1} {r}Ω", "type": "resistor"} for i, r in enumerate(resistances)] + [{"id": "source", "label": f"{voltage}V", "type": "source"}],
            "edges": [],
        }
        validate_graph(data)
        vid = self._repo.create_visualization(title="Parallel Circuit", viz_type="parallel_circuit", document_id=None, pages=None, data=data, owner_id=owner_id)
        return {"id": vid, "data": data}

    def math_plot_multi(self, expressions: list[str], x_min: float = -5, x_max: float = 5, points: int = 100, owner_id: str | None = None) -> dict[str, Any]:
        for e in expressions:
            _validate_expression(e)
        if not expressions or len(expressions) > 5:
            raise NexusError("invalid_input", detail="1 to 5 expressions required")
        if points < 2 or points > 2000:
            raise NexusError("invalid_input", detail="points must be between 2 and 2000")
        if x_min >= x_max:
            raise NexusError("invalid_input", detail="x_min must be less than x_max")
        series = []
        for expr in expressions:
            samples = []
            for i in range(points):
                x = x_min + (x_max - x_min) * i / (points - 1)
                try:
                    y = _safe_eval(expr, x)
                except NexusError:
                    y = None
                samples.append({"x": x, "y": y})
            series.append({"expression": expr, "samples": samples})
        data = {"type": "math_plot_multi", "series": series, "x_range": [x_min, x_max]}
        vid = self._repo.create_visualization(title="Multi Plot", viz_type="math_plot_multi", document_id=None, pages=None, data=data, owner_id=owner_id)
        return {"id": vid, "data": data}

    def engineering_circuit(self, voltage: float, resistance: float, owner_id: str | None = None) -> dict[str, Any]:
        current = voltage / resistance if resistance else 0
        power = voltage * current
        data = {
            "type": "engineering_circuit",
            "voltage": voltage,
            "resistance": resistance,
            "current": current,
            "power": power,
            "nodes": [
                {"id": "source", "label": f"Source {voltage}V", "type": "source"},
                {"id": "resistor", "label": f"R {resistance}Ω", "type": "resistor"},
                {"id": "ground", "label": "GND", "type": "ground"},
            ],
            "edges": [
                {"source": "source", "target": "resistor", "label": f"{current:.3f}A"},
                {"source": "resistor", "target": "ground", "label": ""},
            ],
        }
        validate_graph(data)
        vid = self._repo.create_visualization(title="Ohm's Law Circuit", viz_type="engineering_circuit", document_id=None, pages=None, data=data, owner_id=owner_id)
        return {"id": vid, "data": data}

    def scene3d(self, params: dict[str, Any], owner_id: str | None = None) -> dict[str, Any]:
        data = {"type": "scene3d", "params": params, "objects": params.get("objects", [{"kind": "sphere", "radius": 1}])}
        vid = self._repo.create_visualization(title="3D Scene", viz_type="scene3d", document_id=None, pages=None, data=data, owner_id=owner_id)
        return {"id": vid, "data": data}

    def export_json(self, viz_id: str, owner_id: str | None = None) -> dict[str, Any]:
        v = self._repo.get_visualization(viz_id, owner_id=owner_id)
        if v is None:
            raise NexusError("not_found", detail=f"visualization={viz_id}")
        return v["data"]

    def export_svg(self, viz_id: str, owner_id: str | None = None) -> str:
        v = self._repo.get_visualization(viz_id, owner_id=owner_id)
        if v is None:
            raise NexusError("not_found", detail=f"visualization={viz_id}")
        data = v["data"]
        if not isinstance(data, dict) or "nodes" not in data:
            return "<svg xmlns='http://www.w3.org/2000/svg'></svg>"
        nodes = data["nodes"]
        edges = data.get("edges", [])
        # simple layout in a circle
        n = len(nodes)
        positions = {}
        for i, node in enumerate(nodes):
            angle = 2 * math.pi * i / max(n, 1)
            positions[node["id"]] = (200 + 120 * math.cos(angle), 200 + 120 * math.sin(angle))
        lines = []
        for e in edges:
            s = positions.get(e["source"]); t = positions.get(e["target"])
            if s and t:
                lines.append(f"<line x1='{s[0]}' y1='{s[1]}' x2='{t[0]}' y2='{t[1]}' stroke='#888' stroke-width='1'/>")
        circles = []
        for node in nodes:
            x, y = positions[node["id"]]
            circles.append(f"<circle cx='{x}' cy='{y}' r='20' fill='#4f46e5'/><text x='{x}' y='{y+4}' text-anchor='middle' fill='white' font-size='8'>{node['label']}</text>")
        return "<svg xmlns='http://www.w3.org/2000/svg' width='400' height='400'>" + "".join(lines) + "".join(circles) + "</svg>"