// What the server sends the page. Types only, so the browser can import it.
import type { PolicyFacts } from "../checks/types.ts";

export interface ApiResult {
  lines: { page: number; text: string }[];
  // Already quote-checked. null when nothing could be confirmed.
  facts: PolicyFacts | null;
  source: "live" | "saved" | "unavailable";
  model?: string;
  date?: string;
  reason?: "no_key" | "limit" | "failed";
  // Liability lines that disagree with each other, from the whole document.
  conflict?: { page: number; text: string }[];
  // Live answers only: how long the file is and which pages the AI was sent.
  pageCount?: number;
  pagesRead?: number[];
}

export interface ApiError {
  code: "too_large" | "not_pdf" | "password" | "damaged" | "no_text" | "server";
  message: string;
}
