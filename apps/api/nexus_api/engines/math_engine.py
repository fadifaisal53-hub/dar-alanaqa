from __future__ import annotations

import ast
import math
from typing import Any

from sympy import (
    Abs,
    Matrix,
    Max,
    Min,
    N,
    Symbol,
    cos,
    diff,
    exp,
    integrate,
    log,
    sin,
    solve,
    sqrt,
    tan,
    acos,
    asin,
    atan,
)
from sympy import pi as sympy_pi
from sympy import E as sympy_e

from .base import Engine, EngineResult

_MAX_EXPR_LEN = 200
_MAX_NODES = 100
_MAX_DEPTH = 20
_MAX_CONSTANT = 1e15
_MAX_EXPONENT = 100
_MAX_OUTPUT_LEN = 5000
_MAX_MATRIX_DIM = 20
_MAX_MATRIX_ENTRIES = 400
_MAX_VALUES = 10000
_MAX_SOLUTIONS = 100

_ALLOWED_BIN_OPS = (ast.Add, ast.Sub, ast.Mult, ast.Div, ast.Pow, ast.Mod)
_ALLOWED_UNARY_OPS = (ast.UAdd, ast.USub)

_CONSTANTS = {"pi": sympy_pi, "e": sympy_e}

_FUNCTIONS = {
    "sin": sin,
    "cos": cos,
    "tan": tan,
    "asin": asin,
    "acos": acos,
    "atan": atan,
    "sqrt": sqrt,
    "abs": Abs,
    "log": log,
    "log10": lambda value: log(value, 10),
    "exp": exp,
    "min": Min,
    "max": Max,
}


class _MathAstValidator(ast.NodeVisitor):
    def __init__(self, allowed_variables: set[str]) -> None:
        self.allowed_variables = allowed_variables
        self.nodes = 0
        self.depth = 0
        self.max_depth = 0

    def visit(self, node: ast.AST) -> Any:
        self.nodes += 1
        if self.nodes > _MAX_NODES:
            raise ValueError("expression is too complex")
        self.depth += 1
        self.max_depth = max(self.max_depth, self.depth)
        if self.max_depth > _MAX_DEPTH:
            raise ValueError("expression is too deeply nested")
        try:
            return super().visit(node)
        finally:
            self.depth -= 1

    def generic_visit(self, node: ast.AST) -> None:
        raise ValueError(f"unsupported expression element: {type(node).__name__}")

    def visit_Expression(self, node: ast.Expression) -> None:
        self.visit(node.body)

    def visit_BinOp(self, node: ast.BinOp) -> None:
        if type(node.op) not in _ALLOWED_BIN_OPS:
            raise ValueError("unsupported operator")
        self.visit(node.left)
        self.visit(node.right)

    def visit_UnaryOp(self, node: ast.UnaryOp) -> None:
        if type(node.op) not in _ALLOWED_UNARY_OPS:
            raise ValueError("unsupported unary operator")
        self.visit(node.operand)

    def visit_Call(self, node: ast.Call) -> None:
        if not isinstance(node.func, ast.Name):
            raise ValueError("invalid function call")
        if node.func.id not in _FUNCTIONS:
            raise ValueError(f"unsupported function: {node.func.id}")
        if node.keywords:
            raise ValueError("keyword arguments are not allowed")
        for arg in node.args:
            self.visit(arg)

    def visit_Name(self, node: ast.Name) -> None:
        if node.id in _CONSTANTS:
            return
        if node.id in self.allowed_variables:
            return
        if node.id in _FUNCTIONS:
            # Function names are valid only in call position.
            raise ValueError(f"function name used as value: {node.id}")
        raise ValueError(f"unknown identifier: {node.id}")

    def visit_Constant(self, node: ast.Constant) -> None:
        if isinstance(node.value, bool) or not isinstance(node.value, (int, float)):
            raise ValueError("only numeric constants are allowed")
        if not math.isfinite(float(node.value)):
            raise ValueError("non-finite constant")
        if abs(float(node.value)) > _MAX_CONSTANT:
            raise ValueError("numeric constant is too large")

    def visit_Num(self, node: ast.Num) -> None:  # pragma: no cover - Python < 3.8
        self.visit_Constant(ast.Constant(value=node.n))


def _validate_identifier(name: str) -> str:
    if not isinstance(name, str) or not name.isidentifier():
        raise ValueError("invalid variable name")
    if name in {"True", "False", "None"}:
        raise ValueError("invalid variable name")
    return name


