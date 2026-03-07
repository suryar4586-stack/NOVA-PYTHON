import { useRef, useCallback, useEffect, memo } from "react";
import Editor from "@monaco-editor/react";

// ── Custom Monaco theme ───────────────────────────────────
 
const IC_THEME = {
  base: "vs-dark", inherit: true,
  rules: [
    { token: "comment",         foreground: "2a4060", fontStyle: "italic" },
    { token: "keyword",         foreground: "00e5c8" },
    { token: "keyword.control", foreground: "4af0d8" },
    { token: "string",          foreground: "80d4a0" },
    { token: "string.escape",   foreground: "50e890" },
    { token: "number",          foreground: "f5a623" },
    { token: "type.identifier", foreground: "7ecfff" },
    { token: "identifier",      foreground: "c0d8f0" },
    { token: "delimiter",       foreground: "4a6380" },
    { token: "operator",        foreground: "507090" },
    { token: "function",        foreground: "a0d8ff" },
  ],
  colors: {
    "editor.background"                  : "#0d1117",
    "editor.foreground"                  : "#c0d8f0",
    "editorLineNumber.foreground"         : "#1e3040",
    "editorLineNumber.activeForeground"   : "#3a6080",
    "editor.lineHighlightBackground"      : "#121a24a0",
    "editor.lineHighlightBorder"          : "#00000000",
    "editorCursor.foreground"             : "#00e5c8",
    "editor.selectionBackground"          : "#163040a0",
    "editorIndentGuide.background"        : "#152030",
    "editorIndentGuide.activeBackground"  : "#1e3040",
    "editorGutter.background"             : "#0d1117",
    "editorWidget.background"             : "#121920",
    "editorWidget.border"                 : "#1e2d40",
    "editorSuggestWidget.background"      : "#121920",
    "editorSuggestWidget.border"          : "#1e2d40",
    "editorSuggestWidget.selectedBackground":"#163040",
    "scrollbarSlider.background"          : "#1e2d4060",
    "scrollbarSlider.hoverBackground"     : "#243a5080",
    "minimap.background"                  : "#0d1117",
    "editorError.foreground"              : "#f04040",
    "editorWarning.foreground"            : "#f5a623",
    "editorInfo.foreground"               : "#7ecfff",
  },
};

const OPTIONS = {
  fontSize: 13.5, fontFamily: "'IBM Plex Mono','Fira Code',monospace",
  fontLigatures: true, lineNumbers: "on", renderLineHighlight: "line",
  scrollBeyondLastLine: false, padding: { top: 14, bottom: 14 },
  smoothScrolling: true, cursorBlinking: "smooth",
  cursorSmoothCaretAnimation: "on", tabSize: 4, insertSpaces: true,
  minimap: { enabled: true, scale: 1, renderCharacters: false },
  bracketPairColorization: { enabled: true },
  guides: { indentation: true, bracketPairs: true },
  suggest: { showKeywords: true }, quickSuggestions: true,
  parameterHints: { enabled: true }, automaticLayout: true, glyphMargin: true,
};

// Local hover hints — instant, zero API cost
const HINTS = {
  "SyntaxError"      : "Python found code that breaks its grammar rules. Check for missing colons, unclosed brackets, or wrong indentation.",
  "IndentationError" : "Python uses spaces/tabs to define code blocks. Make sure each block is consistently indented (4 spaces recommended).",
  "== None"          : "Use 'is None' or 'is not None'. Python recommends identity checks for None comparisons.",
  "bare except"      : "A bare 'except:' catches everything — even Ctrl+C signals. Specify the exception: e.g. 'except ValueError:'.",
  "mutable default"  : "List/dict/set defaults are shared across all calls. Use None and initialise inside the function body.",
  "ZeroDivision"     : "This will always raise ZeroDivisionError. Add a guard: 'if denominator != 0:' before dividing.",
};

function getHint(msg) {
  for (const [k, v] of Object.entries(HINTS))
    if (msg.toLowerCase().includes(k.toLowerCase())) return v;
  return null;
}

