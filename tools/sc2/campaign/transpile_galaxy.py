#!/usr/bin/env python3
"""
PLACEHOLDER_SC2: StarCraft II Galaxy (.galaxy) -> Pure Deterministic TypeScript
20 Hz Coroutine Transpiler.

Compiles SC2 MapScript.galaxy (and future campaign scripts across WoL / HotS / LotV)
into static TypeScript modules that:
  - Run purely inside the 20 Hz simulation Web Worker (zero eval/Function/DOM/Math.random)
  - Pass `tsc --noEmit` and `scripts/check-architecture.mjs`
  - Translate blocking Galaxy primitives (`Wait`, `TransmissionWait`, `SoundWait`,
    `TriggerQueueEnter`, `TriggerExecute(..., true)`, `libCamp_gf_SendTransmissionCampaign`, etc.)
    into cooperative `Generator` yields (`yield*`) driven deterministically by `GalaxyRuntime`
  - Preserve all global variables, arrays, structs, triggers, events, conditions, and loops.
"""
from __future__ import annotations

import argparse
import re
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

# External SC2 functions that yield / suspend the calling Galaxy thread
YIELDING_EXTERNALS: set[str] = {
    "Wait",
    "TransmissionWait",
    "SoundWait",
    "TriggerQueueEnter",
    "TriggerWaitForTrigger",
    "CutsceneWait",
    "AIAttackWaveSend",
    "libCamp_gf_SendTransmissionCampaign",
    "libCamp_gf_SendTransmissionCampaignPlaceHolder",
    "libCamp_gf_RunMissionVictorySequence",
    "libCamp_gf_EndCampaignMission",
    "libNtve_gf_SendTransmissionSimple",
    "libNtve_gf_WaitForTimer",
    "libNtve_gf_WaitForConversationToFinish",
    "libSwaC_gf_SendTransmissionCampaign",
    "libVCMI_gf_SendTransmissionCampaign",
}

# Built-in Galaxy primitive / handle type keywords (all parsed as type identifiers)
GALAXY_TYPES: set[str] = {
    "void", "bool", "int", "byte", "fixed", "string", "text",
    "unit", "unitgroup", "unitref", "unitfilter",
    "point", "region", "trigger", "timer", "camerainfo",
    "playergroup", "order", "abilcmd", "sound", "soundlink",
    "actor", "actorscope", "doodad", "color", "bank", "revealer",
    "wave", "waveinfo", "wavetarget", "marker", "transmissionsource",
    "portrait", "dialog", "dialogitem", "objective", "ping",
    "board", "texttag", "cutscene", "generichandle", "handle",
    "aifilter", "bitmask", "preset", "char",
}

TS_RESERVED: set[str] = {
    "default", "export", "import", "class", "extends", "function",
    "let", "var", "new", "delete", "in", "of", "typeof", "instanceof",
    "yield", "await", "async", "try", "catch", "finally", "throw",
    "with", "debugger", "enum", "implements", "interface", "package",
    "private", "protected", "public", "super", "this", "arguments",
    "eval", "from", "as", "type", "namespace", "module", "declare",
}


def safe_ident(name: str) -> str:
    return f"g_{name}" if name in TS_RESERVED else name


# ---------------------------------------------------------------------------
# Lexer
# ---------------------------------------------------------------------------

@dataclass
class Token:
    kind: str  # ID, NUM, STR, OP, PUNC, EOF
    val: str
    line: int


_TOKEN_RE = re.compile(
    r"""
    (?P<WS>[ \t\r\n]+)
    |(?P<LINE_COMMENT>//[^\n]*)
    |(?P<BLOCK_COMMENT>/\*[\s\S]*?\*/)
    |(?P<STR>"(?:\\.|[^"\\])*")
    |(?P<CHAR>'(?:\\.|[^'\\])*')
    |(?P<HEX>0[xX][0-9a-fA-F]+)
    |(?P<NUM>(?:\d+\.\d*|\.\d+|\d+)(?:[eE][+-]?\d+)?)
    |(?P<ID>[A-Za-z_][A-Za-z0-9_]*)
    |(?P<OP3><<=|>>=)
    |(?P<OP2>==|!=|<=|>=|&&|\|\||\+=|-=|\*=|/=|%=|&=|\|=|\^=|<<|>>|\+\+|--)
    |(?P<PUNC>[{}()\[\];,.:?+\-*/%&|^~!<> =])
    """,
    re.VERBOSE,
)