def parse_math_expression(expr: Any, *, allowed_variables: set[str] | None = None) -> Any:
    if not isinstance(expr, str) or not expr.strip():
        raise ValueError("expression must be a non-empty string")
    if len(expr) > _MAX_EXPR_LEN:
        raise ValueError("expression is too long")

    variables = set(allowed_variables or set())
    for variable in variables:
        _validate_identifier(variable)

    try:
        tree = ast.parse(expr, mode="eval")
    except SyntaxError as exc:
        raise ValueError("invalid expression syntax") from exc

    validator = _MathAstValidator(variables)
    validator.visit(tree)

    result = _convert_math_node(tree.body, variables)
    text = str(result)
    if len(text) > _MAX_OUTPUT_LEN:
        raise ValueError("expression result is too large")
    return result


def _convert_math_node(node: ast.AST, variables: set[str]) -> Any:
    if isinstance(node, ast.Constant):
        if isinstance(node.value, bool) or not isinstance(node.value, (int, float)):
            raise ValueError("only numeric constants are allowed")
        if not math.isfinite(float(node.value)):
            raise ValueError("non-finite constant")
        if isinstance(node.value, int):
            return node.value
        return float(node.value)

    if isinstance(node, ast.Name):
        if node.id in _CONSTANTS:
            return _CONSTANTS[node.id]
        if node.id in variables:
            return Symbol(node.id)
        raise ValueError(f"unknown identifier: {node.id}")

    if isinstance(node, ast.BinOp):
        left = _convert_math_node(node.left, variables)
        right = _convert_math_node(node.right, variables)
        if isinstance(node.op, ast.Add):
            return left + right
        if isinstance(node.op, ast.Sub):
            return left - right
        if isinstance(node.op, ast.Mult):
            return left * right
        if isinstance(node.op, ast.Div):
            if isinstance(right, (int, float)) and right == 0:
                raise ValueError("division by zero")
            return left / right
        if isinstance(node.op, ast.Pow):
            if isinstance(right, (int, float)) and abs(right) > _MAX_EXPONENT:
                raise ValueError("exponent is too large")
            return left ** right
        if isinstance(node.op, ast.Mod):
            if isinstance(right, (int, float)) and right == 0:
                raise ValueError("modulo by zero")
            return left % right
        raise ValueError("unsupported operator")

    if isinstance(node, ast.UnaryOp):
        operand = _convert_math_node(node.operand, variables)
        if isinstance(node.op, ast.UAdd):
            return +operand
        if isinstance(node.op, ast.USub):
            return -operand
        raise ValueError("unsupported unary operator")

    if isinstance(node, ast.Call):
        if not isinstance(node.func, ast.Name) or node.func.id not in _FUNCTIONS:
            raise ValueError("unsupported function")
        args = [_convert_math_node(arg, variables) for arg in node.args]
        try:
            value = _FUNCTIONS[node.func.id](*args)
        except Exception as exc:
            raise ValueError("invalid function arguments") from exc
        text = str(value)
        if len(text) > _MAX_OUTPUT_LEN:
            raise ValueError("function result is too large")
        return value

    raise ValueError(f"unsupported expression element: {type(node).__name__}")


def _finite_result(value: Any) -> None:
    try:
        if hasattr(value, "free_symbols") and value.free_symbols:
            return
        numeric = N(value)
    except Exception as exc:
        raise ValueError("result is not finite") from exc
    try:
        if numeric.is_finite is False:
            raise ValueError("result is not finite")
    except Exception:
        pass
    try:
        if math.isfinite(complex(numeric)):
            return
    except (TypeError, ValueError, OverflowError):
        # Symbolic or non-numeric results are allowed when finite checks pass.
        return
    raise ValueError("result is not finite")


