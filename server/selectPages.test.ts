// A long made-up policy. No network.
import { test } from "node:test";
import assert from "node:assert/strict";
import PDFDocument from "pdfkit";
import { analyze } from "./analyze.ts";
import type { AiAnswer } from "./extract.ts";
import { MAX_CHARS, selectLines } from "./selectPages.ts";

const BOILERPLATE = Array.from(
  { length: 30 },
  (_, i) => `Clause ${i}. The named insured shown in the Declarations must tell us about any change.`,
);
const SUMMARY = [
  "Renters Policy Declarations",
  "Named insured: Jordan Lee",
  "Insured address: 123 Main Street, Apt 204, Dallas, TX 75201",
  "Policy period: 03/15/2026 to 03/15/2027",
  "Personal liability: $100,000",
  "Yearly premium: $180",
];
// Far from the summary, in wording the page picker does not look for.
const BURIED = "A copy of this policy goes to Maple Court Apartments.";

// 30 pages: the summary on page 7, the buried line on page 25, legal text everywhere else.
function longPolicy(): Promise<Buffer> {
  return new Promise((resolve) => {
    const doc = new PDFDocument({ autoFirstPage: false });
    const chunks: Buffer[] = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    for (let page = 1; page <= 30; page++) {
      doc.addPage().fontSize(10);
      const lines = page === 7 ? SUMMARY : page === 25 ? [BURIED, ...BOILERPLATE] : BOILERPLATE;
      for (const line of lines) doc.text(line);
    }
    doc.end();
  });
}

const a = (value: string, ...quotes: string[]) => ({ value, quotes });

test("long policy: the AI gets the summary page and stays under the limit", async () => {
  let sent = "";
  // A fake AI that, like the real one, can only copy lines it was given.
  const callAi = async (text: string): Promise<AiAnswer> => {
    sent = text;
    const copy = (value: string, line: string) => (text.includes(line) ? a(value, line) : a(""));
    return {
      policy_type: copy("renters", SUMMARY[0]),
      insured_name: copy("Jordan Lee", SUMMARY[1]),
      address: copy("123 Main Street, Apt 204, Dallas, TX 75201", SUMMARY[2]),
      liability_amount: copy("100000", SUMMARY[4]),
      start_date: copy("2026-03-15", SUMMARY[3]),
      end_date: copy("2027-03-15", SUMMARY[3]),
      interested_party: copy("Maple Court Apartments", BURIED),
    };
  };

  const result = await analyze(await longPolicy(), { apiKey: "fake", callAi });
  assert.ok(result.source === "live");
  assert.ok(result.lines.map((l) => l.text).join("\n").length > MAX_CHARS * 3, "the test policy is long");
  assert.ok(sent.length <= MAX_CHARS, `sent ${sent.length} characters`);
  for (const line of SUMMARY) assert.ok(sent.includes(line), line);
  assert.equal(result.facts.liability?.value, 100_000);

  assert.equal(result.pageCount, 30);
  assert.ok(result.pagesRead.includes(7) && !result.pagesRead.includes(25));

  // Not on the pages sent, so it is unclear, never guessed.
  assert.ok(!sent.includes(BURIED));
  assert.equal(result.facts.interestedParties, null);
});

test("a short policy is sent whole", () => {
  const lines = SUMMARY.map((text) => ({ page: 1, text }));
  assert.deepEqual(selectLines(lines), lines);
});

test("one enormous page is cut to fit", () => {
  const lines = Array.from({ length: 500 }, () => ({ page: 1, text: "Personal liability: $100,000 and more words" }));
  const sent = selectLines(lines);
  assert.ok(sent.length > 0 && sent.map((l) => l.text).join("\n").length <= MAX_CHARS);
});
