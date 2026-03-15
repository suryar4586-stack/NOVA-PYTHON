import { useState, useCallback, useEffect, useMemo, useRef } from "react";
import Header      from "./components/Header.jsx";
import EditorPane  from "./components/EditorPane.jsx";
import RightPanel  from "./components/RightPanel.jsx";
import StatusBar   from "./components/StatusBar.jsx";
import ModelPicker from "./components/ModelPicker.jsx";
import { useDebounce }       from "./hooks/useDebounce.js";
import { useStaticAnalysis } from "./hooks/useStaticAnalysis.js";
import { useLiveValidation } from "./hooks/useLiveValidation.js";
import { useAIAnalysis }     from "./hooks/useAIAnalysis.js";
import { usePyodide }        from "./hooks/usePyodide.js";

const DEFAULT_CODE = `# Online Python compiler (interpreter) to run Python online.
# Write Python 3 code in this online editor and run it.
`;

function detectLanguageFromName(name = "") {
  const ext = name.toLowerCase().split(".").pop();
  if (ext === "py") return "python";
  if (ext === "js") return "javascript";
  if (ext === "json") return "json";
  if (ext === "html") return "html";
  if (ext === "css") return "css";
  if (ext === "txt") return "plaintext";
  return "python";
}

function decodePromptText(text = "") {
  return text
    .replace(/\\n/g, "\n")
    .replace(/\\t/g, "\t")
    .replace(/\\"/g, "\"")
    .replace(/\\'/g, "'");
}

function extractInputPromptTemplate(code = "") {
  const matches = [...code.matchAll(/\binput\s*\(([\s\S]*?)\)/g)];
  if (matches.length === 0) return "";

  return matches.map((m, i) => {
    const args = (m[1] || "").trim();
    const q = args.match(/^(?:[rRuUbBfF]{0,2})\s*(['"])([\s\S]*?)\1/);
    const prompt = q ? decodePromptText(q[2] || "") : `Input ${i + 1}: `;
    if (!prompt) return `Input ${i + 1}: `;
    return /:\s*$/.test(prompt) ? prompt : `${prompt} `;
  }).join("\n");
}

function extractInputValue(prompt = "", raw = "") {
  const normalizePromptLabel = (s) => String(s ?? "")
    .toLowerCase()
    .replace(/\{[^}]*\}/g, "")
    .replace(/\d+/g, "")
    .replace(/[^a-z]+/g, " ")
    .trim();
  const text = String(raw ?? "");
  const p = String(prompt ?? "").trim();
  if (!p) return text.trim();
  if (text.startsWith(p)) return text.slice(p.length).trim();
  const colon = text.indexOf(":");
  if (colon >= 0) {
    const left = text.slice(0, colon).trim().toLowerCase();
    const right = text.slice(colon + 1).trim();
    const pLow = p.replace(/:\s*$/, "").trim().toLowerCase();
    if (pLow && (pLow === left || left.includes(pLow))) return right;
    const leftNorm = normalizePromptLabel(left);
    const pNorm = normalizePromptLabel(pLow);
    if (pNorm && leftNorm && pNorm === leftNorm) return right;
  }
  return text.trim();
}

function hasMissingStdinValues(stdinPromptTemplate = "", stdinValue = "") {
  const prompts = String(stdinPromptTemplate || "").replace(/\r/g, "").split("\n").filter((line) => line.length > 0);
  if (prompts.length === 0) return false;
  const lines = String(stdinValue || "").replace(/\r/g, "").split("\n");
  for (let i = 0; i < prompts.length; i += 1) {
    const value = extractInputValue(prompts[i], lines[i] ?? "");
    if (!value) return true;
  }
  return false;
}

function applyLineFixes(sourceCode, lineFixes = []) {
  const lines = sourceCode.split("\n");
  const normalizeBlock = (text) => String(text ?? "").replace(/\r/g, "").trimEnd();
  const sorted = [...lineFixes]
    .filter((f) => Number.isInteger(f?.startLine) && Number.isInteger(f?.endLine))
    .sort((a, b) => b.startLine - a.startLine);

  const changed = [];
  const rejected = [];
  for (const fix of sorted) {
    const start = Math.max(1, fix.startLine);
    const end = Math.max(start, fix.endLine);
    const startIdx = start - 1;
    const deleteCount = end - start + 1;
    const currentBlock = lines.slice(startIdx, startIdx + deleteCount).join("\n");
    const expectedOld = String(fix.oldCode ?? "");
    const oldMatchesExactly = expectedOld === currentBlock;
    const oldMatchesTrimmed = normalizeBlock(expectedOld) === normalizeBlock(currentBlock);
    if (expectedOld && !oldMatchesExactly && !oldMatchesTrimmed) {
      rejected.push(start);
      continue;
    }
    const nextRaw = String(fix.newCode ?? "");
    const nextLines = nextRaw.length > 0 ? nextRaw.split("\n") : [];
    lines.splice(startIdx, deleteCount, ...nextLines);
    for (let i = 0; i < nextLines.length; i += 1) changed.push(start + i);
  }

  return {
    code: lines.join("\n"),
    changedLines: [...new Set(changed)].sort((a, b) => a - b),
    rejectedLines: [...new Set(rejected)].sort((a, b) => a - b),
  };
}

function normalizeLineFixes(rawFixes = []) {
  return rawFixes
    .map((fix) => {
      const startLineRaw = fix?.startLine ?? fix?.start_line ?? fix?.line;
      const endLineRaw = fix?.endLine ?? fix?.end_line ?? fix?.line;
      const startLine = Number.parseInt(startLineRaw, 10);
      const endLine = Number.parseInt(endLineRaw, 10);
      return {
        startLine,
        endLine,
        oldCode: typeof fix?.oldCode === "string" ? fix.oldCode
          : typeof fix?.old_code === "string" ? fix.old_code
          : "",
        newCode: typeof fix?.newCode === "string" ? fix.newCode
          : typeof fix?.new_code === "string" ? fix.new_code
          : "",
      };
    })
    .filter((fix) => Number.isInteger(fix.startLine) && Number.isInteger(fix.endLine) && fix.startLine > 0 && fix.endLine >= fix.startLine);
}

export default function App() {
  const [code,           setCode]           = useState(DEFAULT_CODE);
  const [currentFileName,setCurrentFileName]= useState("main.py");
  const [editorLanguage, setEditorLanguage] = useState("python");
  const [lastLoadedCode, setLastLoadedCode] = useState(DEFAULT_CODE);
  const [stdinValue,     setStdinValue]     = useState("");
  const [modifiedLines,  setModifiedLines]  = useState([]);
  const [fixStatus,      setFixStatus]      = useState("");
  const [cursorLine,     setCursorLine]     = useState(1);
  const [runtimeError,   setRuntimeError]   = useState(null);
  const [selectedModel,  setSelectedModel]  = useState("deepseek/deepseek-r1-0528");
  const [showModelPicker,setShowModelPicker]= useState(false);
  const [rightTab,       setRightTab]       = useState("output");
  const fileInputRef = useRef(null);
  const lastAutoStdinRef = useRef("");

  const debouncedCode = useDebounce(code, 550);
  const hasInputCalls = useMemo(() => /\binput\s*\(/.test(code), [code]);
  const stdinPromptTemplate = useMemo(() => extractInputPromptTemplate(code), [code]);

  useEffect(() => {
    if (!hasInputCalls || !stdinPromptTemplate) return;
    setStdinValue((prev) => {
      const shouldAutofill = !prev.trim() || prev === lastAutoStdinRef.current;
      if (!shouldAutofill) return prev;
      lastAutoStdinRef.current = stdinPromptTemplate;
      return stdinPromptTemplate;
    });
  }, [hasInputCalls, stdinPromptTemplate]);

  // Tier-1: instant in-browser validation
  const { liveMarkers, liveErrorCount, lineErrors } = useLiveValidation(code);

  // Tier-2: server-side Python AST
  const { staticMarkers, isAnalyzing } = useStaticAnalysis(debouncedCode);
  const markers = useMemo(() => [...liveMarkers, ...staticMarkers], [liveMarkers, staticMarkers]);

  // AI via OpenRouter SSE
  const { aiResult, aiStatus, isStreaming, streamText, reasoningText, triggerAI, clearAI } =
    useAIAnalysis({ selectedModel });

  // Pyodide in-browser execution
  const { output, isRunning, pyodideReady, runCode, clearOutput } = usePyodide({
    onRuntimeError: (err) => setRuntimeError(err),
    onSuccess:      ()    => setRuntimeError(null),
  });

  // Auto-switch to AI tab on stream start
  useEffect(() => { if (isStreaming) setRightTab("ai"); }, [isStreaming]);

  // Global keyboard shortcuts
  useEffect(() => {
    const h = (e) => {
      if ((e.ctrlKey || e.metaKey) && e.shiftKey && e.key === "a") {
        e.preventDefault(); handleAIAnalyze();
      }
      if ((e.ctrlKey || e.metaKey) && e.key === "Enter") {
        e.preventDefault(); handleRun();
      }
    };
    window.addEventListener("keydown", h);
    return () => window.removeEventListener("keydown", h);
  });

  const handleCodeChange   = useCallback((v) => {
    const next = v || "";
    setCode(next);
    setRuntimeError(null);
    setModifiedLines([]);
    setFixStatus("");
    if (!next.trim()) {
      clearOutput();
      setStdinValue("");
      lastAutoStdinRef.current = "";
    }
  }, [clearOutput]);
  const handleOpenFileClick = useCallback(() => {
    const hasUnsaved = code !== lastLoadedCode;
    if (hasUnsaved) {
      const ok = window.confirm("You have unsaved changes. Do you want to replace the current code?");
      if (!ok) return;
    }
    fileInputRef.current?.click();
  }, [code, lastLoadedCode]);
  const handleFilePicked = useCallback((e) => {
    const file = e.target.files?.[0];
    if (!file) return;

    const reader = new FileReader();
    reader.onload = () => {
      const content = typeof reader.result === "string" ? reader.result : "";
      setCode(content);
      setCurrentFileName(file.name);
      setEditorLanguage(detectLanguageFromName(file.name));
      setLastLoadedCode(content);
      setModifiedLines([]);
      setFixStatus("");
      setRuntimeError(null);
    };
    reader.onerror = () => {
      setFixStatus("Failed to open file.");
    };
    reader.readAsText(file);
    e.target.value = "";
  }, []);
  const handleSaveFile = useCallback(async () => {
    const safeName = (currentFileName || "main.py").trim() || "main.py";
    const ext = safeName.includes(".") ? safeName.split(".").pop().toLowerCase() : "py";
    const mimeByExt = {
      py: "text/x-python",
      txt: "text/plain",
      json: "application/json",
      html: "text/html",
      css: "text/css",
      js: "text/javascript",
    };

    if (!window.showSaveFilePicker) {
      setFixStatus("Save dialog is not supported in this browser. Use Chrome/Edge.");
      return;
    }

    try {
      const handle = await window.showSaveFilePicker({
        suggestedName: safeName,
        types: [{
          description: "Code Files",
          accept: {
            [mimeByExt[ext] || "text/plain"]: [".py", ".txt", ".json", ".html", ".css", ".js"],
          },
        }],
      });
      const writable = await handle.createWritable();
      await writable.write(code);
      await writable.close();
      setCurrentFileName(handle.name || safeName);
      setLastLoadedCode(code);
      setFixStatus(`Saved ${handle.name || safeName}`);
    } catch (err) {
      if (err?.name === "AbortError") return;
      setFixStatus("Failed to save file.");
    }
  }, [code, currentFileName]);
  const handleAIAnalyze    = useCallback(() => {
    setRightTab("ai");
    triggerAI({ code, markers, cursorLine, runtimeError, fixAll: true });
  }, [code, markers, cursorLine, runtimeError, triggerAI]);
  const handleRun          = useCallback(() => {
    if (hasInputCalls && hasMissingStdinValues(stdinPromptTemplate, stdinValue)) {
      setRightTab("output");
      window.alert("Please enter all required STDIN values before running.");
      return;
    }
    clearOutput();
    setRightTab("output");
    runCode(code, stdinValue);
  }, [code, stdinValue, runCode, clearOutput, hasInputCalls, stdinPromptTemplate]);
  const handleClearOutputPanel = useCallback(() => {
    clearOutput();
    if (hasInputCalls) {
      setStdinValue(stdinPromptTemplate || "");
      lastAutoStdinRef.current = stdinPromptTemplate || "";
      return;
    }
    setStdinValue("");
    lastAutoStdinRef.current = "";
  }, [clearOutput, hasInputCalls, stdinPromptTemplate]);
  const handleApplyFix     = useCallback((result) => {
    const fixes = normalizeLineFixes(Array.isArray(result?.lineFixes) ? result.lineFixes : []);
    if (fixes.length === 0) {
      setFixStatus("No targeted line fix was returned.");
      return;
    }

    const applied = applyLineFixes(code, fixes);
    setCode(applied.code);
    setModifiedLines(applied.changedLines);
    if (applied.changedLines.length > 0) {
      if (applied.changedLines.length === 1) setFixStatus(`Fixed error on line ${applied.changedLines[0]}`);
      else setFixStatus(`Fixed lines ${applied.changedLines[0]}-${applied.changedLines[applied.changedLines.length - 1]}`);
    } else if (applied.rejectedLines.length > 0) {
      setFixStatus(`Patch skipped: editor content changed near line ${applied.rejectedLines[0]}.`);
    } else {
      setFixStatus("Targeted fix applied.");
    }
  }, [code]);
  const handleFixAllErrors = useCallback(async () => {
    setRightTab("ai");
    const result = await triggerAI({ code, markers, cursorLine, runtimeError, fixAll: true });
    if (!result) return;
    const fixes = normalizeLineFixes(Array.isArray(result.lineFixes) ? result.lineFixes : []);

    if (fixes.length > 0) {
      const applied = applyLineFixes(code, fixes);
      setCode(applied.code);
      setModifiedLines(applied.changedLines);
      if (applied.changedLines.length > 0) {
        setFixStatus("All detected errors fixed successfully.");
        return;
      }
      if (applied.rejectedLines.length > 0) {
        setFixStatus(`Patch skipped: editor content changed near line ${applied.rejectedLines[0]}.`);
        return;
      }
    }

    const corrected = typeof result.correctedCode === "string" ? result.correctedCode.trim() : "";
    if (corrected) {
      setCode(corrected);
      setModifiedLines([]);
      setFixStatus("Applied full corrected code from AI.");
      return;
    }

    setFixStatus("No syntax fixes were returned.");
  }, [code, markers, cursorLine, runtimeError, triggerAI]);

  const errCount  = markers.filter(m => m.severity === 8  || m.type === "error").length;
  const warnCount = markers.filter(m => m.severity === 4  || m.type === "warning").length;

  return (
    <div className="flex flex-col h-screen overflow-hidden font-ui"
      style={{ background:"var(--s0)", color:"var(--text)" }}>

      <Header
        onRun={handleRun} onAIAnalyze={handleAIAnalyze}
        onOpenFile={handleOpenFileClick}
        onSaveFile={handleSaveFile}
        onClear={() => { clearOutput(); clearAI(); setStdinValue(""); lastAutoStdinRef.current = ""; }}
        onModelClick={() => setShowModelPicker(p => !p)}
        isRunning={isRunning} isStreaming={isStreaming}
        pyodideReady={pyodideReady} errCount={errCount}
        selectedModel={selectedModel}
      />

      {showModelPicker && (
        <ModelPicker
          selectedModel={selectedModel}
          onSelect={(m) => { setSelectedModel(m); setShowModelPicker(false); }}
          onClose={() => setShowModelPicker(false)}
        />
      )}

      <input
        ref={fileInputRef}
        type="file"
        accept=".py,.txt,.json,.html,.css,.js"
        onChange={handleFilePicked}
        style={{ display: "none" }}
      />

      <div className="flex flex-1 overflow-hidden">
        <EditorPane
          code={code} markers={markers}
          fileName={currentFileName}
          language={editorLanguage}
          onChange={handleCodeChange}
          onCursorChange={setCursorLine}
          isAnalyzing={isAnalyzing}
          modifiedLines={modifiedLines}
          liveErrorCount={liveErrorCount}
          lineErrors={lineErrors}
          onRun={handleRun}
          onAIAnalyze={handleAIAnalyze}
        />

        <RightPanel
          activeTab={rightTab} onTabChange={setRightTab}
          output={output} isRunning={isRunning}
          hasInputCalls={hasInputCalls}
          stdinValue={stdinValue}
          stdinPromptTemplate={stdinPromptTemplate}
          onStdinChange={setStdinValue}
          aiResult={aiResult} aiStatus={aiStatus}
          fixStatus={fixStatus}
          isStreaming={isStreaming} streamText={streamText}
          reasoningText={reasoningText}
          onApplyFix={handleApplyFix}
          onFixAllErrors={handleFixAllErrors}
          onClearOutput={handleClearOutputPanel} onClearAI={clearAI}
          errCount={errCount}
        />
      </div>

      <StatusBar
        errCount={errCount} warnCount={warnCount}
        cursorLine={cursorLine} isAnalyzing={isAnalyzing}
        isStreaming={isStreaming} pyodideReady={pyodideReady}
        selectedModel={selectedModel}
      />
    </div>
  );
}