class MathEngine:
    id = "math"

    def run(self, capability: str, payload: dict[str, Any]) -> EngineResult:
        try:
            if capability == "math.evaluate":
                expr = payload.get("expression", "")
                result = parse_math_expression(expr, allowed_variables={"x"})
                _finite_result(result)
                try:
                    if not getattr(result, "free_symbols", set()):
                        numeric = N(result)
                        _finite_result(numeric)
                        return EngineResult(True, {"expression": expr, "result": str(result), "numeric": str(numeric)})
                except Exception:
                    pass
                return EngineResult(True, {"expression": expr, "result": str(result), "numeric": str(result)})

            if capability == "math.solve":
                equation = str(payload.get("equation", ""))
                variable = _validate_identifier(str(payload.get("variable", "x")))
                expr = parse_math_expression(equation, allowed_variables={variable})
                sym = Symbol(variable)
                solutions = solve(expr, sym)
                if not isinstance(solutions, (list, tuple, set)):
                    solutions = [solutions]
                solutions = list(solutions)
                if len(solutions) > _MAX_SOLUTIONS:
                    return EngineResult(False, error="too many solutions")
                rendered = [str(solution) for solution in solutions]
                if any(len(item) > _MAX_OUTPUT_LEN for item in rendered):
                    return EngineResult(False, error="solution is too large")
                return EngineResult(True, {"equation": equation, "variable": variable, "solutions": rendered})

            if capability == "math.derivative":
                expr_text = str(payload.get("expression", ""))
                variable = _validate_identifier(str(payload.get("variable", "x")))
                expr = parse_math_expression(expr_text, allowed_variables={variable})
                sym = Symbol(variable)
                derivative = diff(expr, sym)
                text = str(derivative)
                if len(text) > _MAX_OUTPUT_LEN:
                    return EngineResult(False, error="derivative is too large")
                _finite_result(derivative)
                return EngineResult(True, {"expression": expr_text, "variable": variable, "derivative": text})

            if capability == "math.integral":
                expr_text = str(payload.get("expression", ""))
                variable = _validate_identifier(str(payload.get("variable", "x")))
                expr = parse_math_expression(expr_text, allowed_variables={variable})
                sym = Symbol(variable)
                integral = integrate(expr, sym)
                text = str(integral)
                if len(text) > _MAX_OUTPUT_LEN:
                    return EngineResult(False, error="integral is too large")
                return EngineResult(True, {"expression": expr_text, "variable": variable, "integral": text})

            if capability == "math.matrix":
                operation = str(payload.get("operation", "det"))
                if operation not in {"det", "inverse", "eigenvalues"}:
                    return EngineResult(False, error=f"unsupported matrix operation: {operation}")
                data = payload.get("matrix")
                if not isinstance(data, list) or not data or not all(isinstance(row, list) and row for row in data):
                    return EngineResult(False, error="matrix must be a non-empty list of non-empty lists")
                if len(data) > _MAX_MATRIX_DIM or any(len(row) != len(data[0]) for row in data):
                    return EngineResult(False, error="matrix dimensions are invalid")
                if any(len(row) > _MAX_MATRIX_DIM for row in data):
                    return EngineResult(False, error="matrix is too large")
                if len(data) * len(data[0]) > _MAX_MATRIX_ENTRIES:
                    return EngineResult(False, error="matrix is too large")
                values = []
                for row in data:
                    converted = []
                    for item in row:
                        if isinstance(item, bool) or not isinstance(item, (int, float)):
                            return EngineResult(False, error="matrix entries must be numbers")
                        number = float(item)
                        if not math.isfinite(number):
                            return EngineResult(False, error="matrix entries must be finite")
                        if abs(number) > _MAX_CONSTANT:
                            return EngineResult(False, error="matrix entry is too large")
                        converted.append(number)
                    values.append(converted)
                matrix = Matrix(values)
                if operation == "det":
                    result = matrix.det()
                elif operation == "inverse":
                    result = matrix.inv()
                else:
                    result = matrix.eigenvals()
                text = str(result)
                if len(text) > _MAX_OUTPUT_LEN:
                    return EngineResult(False, error="matrix result is too large")
                return EngineResult(True, {"operation": operation, "result": text})

            if capability == "math.stats":
                values = payload.get("values", [])
                if not isinstance(values, list):
                    return EngineResult(False, error="values must be a list")
                if not values or len(values) > _MAX_VALUES:
                    return EngineResult(False, error="values are required and bounded")
                nums = []
                for value in values:
                    if isinstance(value, bool) or not isinstance(value, (int, float)):
                        return EngineResult(False, error="values must be numbers")
                    number = float(value)
                    if not math.isfinite(number):
                        return EngineResult(False, error="values must be finite")
                    if abs(number) > _MAX_CONSTANT:
                        return EngineResult(False, error="value is too large")
                    nums.append(number)
                mean = sum(nums) / len(nums)
                variance = sum((value - mean) ** 2 for value in nums) / len(nums)
                return EngineResult(True, {
                    "count": len(nums),
                    "mean": mean,
                    "std": variance ** 0.5,
                    "min": min(nums),
                    "max": max(nums),
                })

            return EngineResult(False, error=f"unknown capability: {capability}")
        except Exception as exc:
            return EngineResult(False, error=str(exc))