def tokenize(src: str) -> list[Token]:
    tokens: list[Token] = []
    line = 1
    pos = 0
    n = len(src)
    while pos < n:
        m = _TOKEN_RE.match(src, pos)
        if not m:
            raise SyntaxError(f"Galaxy lex error at line {line}: {src[pos:pos+30]!r}")
        pos = m.end()
        kind = m.lastgroup
        val = m.group()
        if kind in ("WS", "LINE_COMMENT", "BLOCK_COMMENT"):
            line += val.count("\n")
            continue
        if kind == "HEX":
            tokens.append(Token("NUM", str(int(val, 16)), line))
        elif kind == "CHAR":
            # Single char literal -> integer char code or string
            tokens.append(Token("STR", '"' + val[1:-1].replace('"', '\\"') + '"', line))
        elif kind in ("OP3", "OP2"):
            tokens.append(Token("OP", val, line))
        elif kind == "PUNC":
            if val in "+-*/%&|^~!<>=":
                tokens.append(Token("OP", val, line))
            else:
                tokens.append(Token("PUNC", val, line))
        else:
            tokens.append(Token(kind, val, line))
        line += val.count("\n")
    tokens.append(Token("EOF", "", line))
    return tokens


# ---------------------------------------------------------------------------
# AST Nodes
# ---------------------------------------------------------------------------

@dataclass
class TypeSpec:
    base: str
    dims: list[Any] = field(default_factory=list)  # list of expr ASTs for array dimensions
    is_const: bool = False
    is_static: bool = False


@dataclass
class VarDecl:
    tspec: TypeSpec
    name: str
    init: Any = None


@dataclass
class StructDecl:
    name: str
    fields: list[VarDecl]


@dataclass
class FuncDecl:
    ret: TypeSpec
    name: str
    params: list[tuple[TypeSpec, str]]
    body: list[Any] | None  # None for forward prototype


# Statements: Block, VarDecl, If, While, DoWhile, For, Switch, Return, Break, Continue, ExprStmt
# Expressions: Lit, Ident, Binary, Unary, Assign, Ternary, Call, Index, Member, Update


# ---------------------------------------------------------------------------
# Recursive-Descent Parser
# ---------------------------------------------------------------------------

