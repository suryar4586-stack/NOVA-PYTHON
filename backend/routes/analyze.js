// routes/analyze.js
// ─────────────────────────────────────────────────────────────
//  POST /api/analyze
//  Runs a lightweight Python AST syntax check on the submitted
//  code using Python's built-in `ast` module via a child process.
//  Returns structured error/warning list.
// ─────────────────────────────────────────────────────────────

const express    = require("express");
const rateLimit  = require("express-rate-limit");
const { spawnSync } = require("child_process");
const { validateCodePayload } = require("../middleware/validation");

const router = express.Router();

// Per-route stricter rate limit for analysis
const analyzeLimiter = rateLimit({
  windowMs : parseInt(process.env.ANALYZE_RATE_LIMIT_WINDOW_MS) || 60_000,
  max      : parseInt(process.env.ANALYZE_RATE_LIMIT_MAX)        || 60,
  message  : { error: "Analysis rate limit exceeded. Please wait a moment." },
  keyGenerator: (req) => req.ip,
});

router.post("/", analyzeLimiter, validateCodePayload, (req, res) => {
  const { code } = req.body;

  // ── Python inline script that checks syntax via ast.parse ──
  // We pass code via stdin to avoid shell-injection risk.
  const pyScript = `
import sys, ast, json, traceback

code = sys.stdin.read()
results = []

try:
    tree = ast.parse(code)
    # Walk AST for common logical warnings
    for node in ast.walk(tree):
        # Warn on bare except
        if isinstance(node, ast.ExceptHandler) and node.type is None:
            results.append({
                "type"    : "warning",
                "line"    : node.lineno,
                "col"     : node.col_offset,
                "message" : "Bare 'except:' catches all exceptions including system exits. Specify the exception type.",
                "source"  : "static"
            })
        # Warn on mutable default argument
        if isinstance(node, (ast.FunctionDef, ast.AsyncFunctionDef)):
            for default in node.args.defaults:
                if isinstance(default, (ast.List, ast.Dict, ast.Set)):
                    results.append({
                        "type"    : "warning",
                        "line"    : node.lineno,
                        "col"     : node.col_offset,
                        "message" : f"Function '{node.name}' uses a mutable default argument. This is a common Python gotcha — use None and set inside the function.",
                        "source"  : "static"
                    })
        # Warn on == None instead of is None
        if isinstance(node, ast.Compare):
            for op, comp in zip(node.ops, node.comparators):
                if isinstance(op, (ast.Eq, ast.NotEq)) and isinstance(comp, ast.Constant) and comp.value is None:
                    results.append({
                        "type"    : "warning",
                        "line"    : node.lineno,
                        "col"     : node.col_offset,
                        "message" : "Use 'is None' or 'is not None' instead of '== None' or '!= None'.",
                        "source"  : "static"
                    })

except SyntaxError as e:
    results.append({
        "type"    : "error",
        "line"    : e.lineno or 1,
        "col"     : (e.offset or 1) - 1,
        "message" : e.msg,
        "source"  : "syntax",
        "text"    : e.text or ""
    })
except Exception as e:
    results.append({
        "type"    : "error",
        "line"    : 1,
        "col"     : 0,
        "message" : str(e),
        "source"  : "syntax"
    })

print(json.dumps(results))
`;

  try {
    const result = spawnSync("python3", ["-c", pyScript], {
      input  : code,
      timeout: 5000,        // 5s hard timeout
      encoding: "utf-8",
      maxBuffer: 512 * 1024,
    });

    if (result.error) {
      // Python not available — return empty (frontend parser covers this)
      return res.json({ markers: [], serverAvailable: false });
    }

    const output = (result.stdout || "").trim();
    let markers  = [];

    if (output) {
      try {
        markers = JSON.parse(output);
      } catch {
        markers = [];
      }
    }

    return res.json({ markers, serverAvailable: true });

  } catch (err) {
    console.error("[analyze] Error:", err.message);
    return res.status(500).json({ error: "Analysis service error", markers: [] });
  }
});

module.exports = router;
