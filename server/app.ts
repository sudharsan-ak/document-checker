// The web API. Uploads stay in memory and are never written to disk or logged.
import express, { type ErrorRequestHandler } from "express";
import { fileURLToPath } from "node:url";
import { analyze } from "./analyze.ts";
import type { ApiError, ApiResult } from "./apiTypes.ts";
import { MAX_BYTES, PdfError } from "./readPdf.ts";

const SAMPLES = fileURLToPath(new URL("../samples/", import.meta.url));

export function createApp(run = analyze) {
  const app = express();
  app.use("/samples", express.static(SAMPLES));

  // The page sends the PDF as the raw request body.
  app.post("/api/analyze", express.raw({ type: () => true, limit: MAX_BYTES }), async (req, res) => {
    const data = Buffer.isBuffer(req.body) ? req.body : new Uint8Array(0);
    const result = await run(data);
    const body: ApiResult =
      result.source === "unavailable"
        ? { source: result.source, reason: result.reason, lines: result.lines, facts: null }
        : {
            source: result.source,
            model: result.model,
            date: result.source === "saved" ? result.date : undefined,
            lines: result.lines,
            facts: result.facts,
            conflict: result.conflict,
            pageCount: result.source === "live" ? result.pageCount : undefined,
            pagesRead: result.source === "live" ? result.pagesRead : undefined,
          };
    res.json(body);
  });

  const onError: ErrorRequestHandler = (error, _req, res, _next) => {
    let status = 500;
    let body: ApiError = { code: "server", message: "Something went wrong on the server. Try again." };
    if (error instanceof PdfError) {
      status = 422;
      body = { code: error.code, message: error.message };
    } else if (error?.type === "entity.too.large") {
      status = 413;
      body = { code: "too_large", message: new PdfError("too_large").message };
    } else {
      console.error("analyze failed:", error?.name);
    }
    res.status(status).json(body);
  };
  app.use(onError);
  return app;
}
