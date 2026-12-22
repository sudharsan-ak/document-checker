// PDF in, checked facts out. Uses a saved answer when the AI is not available.
import { createHash } from "node:crypto";
import { readdir, readFile } from "node:fs/promises";
import { AiError, callGroq, MODEL, type AiAnswer } from "./extract.ts";
import { checkQuotes } from "./quoteCheck.ts";
import { readDocument, type Line } from "./readPdf.ts";
import { selectLines } from "./selectPages.ts";

export const SAVED_DIR = new URL("./saved/", import.meta.url);

// A real AI answer recorded for one of our samples.
export interface Saved {
  sample: string;
  sha256: string;
  model: string;
  date: string;
  answer: AiAnswer;
}

export const sha256 = (data: Uint8Array) => createHash("sha256").update(data).digest("hex");

// Matched by the file's contents, never its name.
export async function findSaved(hash: string): Promise<Saved | null> {
  const files = await readdir(SAVED_DIR).catch(() => [] as string[]);
  for (const file of files.filter((f) => f.endsWith(".json"))) {
    const saved = JSON.parse(await readFile(new URL(file, SAVED_DIR), "utf8")) as Saved;
    if (saved.sha256 === hash) return saved;
  }
  return null;
}

type Checked = ReturnType<typeof checkQuotes> & { lines: Line[]; model: string };
export type Analysis =
  | (Checked & { source: "live"; pageCount: number; pagesRead: number[] })
  | (Checked & { source: "saved"; date: string })
  | { source: "unavailable"; message: "AI unavailable"; reason: "no_key" | "limit" | "failed"; lines: Line[] };

export async function analyze(
  data: Uint8Array,
  { apiKey = process.env.GROQ_API_KEY, callAi = callGroq, lookup = findSaved } = {},
): Promise<Analysis> {
  const { lines, pageCount } = await readDocument(data);
  let reason: "no_key" | "limit" | "failed" = "no_key";

  if (apiKey) {
    try {
      // The AI may get only some pages. The quote check below always gets every line.
      const sent = selectLines(lines);
      const answer = await callAi(sent.map((line) => line.text).join("\n"), apiKey);
      const pagesRead = [...new Set(sent.map((line) => line.page))];
      return { source: "live", model: MODEL, lines, pageCount, pagesRead, ...checkQuotes(answer, lines) };
    } catch (error) {
      reason = error instanceof AiError ? error.reason : "failed";
    }
  }

  const saved = await lookup(sha256(data));
  if (!saved) return { source: "unavailable", message: "AI unavailable", reason, lines };
  // Saved answers go through the same quote check as live ones.
  return { source: "saved", model: saved.model, date: saved.date, lines, ...checkQuotes(saved.answer, lines) };
}
