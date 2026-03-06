"use strict";

function requestLogger(req, res, next) {
  const start = Date.now();
  res.on("finish", () => {
    if (process.env.NODE_ENV === "production") {
      console.log(JSON.stringify({
        ts: new Date().toISOString(),
        method: req.method, path: req.path,
        status: res.statusCode, ms: Date.now() - start,
        ip: req.ip, codeLen: req.body?.code?.length || 0,
      }));
    }
  });
  next();
}

module.exports = { requestLogger };