class Parser:
    def __init__(self, tokens: list[Token]) -> None:
        self.toks = tokens
        self.i = 0
        self.struct_names: set[str] = set()
        self.typedef_names: set[str] = set()
        self.includes: list[str] = []

    def peek(self, off: int = 0) -> Token:
        idx = min(self.i + off, len(self.toks) - 1)
        return self.toks[idx]

    def eat(self, val: str | None = None, kind: str | None = None) -> Token:
        t = self.peek()
        if val is not None and t.val != val:
            raise SyntaxError(f"Line {t.line}: expected {val!r}, got {t.val!r} ({t.kind})")
        if kind is not None and t.kind != kind:
            raise SyntaxError(f"Line {t.line}: expected kind {kind}, got {t.kind} ({t.val!r})")
        self.i += 1
        return t

    def match(self, *vals: str) -> bool:
        if self.peek().val in vals:
            self.i += 1
            return True
        return False

    def is_type_start(self, off: int = 0) -> bool:
        t = self.peek(off)
        if t.kind != "ID":
            return False
        if t.val in ("const", "static", "struct"):
            return True
        if t.val in GALAXY_TYPES or t.val in self.struct_names or t.val in self.typedef_names:
            return True
        # Heuristic for custom type aliases / structs: `TypeName varName` or `TypeName[N] varName`
        nxt = self.peek(off + 1)
        if nxt.kind == "ID" and t.val not in ("return", "break", "continue", "if", "else", "while", "for", "do", "switch", "case", "default"):
            return True
        if nxt.val == "[":
            # Look ahead past `[expr]` to see if followed by ID (Galaxy array decl: `T[N] name`)
            j = off + 1
            depth = 0
            while j < len(self.toks):
                v = self.toks[j].val
                if v == "[":
                    depth += 1
                elif v == "]":
                    depth -= 1
                    if depth == 0:
                        if j + 1 < len(self.toks) and self.toks[j + 1].val == "[":
                            j += 1
                            continue
                        return j + 1 < len(self.toks) and self.toks[j + 1].kind == "ID"
                elif v in (";", "{", "}", ""):
                    return False
                j += 1
        return False

    def parse_type(self) -> TypeSpec:
        is_const = False
        is_static = False
        while self.peek().val in ("const", "static"):
            if self.peek().val == "const":
                is_const = True
            else:
                is_static = True
            self.i += 1
        if self.peek().val == "struct":
            self.i += 1
        base = self.eat(kind="ID").val
        dims: list[Any] = []
        while self.peek().val == "[":
            self.eat("[")
            dims.append(self.parse_expr())
            self.eat("]")
        return TypeSpec(base=base, dims=dims, is_const=is_const, is_static=is_static)

    def parse_program(self) -> tuple[list[StructDecl], list[VarDecl], list[FuncDecl]]:
        structs: list[StructDecl] = []
        globals_: list[VarDecl] = []
        funcs: list[FuncDecl] = []
        while self.peek().kind != "EOF":
            t = self.peek()
            if t.val == ";":
                self.i += 1
                continue
            if t.val == "include":
                self.i += 1
                inc = self.eat(kind="STR").val.strip('"')
                self.includes.append(inc)
                self.match(";")
                continue
            if t.val == "typedef":
                self.i += 1
                _ts = self.parse_type()
                alias = self.eat(kind="ID").val
                self.typedef_names.add(alias)
                self.eat(";")
                continue
            if t.val == "struct" and self.peek(2).val == "{":
                structs.append(self.parse_struct())
                continue
            tspec = self.parse_type()
            name = self.eat(kind="ID").val
            if self.peek().val == "(":
                funcs.append(self.parse_func(tspec, name))
            else:
                # Could also be C-style `int arr[10]`
                while self.peek().val == "[":
                    self.eat("[")
                    tspec.dims.append(self.parse_expr())
                    self.eat("]")
                init = None
                if self.match("="):
                    init = self.parse_expr()
                self.eat(";")
                globals_.append(VarDecl(tspec=tspec, name=name, init=init))
        return structs, globals_, funcs

    def parse_struct(self) -> StructDecl:
        self.eat("struct")
        name = self.eat(kind="ID").val
        self.struct_names.add(name)
        self.eat("{")
        fields: list[VarDecl] = []
        while self.peek().val != "}":
            ts = self.parse_type()
            fn = self.eat(kind="ID").val
            while self.peek().val == "[":
                self.eat("[")
                ts.dims.append(self.parse_expr())
                self.eat("]")
            self.eat(";")
            fields.append(VarDecl(tspec=ts, name=fn))
        self.eat("}")
        self.eat(";")
        return StructDecl(name=name, fields=fields)

    def parse_func(self, ret: TypeSpec, name: str) -> FuncDecl:
        self.eat("(")
        params: list[tuple[TypeSpec, str]] = []
        if self.peek().val != ")":
            while True:
                if self.peek().val == "void" and self.peek(1).val == ")":
                    self.i += 1
                    break
                pts = self.parse_type()
                pname = self.eat(kind="ID").val
                params.append((pts, pname))
                if not self.match(","):
                    break
        self.eat(")")
        if self.match(";"):
            return FuncDecl(ret=ret, name=name, params=params, body=None)
        body = self.parse_block()
        return FuncDecl(ret=ret, name=name, params=params, body=body)

    def parse_block(self) -> list[Any]:
        self.eat("{")
        stmts: list[Any] = []
        while self.peek().val != "}" and self.peek().kind != "EOF":
            stmts.append(self.parse_stmt())
        self.eat("}")
        return stmts

    def parse_stmt(self) -> Any:
        t = self.peek()
        if t.val == ";":
            self.i += 1
            return ("Empty",)
        if t.val == "{":
            return ("Block", self.parse_block())
        if t.val == "if":
            self.i += 1
            self.eat("(")
            cond = self.parse_expr()
            self.eat(")")
            then_b = self.parse_stmt()
            else_b = None
            if self.match("else"):
                else_b = self.parse_stmt()
            return ("If", cond, then_b, else_b)
        if t.val == "while":
            self.i += 1
            self.eat("(")
            cond = self.parse_expr()
            self.eat(")")
            body = self.parse_stmt()
            return ("While", cond, body)
        if t.val == "do":
            self.i += 1
            body = self.parse_stmt()
            self.eat("while")
            self.eat("(")
            cond = self.parse_expr()
            self.eat(")")
            self.eat(";")
            return ("DoWhile", body, cond)
        if t.val == "for":
            self.i += 1
            self.eat("(")
            init = None if self.peek().val == ";" else self.parse_expr()
            self.eat(";")
            cond = None if self.peek().val == ";" else self.parse_expr()
            self.eat(";")
            step = None if self.peek().val == ")" else self.parse_expr()
            self.eat(")")
            body = self.parse_stmt()
            return ("For", init, cond, step, body)
        if t.val == "return":
            self.i += 1
            if self.match(";"):
                return ("Return", None)
            val = self.parse_expr()
            self.eat(";")
            return ("Return", val)
        if t.val == "break":
            self.i += 1
            self.eat(";")
            return ("Break",)
        if t.val == "continue":
            self.i += 1
            self.eat(";")
            return ("Continue",)
        if self.is_type_start():
            ts = self.parse_type()
            name = self.eat(kind="ID").val
            while self.peek().val == "[":
                self.eat("[")
                ts.dims.append(self.parse_expr())
                self.eat("]")
            init = None
            if self.match("="):
                init = self.parse_expr()
            self.eat(";")
            return VarDecl(tspec=ts, name=name, init=init)
        expr = self.parse_expr()
        self.eat(";")
        return ("ExprStmt", expr)

    # --- Expressions (C precedence) ---
    def parse_expr(self) -> Any:
        return self.parse_assign()

    def parse_assign(self) -> Any:
        left = self.parse_ternary()
        if self.peek().val in ("=", "+=", "-=", "*=", "/=", "%=", "&=", "|=", "^=", "<<=", ">>="):
            op = self.eat().val
            right = self.parse_assign()
            return ("Assign", op, left, right)
        return left

    def parse_ternary(self) -> Any:
        cond = self.parse_or()
        if self.match("?"):
            t_e = self.parse_expr()
            self.eat(":")
            f_e = self.parse_ternary()
            return ("Ternary", cond, t_e, f_e)
        return cond

    def parse_or(self) -> Any:
        e = self.parse_and()
        while self.match("||"):
            e = ("Bin", "||", e, self.parse_and())
        return e

    def parse_and(self) -> Any:
        e = self.parse_bitor()
        while self.match("&&"):
            e = ("Bin", "&&", e, self.parse_bitor())
        return e

    def parse_bitor(self) -> Any:
        e = self.parse_bitxor()
        while self.match("|"):
            e = ("Bin", "|", e, self.parse_bitxor())
        return e

    def parse_bitxor(self) -> Any:
        e = self.parse_bitand()
        while self.match("^"):
            e = ("Bin", "^", e, self.parse_bitand())
        return e

    def parse_bitand(self) -> Any:
        e = self.parse_eq()
        while self.match("&"):
            e = ("Bin", "&", e, self.parse_eq())
        return e

    def parse_eq(self) -> Any:
        e = self.parse_rel()
        while self.peek().val in ("==", "!="):
            op = self.eat().val
            e = ("Bin", op, e, self.parse_rel())
        return e

    def parse_rel(self) -> Any:
        e = self.parse_shift()
        while self.peek().val in ("<", "<=", ">", ">="):
            op = self.eat().val
            e = ("Bin", op, e, self.parse_shift())
        return e

    def parse_shift(self) -> Any:
        e = self.parse_add()
        while self.peek().val in ("<<", ">>"):
            op = self.eat().val
            e = ("Bin", op, e, self.parse_add())
        return e

    def parse_add(self) -> Any:
        e = self.parse_mul()
        while self.peek().val in ("+", "-"):
            op = self.eat().val
            e = ("Bin", op, e, self.parse_mul())
        return e

    def parse_mul(self) -> Any:
        e = self.parse_unary()
        while self.peek().val in ("*", "/", "%"):
            op = self.eat().val
            e = ("Bin", op, e, self.parse_unary())
        return e

    def parse_unary(self) -> Any:
        t = self.peek()
        if t.val in ("!", "-", "+", "~", "++", "--"):
            op = self.eat().val
            return ("Unary", op, self.parse_unary())
        return self.parse_postfix()

    def parse_postfix(self) -> Any:
        e = self.parse_primary()
        while True:
            t = self.peek()
            if t.val == "(":
                self.eat("(")
                args: list[Any] = []
                if self.peek().val != ")":
                    while True:
                        args.append(self.parse_expr())
                        if not self.match(","):
                            break
                self.eat(")")
                e = ("Call", e, args)
            elif t.val == "[":
                self.eat("[")
                idx = self.parse_expr()
                self.eat("]")
                e = ("Index", e, idx)
            elif t.val == ".":
                self.eat(".")
                prop = self.eat(kind="ID").val
                e = ("Member", e, prop)
            elif t.val in ("++", "--"):
                op = self.eat().val
                e = ("PostUpdate", op, e)
            else:
                break
        return e

    def parse_primary(self) -> Any:
        t = self.peek()
        if t.kind == "NUM":
            self.i += 1
            return ("Num", t.val)
        if t.kind == "STR":
            self.i += 1
            return ("Str", t.val)
        if t.kind == "ID":
            self.i += 1
            if t.val in ("true", "false", "null"):
                return ("Lit", t.val)
            return ("Ident", t.val)
        if t.val == "(":
            self.eat("(")
            e = self.parse_expr()
            self.eat(")")
            return ("Paren", e)
        raise SyntaxError(f"Line {t.line}: unexpected token {t.val!r} ({t.kind})")


