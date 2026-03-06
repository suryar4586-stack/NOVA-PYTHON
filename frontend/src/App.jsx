import { useState, useCallback, useEffect } from "react";
import Header      from "./components/Header.jsx";
import EditorPane  from "./components/EditorPane.jsx";
import RightPanel  from "./components/RightPanel.jsx";
import StatusBar   from "./components/StatusBar.jsx";
import ModelPicker from "./components/ModelPicker.jsx";
import { useDebounce }       from "./hooks/useDebounce.js";
import { useStaticAnalysis } from "./hooks/useStaticAnalysis.js";
import { useAIAnalysis }     from "./hooks/useAIAnalysis.js";
import { usePyodide }        from "./hooks/usePyodide.js";

const DEFAULT_CODE = `# IntelliCode — AI Python Compiler
# Powered by DeepSeek R1  ·  Real-time validation  ·  Pyodide execution
#
# Try:  Ctrl+Enter  to run    |    Ctrl+Shift+A  to analyse with AI

def fibonacci(n, memo={}):
    """Return the nth Fibonacci number (with memoisation)."""
    if n in memo:
        return memo[n]
    if n <= 1:
        return n
    memo[n] = fibonacci(n - 1, memo) + fibonacci(n - 2, memo)
    return memo[n]


def print_sequence(limit):
    print(f"Fibonacci sequence up to F({limit}):")
    for i in range(limit + 1):
        value = fibonacci(i)
        bar   = "█" * (value % 40)   # visual bar capped at 40 chars
        print(f"  F({i:>2}) = {value:>6}  {bar}")


print_sequence(15)
`;

export default function App() {
  const [code,           setCode]           = useState(DEFAULT_CODE);
  const [markers,        setMarkers]        = useState([]);
  const [cursorLine,     setCursorLine]     = useState(1);
  const [runtimeError,   setRuntimeError]   = useState(null);
  const [selectedModel,  setSelectedModel]  = useState("deepseek/deepseek-r1-0528");
  const [showModelPicker,setShowModelPicker]= useState(false);
  const [rightTab,       setRightTab]       = useState("output");

  const debouncedCode = useDebounce(code, 550);

  // Tier-2: server-side Python AST
  const { staticMarkers, isAnalyzing } = useStaticAnalysis(debouncedCode);
  useEffect(() => setMarkers(staticMarkers), [staticMarkers]);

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

  const handleCodeChange   = useCallback((v) => { setCode(v || ""); setRuntimeError(null); }, []);
  const handleAIAnalyze    = useCallback(() => {
    setRightTab("ai");
    triggerAI({ code, markers, cursorLine, runtimeError });
  }, [code, markers, cursorLine, runtimeError, triggerAI]);
  const handleRun          = useCallback(() => { clearOutput(); setRightTab("output"); runCode(code); }, [code, runCode, clearOutput]);
  const handleApplyFix     = useCallback((fixed) => { if (fixed && fixed !== "No correction needed.") setCode(fixed); }, []);

  const errCount  = markers.filter(m => m.severity === 8  || m.type === "error").length;
  const warnCount = markers.filter(m => m.severity === 4  || m.type === "warning").length;

  return (
    <div className="flex flex-col h-screen overflow-hidden font-ui"
      style={{ background:"var(--s0)", color:"var(--text)" }}>

      <Header
        onRun={handleRun} onAIAnalyze={handleAIAnalyze}
        onClear={() => { clearOutput(); clearAI(); }}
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

      <div className="flex flex-1 overflow-hidden">
        <EditorPane
          code={code} markers={markers}
          onChange={handleCodeChange}
          onCursorChange={setCursorLine}
          isAnalyzing={isAnalyzing}
          onRun={handleRun}
          onAIAnalyze={handleAIAnalyze}
        />

        <RightPanel
          activeTab={rightTab} onTabChange={setRightTab}
          output={output} isRunning={isRunning}
          aiResult={aiResult} aiStatus={aiStatus}
          isStreaming={isStreaming} streamText={streamText}
          reasoningText={reasoningText}
          onApplyFix={handleApplyFix}
          onClearOutput={clearOutput} onClearAI={clearAI}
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