export default memo(function EditorPane({
  code, markers = [], fileName = "main.py", language = "python", onChange, onCursorChange, isAnalyzing, modifiedLines = [], liveErrorCount = 0, lineErrors = [], onRun, onAIAnalyze,
}) {
  const moRef = useRef(null);
  const edRef = useRef(null);
  const fixDecorRef = useRef([]);

  // Sync markers whenever they change
  useEffect(() => {
    if (!moRef.current || !edRef.current) return;
    const model = edRef.current.getModel();
    if (!model) return;
    moRef.current.editor.setModelMarkers(model, "IC", markers.map(mk => ({
      severity       : mk.severity        || (mk.type === "error" ? 8 : 4),
      startLineNumber: mk.startLineNumber || mk.line || 1,
      startColumn    : mk.startColumn     || (mk.col || 0) + 1,
      endLineNumber  : mk.endLineNumber   || mk.line || 1,
      endColumn      : mk.endColumn       || 999,
      message        : mk.message || "",
      source         : mk.source  || "IntelliCode",
    })));
  }, [markers]);

  useEffect(() => {
    if (!moRef.current || !edRef.current) return;
    const monaco = moRef.current;
    const editor = edRef.current;

    const nextDecorations = modifiedLines.map((line) => ({
      range: new monaco.Range(line, 1, line, 1),
      options: { isWholeLine: true, className: "ic-fixed-line" },
    }));

    fixDecorRef.current = editor.deltaDecorations(fixDecorRef.current, nextDecorations);
    if (modifiedLines.length > 0) editor.revealLineInCenter(modifiedLines[0]);
  }, [modifiedLines]);

  const handleMount = useCallback((editor, monaco) => {
    edRef.current = editor;
    moRef.current = monaco;
    monaco.editor.defineTheme("ic-dark", IC_THEME);
    monaco.editor.setTheme("ic-dark");

    // Keyboard shortcuts
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyCode.Enter, onRun);
    editor.addCommand(monaco.KeyMod.CtrlCmd | monaco.KeyMod.Shift | monaco.KeyCode.KeyA, onAIAnalyze);

    editor.onDidChangeCursorPosition(e => onCursorChange?.(e.position.lineNumber));

    // Hover provider — synchronous local lookup
    monaco.languages.registerHoverProvider("python", {
      provideHover(model, pos) {
        const all = monaco.editor.getModelMarkers({ resource: model.uri });
        const hit = all.find(m =>
          pos.lineNumber >= m.startLineNumber && pos.lineNumber <= m.endLineNumber &&
          pos.column     >= m.startColumn     && pos.column     <= m.endColumn
        );
        if (!hit) return null;
        const hint = getHint(hit.message);
        const contents = [
          { value: `**${hit.source || "IC"}** — ${hit.message}` },
          ...(hint ? [{ value: `💡 ${hint}` }] : []),
          { value: `_Press \`Ctrl+Shift+A\` for deep AI analysis_` },
        ];
        return { contents };
      },
    });
  }, [onRun, onAIAnalyze, onCursorChange]);

  return (
    <div className="flex flex-col flex-1 overflow-hidden"
      style={{ borderRight:"1px solid var(--sb)" }}>

      {/* Pane header */}
      <div className="flex items-center justify-between px-4 py-1.5 flex-shrink-0"
        style={{ background:"var(--s2)", borderBottom:"1px solid var(--sb)" }}>
        <div className="flex items-center gap-2">
          <span className="text-xs font-code tracking-widest" style={{ color:"var(--ghost)" }}>EDITOR</span>
          <span className="flex items-center gap-1.5 text-xs font-code px-2 py-0.5 rounded"
            style={{ background:"rgba(126,207,255,.08)", border:"1px solid rgba(126,207,255,.2)", color:"var(--ice)" }}>
            {isAnalyzing && (
              <svg className="animate-spin" width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.5">
                <circle cx="12" cy="12" r="10" strokeOpacity=".2"/>
                <path d="M12 2a10 10 0 0 1 10 10" strokeLinecap="round"/>
              </svg>
            )}
            VALIDATING • Errors: {liveErrorCount}
          </span>
        </div>
        <div className="flex items-center gap-1.5 px-2.5 py-1 text-xs font-code"
          style={{ background:"var(--s1)", border:"1px solid var(--sb)", borderBottom:"none", borderRadius:"4px 4px 0 0", color:"var(--ghost)" }}>
          <span className="w-2 h-2 rounded-full" style={{ background:"var(--amber)" }}/>
          {fileName}
        </div>
      </div>

      {lineErrors.length > 0 && (
        <div className="px-4 py-2 space-y-1 text-xs font-code flex-shrink-0"
          style={{ background:"rgba(240,64,64,.06)", borderBottom:"1px solid rgba(240,64,64,.25)", color:"var(--crimson)" }}>
          {lineErrors.slice(0, 3).map((err) => (
            <div key={`${err.line}-${err.message}`}>Line {err.line} → {err.message}</div>
          ))}
          {lineErrors.length > 3 && (
            <div style={{ color:"var(--ghost)" }}>+{lineErrors.length - 3} more line errors</div>
          )}
        </div>
      )}

      {/* Monaco */}
      <div className="flex-1 overflow-hidden">
        <Editor
          height="100%" language={language} value={code}
          theme="ic-dark" options={OPTIONS}
          onChange={onChange} onMount={handleMount}
          loading={
            <div className="flex items-center justify-center h-full gap-2 text-xs font-code"
              style={{ color:"var(--ghost)", background:"var(--s1)" }}>
              <svg className="animate-spin" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2">
                <circle cx="12" cy="12" r="10" strokeOpacity=".2"/>
                <path d="M12 2a10 10 0 0 1 10 10" strokeLinecap="round"/>
              </svg>
              LOADING EDITOR…
            </div>
          }
        />
      </div>
    </div>
  );
});
