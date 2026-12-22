import { test } from "node:test";
import assert from "node:assert/strict";
import { checkDocument } from "./checks.ts";
import type { Found, PolicyFacts, Requirements } from "./types.ts";

const req: Requirements = {
  tenantName: "Jordan Lee",
  address: "123 Main Street, Apt 204, Dallas, TX 75201",
  minLiability: 100_000,
  activeOn: "2027-01-01",
  leaseEnds: "2027-12-31",
  interestedParty: "Maple Court Apartments",
};

const q = <T>(value: T): Found<T> => ({ value, quote: "quoted line" });

// A policy that passes everything. Each test changes one thing.
const good: PolicyFacts = {
  policyType: q("renters"),
  insuredName: q("Jordan Lee"),
  address: q("123 Main St #204, Dallas, TX 75201"),
  liability: q(100_000),
  period: q({ start: "2027-01-01", end: "2027-12-31" }),
  interestedParties: q(["Maple Court Apartments"]),
};

const verdict = (change: Partial<PolicyFacts>, r: Requirements = req) =>
  checkDocument(r, { ...good, ...change }).verdict;

test("good policy is ready and says how many checks passed", () => {
  assert.equal(checkDocument(req, good).headline, "Ready: passed all 6 checks");
});

test("blank interested party is skipped, leaving 5 checks", () => {
  const report = checkDocument({ ...req, interestedParty: "" }, { ...good, interestedParties: null });
  assert.equal(report.headline, "Ready: passed all 5 checks");
});

test("policy type", () => {
  assert.equal(verdict({ policyType: q("other") }), "needs_fixing");
  assert.equal(verdict({ policyType: q("unclear") }), "check_yourself");
  assert.equal(verdict({ policyType: null }), "check_yourself");
});

test("name", () => {
  assert.equal(verdict({ insuredName: q("LEE, JORDAN") }), "ready");
  assert.equal(verdict({ insuredName: q("J. Lee") }), "check_yourself");
  assert.equal(verdict({ insuredName: q("Jordan") }), "check_yourself");
  assert.equal(verdict({ insuredName: q("Sam Park") }), "needs_fixing");
});

test("address", () => {
  assert.equal(verdict({ address: q("123 Main Street Unit 204, Dallas, TX 75201") }), "ready");
  assert.equal(verdict({ address: q("123 Main St, Apt. #204, Dallas, TX 75201") }), "ready");
  assert.equal(verdict({ address: q("123 Main St #240, Dallas, TX 75201") }), "needs_fixing");
  assert.equal(verdict({ address: q("456 Main St #204, Dallas, TX 75201") }), "needs_fixing");
  assert.equal(verdict({ address: q("123 Main St, Dallas, TX 75201") }), "check_yourself");
  assert.equal(verdict({ address: q("123 Oak St #204, Dallas, TX 75201") }), "check_yourself");
});

const at = (address: string) => ({ address: q(address) });

test("address: same street and unit, another city and ZIP, fails", () => {
  assert.equal(verdict(at("123 Main St #204, Austin, TX 78701")), "needs_fixing");
});

test("address: missing city is unclear", () => {
  assert.equal(verdict(at("123 Main St #204, TX 75201")), "check_yourself");
  assert.equal(verdict(at("123 Main St #204, 75201")), "check_yourself");
});

test("address: missing ZIP is unclear", () => {
  assert.equal(verdict(at("123 Main St #204, Dallas, TX")), "check_yourself");
});

test("address: ZIP+4 matches the 5 digit ZIP", () => {
  assert.equal(verdict(at("123 Main St #204, Dallas, TX 75201-1234")), "ready");
});

test("address: unit 1-12 is not unit 11-2", () => {
  const r = { ...req, address: "123 Main St, Unit 1-12, Dallas, TX 75201" };
  assert.equal(verdict(at("123 Main St, Unit 11-2, Dallas, TX 75201"), r), "needs_fixing");
});

