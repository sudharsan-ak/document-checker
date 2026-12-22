// No network: every AI answer here is made up by hand for the test.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readdir, readFile } from "node:fs/promises";
import { checkDocument } from "../checks/checks.ts";
import { analyze, findSaved, SAVED_DIR, sha256, type Saved } from "./analyze.ts";
import { AiError, type AiAnswer } from "./extract.ts";
import { checkQuotes } from "./quoteCheck.ts";
import { readPdf } from "./readPdf.ts";

const pdf = (id: string) => readFile(new URL(`../samples/${id}.pdf`, import.meta.url));
const { requirements, samples } = JSON.parse(await readFile(new URL("../samples/expected.json", import.meta.url), "utf8"));

const a = (value: string, ...quotes: string[]) => ({ value, quotes });

// A correct answer for same-address.
const good: AiAnswer = {
  policy_type: a("renters", "HO-4 Tenant Policy Summary"),
  insured_name: a("Jordan Lee", "Jordan Lee | 123 Main St #204"),
  address: a("123 Main St #204, Dallas, TX 75201", "Jordan Lee | 123 Main St #204", "Dallas, TX 75201"),
  liability_amount: a("100000", "Coverage E - Personal Liability | $100,000"),
  start_date: a("2026-03-15", "Effective 03/15/2026 through 03/15/2027"),
  end_date: a("2027-03-15", "Effective 03/15/2026 through 03/15/2027"),
  interested_party: a("Maple Court Apartments", "Additional interest: Maple Court Apartments"),
};

const lines = await readPdf(await pdf("same-address"));
const check = (change: Partial<AiAnswer>) => checkQuotes({ ...good, ...change }, lines);
const liability = (value: string, ...quotes: string[]) => check({ liability_amount: a(value, ...quotes) }).facts.liability;

test("a correct answer is accepted and is ready, with a two-line address", () => {
  const { facts, rejected } = check({});
  assert.deepEqual(rejected, {});
  assert.equal(facts.address?.quote, "Jordan Lee | 123 Main St #204\nDallas, TX 75201");
  assert.equal(checkDocument(requirements, facts).verdict, "ready");
});

test("invented quote is unclear", () => {
  assert.equal(liability("100000", "Personal Liability | $100,000"), null);
});

test("part of a line is not a quote", () => {
  assert.equal(liability("100000", "Coverage E - Personal Liability"), null);
});

test("belongings line quoted as liability is unclear", () => {
  assert.equal(liability("100000", "Coverage C - Personal Property | $100,000"), null);
});

test("liability label and another line's amount cannot be combined", () => {
  assert.equal(
    liability("10000", "Coverage E - Personal Liability | $100,000", "Coverage D - Loss of Use | $10,000"),
    null,
  );
});

test("real liability line with a different amount is unclear", () => {
  assert.equal(liability("300000", "Coverage E - Personal Liability | $100,000"), null);
});

test("two dollar amounts in the liability quote is unclear", () => {
  const line = "Personal liability: $100,000 | Personal property: $50,000";
  const two = [...lines, { page: 1, text: line }];
  const result = checkQuotes({ ...good, liability_amount: a("100000", line) }, two);
  assert.equal(result.facts.liability, null);
  assert.equal(result.rejected.liability_amount, "quote has more than one dollar amount");
});

test("another liability amount elsewhere makes it unclear and reports both lines", () => {
  for (const other of ["Personal Liability $300,000", "Coverage E is reduced to $25,000 by endorsement"]) {
    const result = checkQuotes(good, [...lines, { page: 9, text: other }]);
    assert.equal(result.facts.liability, null, other);
    assert.deepEqual(
      result.conflict.map((line) => line.text),
      ["Coverage E - Personal Liability | $100,000", other],
    );
  }
});

test("the same amount elsewhere, or another coverage, is not a conflict", () => {
  const extra = [
    { page: 2, text: "Personal liability: $100,000" },
    { page: 3, text: "Coverage F - Medical Payments: $5,000" },
    { page: 4, text: "Personal liability is described below." },
  ];
  const result = checkQuotes(good, [...lines, ...extra]);
  assert.equal(result.facts.liability?.value, 100_000);
  assert.deepEqual(result.conflict, []);
});

test("extra spaces in a quote are ignored", () => {
  assert.ok(liability("100000", "  Coverage E - Personal   Liability | $100,000 "));
});

test("wrong dates, name words and party are unclear", () => {
  const period = "Effective 03/15/2026 through 03/15/2027";
  assert.equal(check({ end_date: a("2028-03-15", period) }).facts.period, null);
  assert.equal(check({ insured_name: a("Jordan Park", "Jordan Lee | 123 Main St #204") }).facts.insuredName, null);
  const party = a("Oak Ridge Homes", "Additional interest: Maple Court Apartments");
  assert.equal(check({ interested_party: party }).facts.interestedParties, null);
});

test("renters type needs a quote that says so", () => {
  assert.equal(check({ policy_type: a("renters", "Coverage | Limit") }).facts.policyType, null);
});

test("address: the name, far apart lines or extra words are unclear", () => {
  const two = good.address.quotes;
  assert.equal(check({ address: a("Jordan Lee, 123 Main St #204, Dallas, TX 75201", ...two) }).facts.address, null);
  assert.equal(check({ address: a("123 Main St #240, Dallas, TX 75201", ...two) }).facts.address, null);
  const apart = a("123 Main St #204", "Jordan Lee | 123 Main St #204", "Coverage | Limit");
  assert.equal(check({ address: apart }).facts.address, null);
});

const answer = async () => good;
const failing = async (): Promise<AiAnswer> => {
  throw new AiError("limit", "HTTP 429");
};
const fakeSaved = async (hash: string): Promise<Saved | null> =>
  hash === sha256(await pdf("same-address"))
    ? { sample: "same-address", sha256: hash, model: "test-model", date: "2026-01-01", answer: good }
    : null;

test("with a key the answer is live", async () => {
  const result = await analyze(await pdf("same-address"), { apiKey: "fake", callAi: answer, lookup: fakeSaved });
  assert.equal(result.source, "live");
});

test("no key with a sample uses the saved answer, labeled", async () => {
  const result = await analyze(await pdf("same-address"), { apiKey: "", callAi: failing, lookup: fakeSaved });
  assert.ok(result.source === "saved");
  assert.equal(result.model, "test-model");
  assert.equal(result.date, "2026-01-01");
  assert.ok(result.facts.liability);
});

test("a failed call with a sample uses the saved answer", async () => {
  const result = await analyze(await pdf("same-address"), { apiKey: "fake", callAi: failing, lookup: fakeSaved });
  assert.equal(result.source, "saved");
});

test("no key with another PDF is AI unavailable", async () => {
  const result = await analyze(await pdf("wrong-unit"), { apiKey: "", callAi: answer, lookup: fakeSaved });
  assert.ok(result.source === "unavailable");
  assert.equal(result.message, "AI unavailable");
  assert.equal(result.reason, "no_key");
});

// Whatever the live test saved must still give the expected result offline.
test("committed saved answers give the expected results", async () => {
  const files = await readdir(SAVED_DIR).catch(() => [] as string[]);
  for (const file of files) {
    const id = file.replace(".json", "");
    const result = await analyze(await pdf(id), { apiKey: "", lookup: findSaved });
    assert.ok(result.source === "saved", id);
    const expected = samples.find((s: { file: string }) => s.file === `${id}.pdf`);
    assert.equal(checkDocument(requirements, result.facts).verdict, expected.verdict, id);
  }
});
