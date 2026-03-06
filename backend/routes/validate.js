"use strict";
const express       = require("express");
const { spawnSync } = require("child_process");
const { validateLimiter }  = require("../middleware/rateLimiter");
const { validateCodeBody } = require("../middleware/bodyValidator");
const router = express.Router();

// Inline Python analysis script — runs via stdin, emits JSON to stdout.
// Uses only stdlib; zero external dependencies needed in the container.
const ANALYSIS_SCRIPT = `
import sys, ast, json

def analyze(src):
    out = []

    # ── TIER 1: syntax via ast.parse ─────────────────────
    try:
        tree = ast.parse(src)
    except SyntaxError as e:
        out.append({
            "type": "error", "source": "syntax",
            "line": e.lineno or 1,
            "col":  max((e.offset or 1) - 1, 0),
            "endLine": getattr(e, "end_lineno", None) or e.lineno or 1,
            "endCol":  getattr(e, "end_offset", None) or 999,
            "message": e.msg,
        })
        return out

    # ── TIER 2: AST-walk pattern checks ──────────────────
    for node in ast.walk(tree):

        # Bare except
        if isinstance(node, ast.ExceptHandler) and node.type is None:
            out.append({"type":"warning","source":"static","line":node.lineno,
                "col":node.col_offset,"endLine":node.lineno,"endCol":999,
                "message":"Bare 'except:' catches everything including KeyboardInterrupt. "
                          "Specify the exception: e.g. 'except ValueError:'."})

        # Mutable default argument
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            for d in node.args.defaults + node.args.kw_defaults:
                if d and isinstance(d, (ast.List, ast.Dict, ast.Set)):
                    out.append({"type":"warning","source":"static","line":node.lineno,
                        "col":node.col_offset,"endLine":node.lineno,"endCol":999,
                        "message":f"'{node.name}' has a mutable default argument "
                                   "(list/dict/set). It is shared across all calls — use None and initialise inside."})

        # == None / != None
        if isinstance(node, ast.Compare):
            for op, comp in zip(node.ops, node.comparators):
                if isinstance(op, (ast.Eq, ast.NotEq)) and isinstance(comp, ast.Constant) and comp.value is None:
                    better = "is" if isinstance(op, ast.Eq) else "is not"
                    out.append({"type":"warning","source":"static","line":node.lineno,
                        "col":node.col_offset,"endLine":node.lineno,"endCol":999,
                        "message":f"Use '{better} None' instead — None comparisons should use identity checks."})

        # Division by literal zero
        if isinstance(node, ast.BinOp) and isinstance(node.op, (ast.Div, ast.FloorDiv, ast.Mod)):
            if isinstance(node.right, ast.Constant) and node.right.value == 0:
                out.append({"type":"error","source":"static","line":node.lineno,
                    "col":node.col_offset,"endLine":node.lineno,"endCol":999,
                    "message":"Division by zero — always raises ZeroDivisionError at runtime."})

        # Empty function body (pass only)
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            if len(node.body) == 1 and isinstance(node.body[0], ast.Pass):
                out.append({"type":"info","source":"static","line":node.lineno,
                    "col":node.col_offset,"endLine":node.lineno,"endCol":999,
                    "message":f"'{node.name}' has an empty body. Remember to implement it."})

    return out

code = sys.stdin.read()
try:
    print(json.dumps(analyze(code)))
except Exception as e:
    print(json.dumps([{"type":"error","source":"internal","line":1,"col":0,
        "endLine":1,"endCol":999,"message":f"Analysis error: {e}"}]))
`;

router.post("/", validateLimiter, validateCodeBody, (req, res) => {
  const { code } = req.body;
  try {
    const result = spawnSync("python3", ["-c", ANALYSIS_SCRIPT], {
      input: code, timeout: 8000, encoding: "utf-8", maxBuffer: 512 * 1024,
    });

    if (result.error) {
      // python3 unavailable — not fatal, Pyodide covers client side
      console.warn("[validate] python3 unavailable:", result.error.message);
      return res.json({ markers: [], serverAvailable: false });
    }

    let markers = [];
    const raw = (result.stdout || "").trim();
    if (raw) {
      try { markers = JSON.parse(raw); if (!Array.isArray(markers)) markers = []; }
      catch { markers = []; }
    }
    return res.json({ markers, serverAvailable: true });
  } catch (err) {
    console.error("[validate]", err.message);
    return res.json({ markers: [], serverAvailable: false });
  }
});

module.exports = router;
