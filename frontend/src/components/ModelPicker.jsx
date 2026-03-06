import { useEffect, useRef } from "react";

const MODELS = [
  { id:"deepseek/deepseek-r1-0528",            label:"DeepSeek R1 0528",    provider:"DeepSeek",  speed:"medium", cost:"$$",  reasoning:true,  badge:"default" },
  { id:"deepseek/deepseek-r1",                 label:"DeepSeek R1",         provider:"DeepSeek",  speed:"slow",   cost:"$$$", reasoning:true  },
  { id:"deepseek/deepseek-chat-v3-0324",       label:"DeepSeek V3 0324",    provider:"DeepSeek",  speed:"fast",   cost:"$"                    },
  { id:"openai/gpt-4o-mini",                   label:"GPT-4o Mini",         provider:"OpenAI",    speed:"fast",   cost:"$"                    },
  { id:"openai/gpt-4o",                        label:"GPT-4o",              provider:"OpenAI",    speed:"medium", cost:"$$$"                  },
  { id:"anthropic/claude-3-haiku",             label:"Claude 3 Haiku",      provider:"Anthropic", speed:"fast",   cost:"$"                    },
  { id:"anthropic/claude-3.5-sonnet",          label:"Claude 3.5 Sonnet",   provider:"Anthropic", speed:"medium", cost:"$$"                   },
  { id:"google/gemini-flash-1.5",              label:"Gemini Flash 1.5",    provider:"Google",    speed:"fast",   cost:"$"                    },
  { id:"mistralai/mistral-7b-instruct",        label:"Mistral 7B",          provider:"Mistral",   speed:"fast",   cost:"$"                    },
];

const PCOLORS  = { DeepSeek:"#00e5c8", OpenAI:"#10a37f", Anthropic:"#c9631f", Google:"#4285f4", Mistral:"#ff7000", Meta:"#0866ff" };
const CCOL     = { "$":"var(--teal)", "$$":"var(--amber)", "$$$":"var(--crimson)" };

export default function ModelPicker({ selectedModel, onSelect, onClose }) {
  const ref = useRef(null);

  useEffect(() => {
    const h = (e) => { if (ref.current && !ref.current.contains(e.target)) onClose(); };
    document.addEventListener("mousedown", h);
    return () => document.removeEventListener("mousedown", h);
  }, [onClose]);

  useEffect(() => {
    const h = (e) => { if (e.key === "Escape") onClose(); };
    document.addEventListener("keydown", h);
    return () => document.removeEventListener("keydown", h);
  }, [onClose]);

  return (
    <div className="relative z-50" ref={ref}>
      <div className="absolute top-0 left-[240px] w-80 rounded-xl shadow-2xl overflow-hidden animate-fade-in"
        style={{ background:"var(--s2)", border:"1px solid var(--s4)", boxShadow:"0 20px 60px rgba(0,0,0,.7)" }}>

        <div className="px-4 py-3 flex items-center justify-between"
          style={{ borderBottom:"1px solid var(--sb)", background:"var(--s3)" }}>
          <div>
            <div className="text-xs font-code font-bold tracking-widest" style={{ color:"var(--teal)" }}>
              SELECT MODEL
            </div>
            <div className="text-xs font-code mt-0.5" style={{ color:"var(--ghost)" }}>
              via{" "}
              <a href="https://openrouter.ai" target="_blank" rel="noopener noreferrer" style={{ color:"var(--ice)" }}>
                openrouter.ai
              </a>
            </div>
          </div>
          <button onClick={onClose} className="text-lg font-code" style={{ color:"var(--ghost)" }}>×</button>
        </div>

        <div className="overflow-y-auto max-h-96">
          {MODELS.map(m => {
            const sel = m.id === selectedModel;
            const pc  = PCOLORS[m.provider] || "var(--ghost)";
            return (
              <button key={m.id} onClick={() => onSelect(m.id)}
                className="w-full flex items-center gap-3 px-4 py-3 text-left transition-colors"
                style={{ borderBottom:"1px solid var(--sb)", background: sel ? "rgba(0,229,200,.06)" : "transparent" }}
                onMouseEnter={e => { if (!sel) e.currentTarget.style.background="rgba(255,255,255,.02)"; }}
                onMouseLeave={e => { if (!sel) e.currentTarget.style.background="transparent"; }}>

                <span className="w-2 h-2 rounded-full flex-shrink-0" style={{ background:pc }}/>
                <div className="flex-1 min-w-0">
                  <div className="flex items-center gap-2">
                    <span className="text-xs font-code font-semibold"
                      style={{ color: sel ? "var(--teal)" : "var(--text)" }}>
                      {m.label}
                    </span>
                    {m.reasoning && (
                      <span className="text-xs font-code px-1.5 py-px rounded"
                        style={{ background:"rgba(126,207,255,.1)", border:"1px solid rgba(126,207,255,.2)", color:"var(--ice)" }}>
                        REASONING
                      </span>
                    )}
                    {m.badge && (
                      <span className="text-xs font-code px-1.5 py-px rounded"
                        style={{ background:"rgba(0,229,200,.1)", border:"1px solid rgba(0,229,200,.2)", color:"var(--teal)" }}>
                        {m.badge}
                      </span>
                    )}
                    {sel && <span className="text-xs" style={{ color:"var(--teal)" }}>✓</span>}
                  </div>
                  <div className="text-xs font-code mt-0.5" style={{ color:"var(--ghost)" }}>{m.provider}</div>
                </div>

                <div className="flex flex-col items-end gap-1 flex-shrink-0">
                  <span className="text-xs font-code" style={{ color:"var(--ghost)" }}>
                    {m.speed === "fast" ? "⚡" : m.speed === "slow" ? "◎" : "◈"} {m.speed}
                  </span>
                  <span className="text-xs font-code font-bold" style={{ color:CCOL[m.cost] }}>{m.cost}</span>
                </div>
              </button>
            );
          })}
        </div>

        <div className="px-4 py-2.5" style={{ background:"var(--s3)", borderTop:"1px solid var(--sb)" }}>
          <p className="text-xs font-code" style={{ color:"var(--ghost)" }}>
            REASONING models emit a think block — backend strips it automatically.{" "}
            <a href="https://openrouter.ai/models" target="_blank" rel="noopener noreferrer"
              style={{ color:"var(--ice)" }}>all models →</a>
          </p>
        </div>
      </div>
    </div>
  );
}
