# IntelliCode — AI Python Compiler

> Real-time Python IDE powered by **DeepSeek R1 0528** via OpenRouter, with in-browser Pyodide execution, three-tier error detection, and structured educational feedback.

---

## Quick Start

```bash
# 1. Clone and install
git clone https://github.com/your-org/intellicode
cd intellicode
npm run install:all

# 2. Configure API key
# Edit backend/.env → set OPENROUTER_API_KEY
# Get key at: https://openrouter.ai/keys

# 3. Run both servers
npm run dev
# Frontend: http://localhost:5173
# Backend:  http://localhost:3001/api/health
```

---

## Architecture

```
intellicode/
├── frontend/                          React + Tailwind + Vite
│   └── src/
│       ├── components/
│       │   ├── Header.jsx             Instrument-panel header
│       │   ├── EditorPane.jsx         Monaco + custom IC theme + hover provider
│       │   ├── RightPanel.jsx         Tabbed Output ↔ AI
│       │   ├── OutputConsole.jsx      Pyodide terminal
│       │   ├── AIPanel.jsx            4 structured cards + R1 reasoning disclosure
│       │   ├── ModelPicker.jsx        OpenRouter model switcher
│       │   └── StatusBar.jsx          VS Code-style status bar
│       ├── hooks/
│       │   ├── useDebounce.js         Typing debounce
│       │   ├── useStaticAnalysis.js   /api/validate with hash gate + abort
│       │   ├── useAIAnalysis.js       SSE stream client + R1 think-block handler
│       │   └── usePyodide.js          In-browser Python runtime
│       └── App.jsx                    State root
│
├── backend/                           Node.js + Express
│   ├── routes/
│   │   ├── health.js                  GET /api/health
│   │   ├── validate.js                POST /api/validate (Python AST subprocess)
│   │   └── ai.js                      POST /api/ai/analyze (OpenRouter SSE proxy)
│   │                                   GET /api/ai/models
│   ├── services/
│   │   └── promptBuilder.js           System + user prompt (tuned for R1)
│   ├── middleware/
│   │   ├── rateLimiter.js             Per-route rate limits
│   │   ├── bodyValidator.js           Payload validation + injection stripping
│   │   └── requestLogger.js           Structured production logging
│   └── server.js                      Express app boot
│
├── railway.json                       Railway deployment
├── render.yaml                        Render deployment
└── package.json                       Workspace root
```

---

## DeepSeek R1 — Special Handling

R1 is a reasoning model. It emits `<think>…</think>` blocks before its final answer.

The backend:
1. Detects the reasoning model flag from the model allowlist
2. Buffers the stream and tracks `<think>` / `</think>` boundaries
3. Emits a `reasoning` SSE event with the full think-block text
4. Emits only the post-`</think>` answer tokens as `token` events
5. Parses the structured four-section response from the clean answer text only

The frontend:
- Shows a collapsible **R1 REASONING ▸ SHOW** disclosure in the AI panel
- The reasoning text is visible but collapsed by default — accessible without cluttering the result

Temperature is set to `0.6` for R1 (OpenRouter's recommended value for reasoning models) vs `0.2` for standard models.

---

## API

| Method | Route | Description | Rate limit |
|---|---|---|---|
| `GET` | `/api/health` | Server status + config | 300/min |
| `POST` | `/api/validate` | Python AST analysis | 60/min/IP |
| `POST` | `/api/ai/analyze` | OpenRouter SSE proxy | 15/min/IP |
| `GET` | `/api/ai/models` | Available models | 300/min |

---

## Environment Variables

| Variable | Required | Default | Notes |
|---|---|---|---|
| `OPENROUTER_API_KEY` | **Yes** | — | From openrouter.ai/keys |
| `FRONTEND_ORIGIN` | **Yes (prod)** | `http://localhost:5173` | CORS allowlist |
| `OPENROUTER_DEFAULT_MODEL` | No | `deepseek/deepseek-r1-0528` | Any allowed slug |
| `OPENROUTER_SITE_URL` | No | `http://localhost:5173` | OpenRouter analytics |
| `PORT` | No | `3001` | |
| `AI_RATE_LIMIT_MAX` | No | `15` | Requests/min/IP |

---

## Deploy — Railway

```bash
npm install -g @railway/cli
railway login
railway init
railway up
# Set OPENROUTER_API_KEY + FRONTEND_ORIGIN in Railway dashboard
```

## Deploy — Render

1. Connect GitHub repo to Render
2. `render.yaml` is auto-detected
3. Set `OPENROUTER_API_KEY` manually in Dashboard → Environment
4. Set `FRONTEND_ORIGIN` to your deployed URL

---

## Security

- API key: server-side only, never sent to client
- CORS: `FRONTEND_ORIGIN` allowlist
- Helmet.js: security headers on all responses
- Rate limiting: per-IP, per-route
- 64KB payload cap
- Prompt injection detection on non-code fields
- Model slug allowlist (prevents client injecting arbitrary models)

---

## Tech Stack

| Layer | Tech |
|---|---|
| Frontend | React 18, Tailwind CSS v3, Vite 5 |
| Editor | Monaco Editor (`@monaco-editor/react`) |
| Python runtime | Pyodide v0.26.1 (WASM, in-browser) |
| Backend | Node.js ≥18, Express 4 |
| AI | DeepSeek R1 0528 via OpenRouter |
| Streaming | Server-Sent Events (SSE) |
| Fonts | IBM Plex Mono, IBM Plex Sans, Syne Mono |

---

MIT License
