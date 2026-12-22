// Real calls to Groq on the made-up samples. Run: npm run live
import { mkdir, readFile, writeFile } from "node:fs/promises";
import { setTimeout as sleep } from "node:timers/promises";
import { checkDocument } from "../checks/checks.ts";
import { SAVED_DIR, sha256, type Saved } from "./analyze.ts";
import { callGroq, MODEL } from "./extract.ts";
import { checkQuotes } from "./quoteCheck.ts";
import { readPdf } from "./readPdf.ts";

process.loadEnvFile(new URL("../.env", import.meta.url));
const apiKey = process.env.GROQ_API_KEY;
if (!apiKey) throw new Error("GROQ_API_KEY is not set in .env");

// About 2,500 tokens a call at most, so one call every 22 seconds stays under 8,000 a minute.
const GAP_MS = 22_000;

interface Expected {
  file: string;
  verdict: string;
  problems: Record<string, string>;
}
const { requirements, samples } = JSON.parse(await readFile(new URL("../samples/expected.json", import.meta.url), "utf8"));

const describe = (verdict: string, problems: Record<string, string>) =>
  [verdict, ...Object.entries(problems).map(([id, status]) => `${id}=${status}`).sort()].join(" ");

const runs = (samples as Expected[]).flatMap((s) => Array(s.file === "missing-amount.pdf" ? 5 : 1).fill(s) as Expected[]);
const rows: string[] = [];
const saved = new Set<string>();
let passed = 0;

await mkdir(SAVED_DIR, { recursive: true });

for (const [index, sample] of runs.entries()) {
  if (index) await sleep(GAP_MS);
  const id = sample.file.replace(".pdf", "");
  const data = await readFile(new URL(`../samples/${sample.file}`, import.meta.url));
  const expected = describe(sample.verdict, sample.problems);
  const cells = [String(index + 1), id];

  try {
    const lines = await readPdf(data);
    const answer = await callGroq(lines.map((line) => line.text).join("\n"), apiKey);
    const { facts, rejected } = checkQuotes(answer, lines);
    const report = checkDocument(requirements, facts);
    const problems = Object.fromEntries(
      report.checks.filter((c) => c.status === "fail" || c.status === "unclear").map((c) => [c.id, c.status]),
    );
    const actual = describe(report.verdict, problems);
    const ok = actual === expected;
    const { value, quotes } = answer.liability_amount;
    const notes = Object.entries(rejected).map(([field, why]) => `${field}: ${why}`).join("; ");
    cells.push(`"${value}"`, quotes.join(" / ") || "(none)", actual, expected, ok ? "PASS" : "FAIL", notes);

    if (ok) {
      passed++;
      if (!saved.has(id)) {
        const record: Saved = { sample: id, sha256: sha256(data), model: MODEL, date: new Date().toISOString().slice(0, 10), answer };
        await writeFile(new URL(`${id}.json`, SAVED_DIR), `${JSON.stringify(record, null, 2)}\n`);
        saved.add(id);
      }
    }
  } catch (error) {
    cells.push("-", "-", (error as Error).message, expected, "FAIL", "");
  }
  rows.push(`| ${cells.map((c) => c.replaceAll("|", "\\|")).join(" | ")} |`);
  console.log(`${index + 1}/${runs.length} ${id} ${cells.at(-2)}`);
}

console.log("\n| # | Sample | AI liability | AI quote | Result | Expected | OK | Rejected by quote check |");
console.log("|---|---|---|---|---|---|---|---|");
console.log(rows.join("\n"));
console.log(`\n${passed}/${runs.length} passed. Saved answers for ${saved.size}/${samples.length} samples.`);
