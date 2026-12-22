// Plain code that decides whether to believe the AI. No quote, no trust.
// Anything that fails here becomes null, which the checks report as "unclear".
import type { Found, PolicyFacts } from "../checks/types.ts";
import type { AiAnswer, Answer, Field } from "./extract.ts";
import type { Line } from "./readPdf.ts";

const tidy = (text: string) => text.replace(/\s+/g, " ").trim();
const words = (text: string) => text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);

// Every word of the value appears in the text.
function hasWords(text: string, value: string): boolean {
  const available = new Set(words(text));
  const wanted = words(value);
  return wanted.length > 0 && wanted.every((word) => available.has(word));
}

function hasAmount(text: string, amount: number): boolean {
  return (text.match(/\d[\d,]*(\.\d+)?/g) ?? []).some((found) => Number(found.replaceAll(",", "")) === amount);
}

const MONTHS = ["jan", "feb", "mar", "apr", "may", "jun", "jul", "aug", "sep", "oct", "nov", "dec"];

// Every date written in a line, as YYYY-MM-DD.
function datesIn(text: string): string[] {
  const iso = (y: string, m: string | number, d: string) => `${y}-${String(m).padStart(2, "0")}-${d.padStart(2, "0")}`;
  return [
    ...[...text.matchAll(/\b(\d{4})-(\d{2})-(\d{2})\b/g)].map((m) => iso(m[1], m[2], m[3])),
    ...[...text.matchAll(/\b(\d{1,2})\/(\d{1,2})\/(\d{4})\b/g)].map((m) => iso(m[3], m[1], m[2])),
    ...[...text.matchAll(/\b([a-z]{3})[a-z]*\.? (\d{1,2}),? (\d{4})\b/gi)]
      .filter((m) => MONTHS.includes(m[1].toLowerCase()))
      .map((m) => iso(m[3], MONTHS.indexOf(m[1].toLowerCase()) + 1, m[2])),
  ];
}

const LIABILITY_LABEL = /\bpersonal liability\b|\bcoverage e\b/i;

// Every dollar amount written in a line.
const dollars = (text: string) =>
  (text.match(/\$\s*\d[\d,]*(\.\d+)?/g) ?? []).map((found) => Number(found.replace(/[$,\s]/g, "")));

// Looks through the whole document, including pages the AI never saw, for a liability
// line with another amount. Returns the quoted line and the ones that disagree.
function findConflict(amount: number, quoted: string, lines: Line[]): Line[] {
  const other = lines.filter(
    (line) => LIABILITY_LABEL.test(line.text) && dollars(line.text).some((found) => found !== amount),
  );
  if (other.length === 0) return [];
  const first = lines.find((line) => tidy(line.text) === quoted)!;
  return [first, ...other];
}

export function checkQuotes(answer: AiAnswer, lines: Line[]) {
  const texts = lines.map((line) => tidy(line.text));
  const rejected: Partial<Record<Field, string>> = {};

  // Every quote must be a whole line of the document. Returns their positions, or null.
  function locate({ quotes }: Answer): number[] | null {
    const positions = quotes.map((quote) => texts.indexOf(tidy(quote)));
    return quotes.length > 0 && !positions.includes(-1) ? positions : null;
  }

  // Returns the one quoted line that proves the value.
  function proof(field: Field, proves: (line: string) => boolean): string | null {
    const { value, quotes } = answer[field];
    if (!value.trim()) rejected[field] = "not stated";
    else if (!locate(answer[field])) rejected[field] = "quote is not in the document";
    else {
      const line = quotes.map(tidy).find(proves);
      if (line !== undefined) return line;
      rejected[field] = "quote does not support the value";
    }
    return null;
  }

  const found = <T>(value: T, quote: string | null): Found<T> | null => (quote === null ? null : { value, quote });

  // Policy type: the value is a category, so the quote must use the right words.
  const type = answer.policy_type.value === "renters" ? "renters" : "other";
  const typeQuote = proof("policy_type", (line) => type === "other" || /\b(renters|tenant|ho-4)\b/i.test(line));

  const name = answer.insured_name.value;
  const nameQuote = proof("insured_name", (line) => hasWords(line, name));

  // Address: one line, or two neighboring lines joined.
  const address = answer.address.value;
  let addressQuote: string | null = null;
  const at = locate(answer.address)?.sort((a, b) => a - b);
  if (!address.trim()) rejected.address = "not stated";
  else if (!at) rejected.address = "quote is not in the document";
  else if (at.length > 2 || (at.length === 2 && at[1] - at[0] !== 1)) rejected.address = "lines are not neighbors";
  else if (hasWords(address, name)) rejected.address = "address includes the person's name";
  else {
    const quote = at.map((i) => texts[i]).join("\n");
    if (hasWords(quote, address)) addressQuote = quote;
    else rejected.address = "quote does not support the value";
  }

  // Liability: the label and the amount must be on the same line.
  const amount = Number(answer.liability_amount.value.replace(/[$,\s]/g, ""));
  const liabilityQuote = proof(
    "liability_amount",
    (line) => /\bliability\b|\bcoverage e\b/i.test(line) && hasAmount(line, amount),
  );

  // Two dollar amounts in the quote: code cannot tell which one is the liability limit.
  if (liabilityQuote && (answer.liability_amount.quotes.join(" ").match(/\$\s*\d/g) ?? []).length > 1) {
    rejected.liability_amount = "quote has more than one dollar amount";
  }

  let conflict: Line[] = [];
  if (liabilityQuote && !rejected.liability_amount) {
    conflict = findConflict(amount, liabilityQuote, lines);
    if (conflict.length > 0) rejected.liability_amount = "the document shows different liability amounts";
  }

  const start = answer.start_date.value;
  const end = answer.end_date.value;
  const startQuote = proof("start_date", (line) => datesIn(line).includes(start));
  const endQuote = proof("end_date", (line) => datesIn(line).includes(end));
  const periodQuote = startQuote && endQuote ? [...new Set([startQuote, endQuote])].join("\n") : null;

  const parties = answer.interested_party.value.split(";").map((p) => p.trim()).filter(Boolean);
  const partyQuotes = answer.interested_party.quotes.map(tidy);
  const partyQuote = proof("interested_party", () => parties.every((p) => partyQuotes.some((line) => hasWords(line, p))));

  const facts: PolicyFacts = {
    policyType: found(type, typeQuote),
    insuredName: found(name, nameQuote),
    address: found(address, addressQuote),
    liability: found(amount, rejected.liability_amount ? null : liabilityQuote),
    period: found({ start, end }, periodQuote),
    interestedParties: found(parties, partyQuote),
  };
  return { facts, rejected, conflict };
}