# ---------------------------------------------------------------------------
# Coroutine Reachability Analysis & TypeScript Code Generator
# ---------------------------------------------------------------------------

def default_value_ts(tspec: TypeSpec, struct_map: dict[str, StructDecl]) -> str:
    if tspec.dims:
        # Build nested array initializer
        inner = default_value_ts(TypeSpec(base=tspec.base, dims=tspec.dims[1:]), struct_map)
        dim_expr = emit_expr_static(tspec.dims[0])
        return f"Array.from({{length: ({dim_expr}) + 1}}, () => {inner})"
    b = tspec.base
    if b in ("int", "fixed", "byte"):
        return "0"
    if b == "bool":
        return "false"
    if b in ("string", "text"):
        return '""'
    if b in struct_map:
        return f"create_{safe_ident(b)}()"
    return "null"


def emit_expr_static(node: Any) -> str:
    kind = node[0]
    if kind == "Num":
        return node[1]
    if kind == "Lit":
        return node[1]
    if kind == "Str":
        return node[1]
    if kind == "Ident":
        return safe_ident(node[1])
    if kind == "Paren":
        return f"({emit_expr_static(node[1])})"
    if kind == "Bin":
        return f"({emit_expr_static(node[2])} {node[1]} {emit_expr_static(node[3])})"
    return "0"


