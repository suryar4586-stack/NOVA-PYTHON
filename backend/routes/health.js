"use strict";
const express = require("express");
const router  = express.Router();
const start   = Date.now();

router.get("/", (_req, res) => {
  const key = process.env.OPENROUTER_API_KEY;
  res.json({
    status   : "ok",
    service  : "intellicode-backend",
    version  : "1.0.0",
    uptime   : `${Math.floor((Date.now() - start) / 1000)}s`,
    timestamp: new Date().toISOString(),
    ai: {
      provider: "OpenRouter",
      model   : process.env.OPENROUTER_DEFAULT_MODEL || "deepseek/deepseek-r1-0528",
      keySet  : !!(key && key !== "your_openrouter_api_key_here"),
    },
    execution: { mode: "Pyodide WASM (client-side)" },
  });
});

module.exports = router;