test("address: unit B-204 is unit B204", () => {
  const r = { ...req, address: "123 Main St, Unit B-204, Dallas, TX 75201" };
  assert.equal(verdict(at("123 Main St, Unit B204, Dallas, TX 75201"), r), "ready");
});

test("address: full and short street types match", () => {
  const pairs = [["Street", "St"], ["Avenue", "Ave"], ["Road", "Rd"], ["Drive", "Dr"], ["Boulevard", "Blvd"], ["Lane", "Ln"]];
  for (const [full, short] of pairs) {
    const r = { ...req, address: `123 Main ${full}, Apt 204, Dallas, TX 75201` };
    assert.equal(verdict(at(`123 Main ${short}, Apt 204, Dallas, TX 75201`), r), "ready", full);
  }
});

test("address: city on its own line", () => {
  assert.equal(verdict(at("123 Main St #204\nDallas, TX 75201")), "ready");
});

test("name: completely different name fails", () => {
  assert.equal(verdict({ insuredName: q("Sam Park") }), "needs_fixing");
});

test("name: partial name is unclear", () => {
  assert.equal(verdict({ insuredName: q("Jordan") }), "check_yourself");
});

test("liability exactly equal to the minimum passes", () => {
  assert.equal(verdict({ liability: q(req.minLiability) }), "ready");
});

test("policy starting on the required date passes", () => {
  assert.equal(verdict({ period: q({ start: req.activeOn, end: "2028-01-01" }) }), "ready");
});

test("liability", () => {
  assert.equal(verdict({ liability: q(300_000) }), "ready");
  assert.equal(verdict({ liability: q(50_000) }), "needs_fixing");
  assert.equal(verdict({ liability: q(Number.NaN) }), "check_yourself");
  assert.equal(verdict({ liability: null }), "check_yourself");
});

test("dates", () => {
  assert.equal(verdict({ period: q({ start: "2026-01-01", end: "2026-12-01" }) }), "needs_fixing");
  assert.equal(verdict({ period: q({ start: "2027-02-01", end: "2028-02-01" }) }), "needs_fixing");
  assert.equal(verdict({ period: q({ start: "2026-01-01", end: "2027-01-01" }) }), "check_yourself");
  assert.equal(verdict({ period: q({ start: "2027-01-01", end: "2027-02-30" }) }), "check_yourself");
});

test("policy ending before the lease passes with a reminder", () => {
  const report = checkDocument(req, { ...good, period: q({ start: "2026-06-01", end: "2027-06-01" }) });
  assert.equal(report.verdict, "ready");
  assert.match(report.checks.find((c) => c.id === "dates")?.reminder ?? "", /renewed copy/);
});

test("interested party", () => {
  assert.equal(verdict({ interestedParties: q(["Acme Bank", "Maple Court Apts LLC"]) }), "ready");
  assert.equal(verdict({ interestedParties: q(["Maple Court"]) }), "check_yourself");
  assert.equal(verdict({ interestedParties: q(["Oak Ridge Homes"]) }), "needs_fixing");
  assert.equal(verdict({ interestedParties: null }), "check_yourself");
});

test("a value without a quote is not trusted", () => {
  assert.equal(verdict({ liability: { value: 100_000 } }), "check_yourself");
  assert.equal(verdict({ liability: { value: 100_000, quote: "  " } }), "check_yourself");
});

test("a person supplies the fact, the code still decides", () => {
  const report = checkDocument(req, { ...good, liability: { value: 50_000, confirmedByPerson: true } });
  assert.equal(report.verdict, "needs_fixing");
  assert.equal(report.checks.find((c) => c.id === "liability")?.confirmedByPerson, true);
});

test("one fail plus one unclear is needs fixing, and both are shown", () => {
  const report = checkDocument(req, { ...good, liability: q(50_000), insuredName: q("J. Lee") });
  assert.equal(report.verdict, "needs_fixing");
  assert.deepEqual(
    report.checks.filter((c) => c.status !== "pass").map((c) => c.status),
    ["unclear", "fail"],
  );
});