class Emitter:
    def __init__(
        self,
        mission_id: str,
        structs: list[StructDecl],
        globals_: list[VarDecl],
        funcs: list[FuncDecl],
    ) -> None:
        self.mission_id = mission_id
        self.structs = structs
        self.struct_map = {s.name: s for s in structs}
        self.globals_ = globals_
        self.global_names = {g.name for g in globals_}
        # Deduplicate forward prototypes; keep implementations
        self.funcs: list[FuncDecl] = [f for f in funcs if f.body is not None]
        self.local_funcs = {f.name for f in self.funcs}
        self.yielding_funcs: set[str] = set()
        self.trigger_funcs: set[str] = set()
        self.guard_id = 0
        self._analyze_coroutines()

    def _collect_calls(self, node: Any, out: list[tuple[str, list[Any]]]) -> None:
        if node is None:
            return
        if isinstance(node, list):
            for x in node:
                self._collect_calls(x, out)
            return
        if isinstance(node, VarDecl):
            self._collect_calls(node.init, out)
            return
        if not isinstance(node, tuple):
            return
        k = node[0]
        if k == "Call":
            callee, args = node[1], node[2]
            if isinstance(callee, tuple) and callee[0] == "Ident":
                out.append((callee[1], args))
                # Register TriggerCreate("funcName") targets as trigger coroutines
                if callee[1] == "TriggerCreate" and args and isinstance(args[0], tuple) and args[0][0] == "Str":
                    self.trigger_funcs.add(args[0][1].strip('"'))
            self._collect_calls(callee, out)
            self._collect_calls(args, out)
            return
        for item in node[1:]:
            self._collect_calls(item, out)

    def _is_blocking_call(self, fn_name: str, args: list[Any] | tuple[Any, ...]) -> bool:
        if fn_name in YIELDING_EXTERNALS or fn_name in self.yielding_funcs:
            return True
        if fn_name == "TriggerExecute" and len(args) >= 3:
            # 3rd arg is wait: bool. Yield if literally true or non-false expr.
            a2 = args[2]
            if isinstance(a2, tuple) and a2 == ("Lit", "false"):
                return False
            return True
        return False

    def _analyze_coroutines(self) -> None:
        call_map: dict[str, list[tuple[str, list[Any]]]] = {}
        for f in self.funcs:
            calls: list[tuple[str, list[Any]]] = []
            self._collect_calls(f.body, calls)
            call_map[f.name] = calls
        # All trigger entry functions are uniformly generators so runtime can `yield*` any trigger
        self.yielding_funcs.update(self.trigger_funcs)
        # Fixed-point propagation
        changed = True
        while changed:
            changed = False
            for f in self.funcs:
                if f.name in self.yielding_funcs:
                    continue
                for cname, args in call_map[f.name]:
                    if self._is_blocking_call(cname, args):
                        self.yielding_funcs.add(f.name)
                        changed = True
                        break

    def _resolve_ident(self, name: str, locals_: set[str]) -> str:
        if name in locals_:
            return safe_ident(name)
        if name in self.global_names:
            return safe_ident(name)
        if name in self.local_funcs:
            return safe_ident(name)
        # External constant or global (e.g. c_playerAny, libCamp_gv_*)
        return f"rt.C.{name}"

    def _emit_expr(self, node: Any, locals_: set[str], in_gen: bool) -> str:
        k = node[0]
        if k == "Num":
            return node[1]
        if k == "Str":
            return node[1]
        if k == "Lit":
            return node[1]
        if k == "Ident":
            return self._resolve_ident(node[1], locals_)
        if k == "Paren":
            return f"({self._emit_expr(node[1], locals_, in_gen)})"
        if k == "Unary":
            op, arg = node[1], self._emit_expr(node[2], locals_, in_gen)
            return f"({op}{arg})"
        if k == "PostUpdate":
            return f"({self._emit_expr(node[2], locals_, in_gen)}{node[1]})"
        if k == "Bin":
            op, l, r = node[1], self._emit_expr(node[2], locals_, in_gen), self._emit_expr(node[3], locals_, in_gen)
            if op == "==":
                return f"rt.eq({l}, {r})"
            if op == "!=":
                return f"(!rt.eq({l}, {r}))"
            return f"({l} {op} {r})"
        if k == "Ternary":
            c = self._emit_expr(node[1], locals_, in_gen)
            t_e = self._emit_expr(node[2], locals_, in_gen)
            f_e = self._emit_expr(node[3], locals_, in_gen)
            return f"({c} ? {t_e} : {f_e})"
        if k == "Assign":
            op, l, r = node[1], self._emit_expr(node[2], locals_, in_gen), self._emit_expr(node[3], locals_, in_gen)
            return f"({l} {op} {r})"
        if k == "Index":
            arr = self._emit_expr(node[1], locals_, in_gen)
            idx = self._emit_expr(node[2], locals_, in_gen)
            return f"{arr}[{idx}]"
        if k == "Member":
            obj = self._emit_expr(node[1], locals_, in_gen)
            return f"{obj}.{safe_ident(node[2])}"
        if k == "Call":
            callee, args = node[1], node[2]
            arg_s = ", ".join(self._emit_expr(a, locals_, in_gen) for a in args)
            if isinstance(callee, tuple) and callee[0] == "Ident":
                fn = callee[1]
                blocking = self._is_blocking_call(fn, tuple(args))
                if fn in self.local_funcs:
                    call = f"{safe_ident(fn)}({arg_s})"
                    return f"(yield* {call})" if (in_gen and fn in self.yielding_funcs) else call
                # External SC2 native / library call
                if fn == "TriggerExecute" and in_gen and blocking:
                    return f"(yield* rt.TriggerExecuteWait({arg_s}))"
                call = f"rt.call({fn!r}, [{arg_s}])" if False else f"rt.fn.{fn}({arg_s})"
                if in_gen and blocking:
                    return f"(yield* rt.gen.{fn}({arg_s}))"
                return call
            c_s = self._emit_expr(callee, locals_, in_gen)
            return f"{c_s}({arg_s})"
        raise ValueError(f"Unknown expr AST: {node!r}")

    def _emit_stmt(self, node: Any, locals_: set[str], in_gen: bool, indent: int) -> list[str]:
        pad = "  " * indent
        if isinstance(node, VarDecl):
            locals_.add(node.name)
            init = self._emit_expr(node.init, locals_, in_gen) if node.init is not None else default_value_ts(node.tspec, self.struct_map)
            return [f"{pad}let {safe_ident(node.name)}: any = {init};"]
        k = node[0]
        if k == "Empty":
            return []
        if k == "Block":
            out = [f"{pad}{{"]
            for s in node[1]:
                out.extend(self._emit_stmt(s, locals_, in_gen, indent + 1))
            out.append(f"{pad}}}")
            return out
        if k == "If":
            cond = self._emit_expr(node[1], locals_, in_gen)
            out = [f"{pad}if ({cond}) {{"]
            body = node[2][1] if isinstance(node[2], tuple) and node[2][0] == "Block" else [node[2]]
            for s in body:
                out.extend(self._emit_stmt(s, locals_, in_gen, indent + 1))
            if node[3] is not None:
                out.append(f"{pad}}} else {{")
                ebody = node[3][1] if isinstance(node[3], tuple) and node[3][0] == "Block" else [node[3]]
                for s in ebody:
                    out.extend(self._emit_stmt(s, locals_, in_gen, indent + 1))
            out.append(f"{pad}}}")
            return out
        if k == "While":
            cond = self._emit_expr(node[1], locals_, in_gen)
            self.guard_id += 1
            gid = self.guard_id
            out = [f"{pad}let __guard_{gid} = 0;", f"{pad}while ({cond}) {{", f"{pad}  if (++__guard_{gid} > 50000) break;"]
            body = node[2][1] if isinstance(node[2], tuple) and node[2][0] == "Block" else [node[2]]
            for s in body:
                out.extend(self._emit_stmt(s, locals_, in_gen, indent + 1))
            out.append(f"{pad}}}")
            return out
        if k == "DoWhile":
            cond = self._emit_expr(node[2], locals_, in_gen)
            out = [f"{pad}do {{"]
            body = node[1][1] if isinstance(node[1], tuple) and node[1][0] == "Block" else [node[1]]
            for s in body:
                out.extend(self._emit_stmt(s, locals_, in_gen, indent + 1))
            out.append(f"{pad}}} while ({cond});")
            return out
        if k == "For":
            init_s = self._emit_expr(node[1], locals_, in_gen) if node[1] is not None else ""
            cond_s = self._emit_expr(node[2], locals_, in_gen) if node[2] is not None else ""
            step_s = self._emit_expr(node[3], locals_, in_gen) if node[3] is not None else ""
            out = [f"{pad}for ({init_s}; {cond_s}; {step_s}) {{"]
            body = node[4][1] if isinstance(node[4], tuple) and node[4][0] == "Block" else [node[4]]
            for s in body:
                out.extend(self._emit_stmt(s, locals_, in_gen, indent + 1))
            out.append(f"{pad}}}")
            return out
        if k == "Return":
            if node[1] is None:
                return [f"{pad}return;"]
            return [f"{pad}return {self._emit_expr(node[1], locals_, in_gen)};"]
        if k == "Break":
            return [f"{pad}break;"]
        if k == "Continue":
            return [f"{pad}continue;"]
        if k == "ExprStmt":
            return [f"{pad}{self._emit_expr(node[1], locals_, in_gen)};"]
        raise ValueError(f"Unknown stmt AST: {node!r}")

    def emit(self) -> str:
        lines: list[str] = [
            f"// PLACEHOLDER_SC2: Auto-transpiled from StarCraft II {self.mission_id} MapScript.galaxy",
            "// Pure deterministic 20 Hz TypeScript coroutine module. Do not edit by hand.",
            "// eslint-disable @typescript-eslint/no-explicit-any",
            "import type { GalaxyMissionModule, GalaxyRuntimeHost } from '../galaxy-host.ts'",
            "",
            "export const missionScript: GalaxyMissionModule = {",
            f"  id: {self.mission_id!r},",
            "  mount(rt: GalaxyRuntimeHost) {",
        ]

        # Struct constructors
        for st in self.structs:
            fields_s = ", ".join(
                f"{safe_ident(f.name)}: {default_value_ts(f.tspec, self.struct_map)}"
                for f in st.fields
            )
            lines.append(f"    function create_{safe_ident(st.name)}(): any {{ return {{ {fields_s} }} }}")

        # Global variables
        for g in self.globals_:
            init = self._emit_expr(g.init, set(), False) if g.init is not None else default_value_ts(g.tspec, self.struct_map)
            lines.append(f"    let {safe_ident(g.name)}: any = {init};")

        lines.append("")

        # Functions
        for f in self.funcs:
            in_gen = f.name in self.yielding_funcs
            locals_ = {pname for _, pname in f.params}
            p_sig = ", ".join(f"{safe_ident(pname)}: any" for _, pname in f.params)
            if in_gen:
                lines.append(f"    function* {safe_ident(f.name)}({p_sig}): Generator<any, any, any> {{")
            else:
                lines.append(f"    function {safe_ident(f.name)}({p_sig}): any {{")
            for stmt in f.body or []:
                lines.extend(self._emit_stmt(stmt, locals_, in_gen, 3))
            lines.append("    }")

        # Trigger registry table
        lines.append("")
        lines.append("    const triggerHandlers: Record<string, (testConds: boolean, runActions: boolean) => Generator<any, any, any>> = {")
        for tf in sorted(self.trigger_funcs):
            if tf in self.local_funcs:
                lines.append(f"      {tf!r}: {safe_ident(tf)},")
        lines.append("    }")
        lines.append("    rt.registerHandlers(triggerHandlers)")
        lines.append("    return {")
        lines.append("      initMap() { InitMap() },")
        lines.append("    }")
        lines.append("  },")
        lines.append("}")
        lines.append("")
        return "\n".join(lines)


def transpile_galaxy_file(src_path: Path, out_path: Path, mission_id: str) -> dict[str, int]:
    src = src_path.read_text(encoding="utf-8", errors="replace")
    tokens = tokenize(src)
    parser = Parser(tokens)
    structs, globals_, funcs = parser.parse_program()
    emitter = Emitter(mission_id, structs, globals_, funcs)
    ts_code = emitter.emit()
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(ts_code, encoding="utf-8")
    return {
        "globals": len(globals_),
        "functions": len(emitter.funcs),
        "coroutines": len(emitter.yielding_funcs),
        "triggers": len(emitter.trigger_funcs),
        "output_lines": len(ts_code.splitlines()),
    }


def main() -> None:
    ap = argparse.ArgumentParser(description="Transpile SC2 MapScript.galaxy to pure TS 20Hz coroutines")
    ap.add_argument("galaxy_path", type=Path)
    ap.add_argument("output_ts", type=Path)
    ap.add_argument("--mission", required=True)
    args = ap.parse_args()
    stats = transpile_galaxy_file(args.galaxy_path, args.output_ts, args.mission)
    print(f"Transpiled {args.mission}: {stats}")


if __name__ == "__main__":
    main()
