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
}

export interface ApiError {
  code: "too_large" | "not_pdf" | "password" | "damaged" | "no_text" | "server";
  message: string;
}
