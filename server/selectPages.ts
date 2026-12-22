// A long policy does not fit in one AI request. Plain code picks the pages that look
// like the summary. The quote check still reads the whole document.
import type { Line } from "./readPdf.ts";

// Roughly 3,000 tokens. With the prompt and the reply, a request stays well under 8,000 a minute.
export const MAX_CHARS = 10_000;

// Each of these counts once per page.
const SIGNALS = [
  /\b(named insured|name of insured|insured name|policyholder)\b/i,
  /\b(policy period|policy start|effective date|expiration|expires)\b/i,
  /\b(insured (property )?address|insured location|residence premises)\b/i,
  /\bdeclarations\b/i,
  /\b(interested party|additional interest)\b/i,
  /\bpremium\b/i,
];
const AMOUNT = /\$\s?\d/g;
const DATE = /\b\d{1,2}\/\d{1,2}\/\d{4}\b|\b(jan|feb|mar|apr|may|jun|jul|aug|sep|oct|nov|dec)[a-z]*\.? \d{1,2},? \d{4}\b/gi;
const LIABILITY_LIMIT = /(liability|coverage e)\b.*\$\s?\d/i;

export function scorePage(text: string): number {
  const count = (pattern: RegExp) => text.match(pattern)?.length ?? 0;
  return (
    3 * SIGNALS.filter((signal) => signal.test(text)).length +
    Math.min(count(AMOUNT), 5) +
    2 * Math.min(count(DATE), 3) +
    (text.split("\n").some((line) => LIABILITY_LIMIT.test(line)) ? 4 : 0)
  );
}

const size = (lines: Line[]) => lines.reduce((total, line) => total + line.text.length + 1, 0);

export function selectLines(lines: Line[]): Line[] {
  if (size(lines) <= MAX_CHARS) return lines;

  const pages = new Map<number, Line[]>();
  for (const line of lines) pages.set(line.page, [...(pages.get(line.page) ?? []), line]);
  // Best score first. On a tie, the earlier page wins.
  const ranked = [...pages.values()]
    .map((page) => ({ page, score: scorePage(page.map((line) => line.text).join("\n")) }))
    .sort((a, b) => b.score - a.score);

  const picked: Line[] = [];
  for (const { page, score } of ranked) {
    if (score > 0 && size(picked) + size(page) <= MAX_CHARS) picked.push(...page);
  }
  // One enormous page: send as much of the best one as fits.
  if (picked.length === 0) {
    for (const line of ranked[0].page) if (size(picked) + line.text.length + 1 <= MAX_CHARS) picked.push(line);
  }
  return picked.sort((a, b) => a.page - b.page); // stable, so line order within a page is kept
}
