// Plain code makes every decision. No AI in this folder.
import type { CheckResult, Found, PolicyFacts, Report, Requirements, Status } from "./types.ts";

type Id = CheckResult["id"];
type Outcome = { status: Status; message: string; reminder?: string };

// Shared gate: no quote and no person means the value is not trusted.
function run<T>(id: Id, label: string, found: Found<T> | null, judge: (value: T) => Outcome): CheckResult {
  if (!found || (!found.confirmedByPerson && !found.quote?.trim())) {
    return { id, status: "unclear", message: `Could not confirm the ${label} in this PDF.` };
  }
  return {
    id,
    ...judge(found.value),
    quote: found.quote,
    confirmedByPerson: found.confirmedByPerson,
  };
}

const pass = (message: string, reminder?: string): Outcome => ({ status: "pass", message, reminder });
const fail = (message: string): Outcome => ({ status: "fail", message });
const unclear = (message: string): Outcome => ({ status: "unclear", message });

// Lowercase words with punctuation removed.
function words(text: string): string[] {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, " ").trim().split(" ").filter(Boolean);
}

// ---- 1. Policy type ----
export function checkPolicyType(facts: PolicyFacts): CheckResult {
  return run("policyType", "policy type", facts.policyType, (type) => {
    if (type === "renters") return pass("This is a renters policy.");
    if (type === "other") return fail("This doesn't look like a renters policy.");
    return unclear("Could not tell what kind of policy this is.");
  });
}

// ---- 2. Name ----
export function checkName(req: Requirements, facts: PolicyFacts): CheckResult {
  return run("name", "insured name", facts.insuredName, (name) => {
    const wantedWords = words(req.tenantName);
    const gotWords = words(name);
    const wanted = [...wantedWords].sort().join(" ");
    const got = [...gotWords].sort().join(" ");
    if (wanted && wanted === got) return pass(`Name matches: ${name}.`);
    if (wanted && got && !gotWords.some((w) => wantedWords.includes(w))) {
      return fail(`Policy is for "${name}", lease says "${req.tenantName}".`);
    }
    return unclear(`Policy says "${name}", lease says "${req.tenantName}". Check they are the same person.`);
  });
}

// ---- 3. Address ----
const UNIT = /(?:\b(?:apartment|apt|unit)\b\.?\s*#?|#)\s*([a-z0-9-]+)/i;

// A hyphen between a letter and a number is noise: B-204 is B204. 1-12 stays 1-12.
const LETTER_NUMBER_HYPHEN = /(?<=[a-z])-(?=\d)|(?<=\d)-(?=[a-z])/g;
// Five digits at the end, with an optional +4 that is ignored.
const ZIP = /\b(\d{5})(?:-\d{4})?\s*$/;
const SHORT = new Map([
  ["street", "st"],
  ["avenue", "ave"],
  ["road", "rd"],
  ["drive", "dr"],
  ["boulevard", "blvd"],
  ["lane", "ln"],
]);

export function parseAddress(address: string) {
  // Unit: take it out first, wherever it is.
  const unitMatch = address.match(UNIT);
  const unit = unitMatch ? unitMatch[1].toLowerCase().replace(LETTER_NUMBER_HYPHEN, "") : null;

  // Commas and line breaks separate the parts. The first part is the street.
  const [first = "", ...rest] = address.replace(UNIT, " ").split(/[,\n]/).filter((part) => part.trim());
  const streetWords = words(first).map((w) => SHORT.get(w) ?? w);

  // Everything after the street is city, state and ZIP.
  const locality = rest.join(" ").trim();
  const zip = locality.match(ZIP)?.[1] ?? null;
  const cityWords = words(locality.replace(ZIP, ""));

  return {
    number: /^\d+[a-z]?$/.test(streetWords[0] ?? "") ? streetWords[0] : null,
    street: streetWords.join(" "),
    unit,
    city: cityWords.join(" "), // includes the state
    hasCity: cityWords.some((w) => w.length > 2), // a state code alone is not a city
    zip,
  };
}

export function checkAddress(req: Requirements, facts: PolicyFacts): CheckResult {
  return run("address", "address", facts.address, (address) => {
    const want = parseAddress(req.address);
    const got = parseAddress(address);
    const both = `Policy says "${address}", lease says "${req.address}".`;

    if (!want.number || !got.number) return unclear(`Could not compare the addresses. ${both}`);
    if (want.number !== got.number) return fail(`Different street number. ${both}`);
    if (want.unit && got.unit && want.unit !== got.unit) return fail(`Different unit. ${both}`);
    if (want.zip && got.zip && want.zip !== got.zip) return fail(`Different ZIP code. ${both}`);
    if (want.street !== got.street) return unclear(`Street is written differently. ${both}`);
    if (Boolean(want.unit) !== Boolean(got.unit)) return unclear(`Unit number is missing on one side. ${both}`);
    if (!want.hasCity || !got.hasCity) return unclear(`City is missing on one side. ${both}`);
    if (!want.zip || !got.zip) return unclear(`ZIP code is missing on one side. ${both}`);
    if (want.city !== got.city) return unclear(`City or state is written differently. ${both}`);
    return pass(`Address matches. ${both}`);
  });
}

// ---- 4. Liability ----
const money = (n: number) => `$${n.toLocaleString("en-US")}`;
const isAmount = (n: number) => Number.isFinite(n) && n > 0;

export function checkLiability(req: Requirements, facts: PolicyFacts): CheckResult {
  return run("liability", "liability amount", facts.liability, (amount) => {
    if (!isAmount(amount) || !isAmount(req.minLiability)) return unclear("The liability amount is not a valid number.");
    if (amount >= req.minLiability) {
      return pass(`Liability is ${money(amount)}. Required: ${money(req.minLiability)}.`);
    }
    return fail(`Liability is ${money(amount)}. Your apartment requires ${money(req.minLiability)}.`);
  });
}

// ---- 5. Dates ----
// Real calendar dates only: 2027-02-30 is rejected.
function isDate(text: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(text)) return false;
  const date = new Date(`${text}T00:00:00Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().startsWith(text);
}

export function checkDates(req: Requirements, facts: PolicyFacts): CheckResult {
  return run("dates", "policy dates", facts.period, ({ start, end }) => {
    if (![start, end, req.activeOn, req.leaseEnds].every(isDate) || start > end) {
      return unclear("Could not read the dates reliably.");
    }
    // YYYY-MM-DD strings sort in date order, so no time zone problems.
    if (req.activeOn < start) return fail(`Policy starts ${start}, after ${req.activeOn}.`);
    if (req.activeOn > end) return fail(`Policy ended ${end}, before ${req.activeOn}.`);
    if (req.activeOn === end) {
      return unclear(`Policy ends on ${end}, the same day it must be active. Check the expiry time.`);
    }
    const reminder =
      end < req.leaseEnds ? `Policy ends ${end}, before your lease does. Send the renewed copy.` : undefined;
    return pass(`Policy is active on ${req.activeOn}.`, reminder);
  });
}

// ---- 6. Interested party ----
const partyName = (text: string) => ` ${words(text).map((w) => (w === "apts" ? "apartments" : w)).join(" ")} `;

export function checkInterestedParty(req: Requirements, facts: PolicyFacts): CheckResult {
  const required = req.interestedParty?.trim();
  if (!required) {
    return { id: "interestedParty", status: "skipped", message: "No interested party required." };
  }
  return run("interestedParty", "interested party", facts.interestedParties, (parties) => {
    const want = partyName(required);
    const listed = parties.map(partyName);
    if (listed.some((party) => party.includes(want))) return pass(`${required} is listed.`);
    if (listed.some((party) => party.trim() && want.includes(party))) {
      return unclear(`Listed as "${parties.join(", ")}". Check this means ${required}.`);
    }
    return fail(`${required} is not listed as an interested party.`);
  });
}

// ---- Overall result ----
export function checkDocument(req: Requirements, facts: PolicyFacts): Report {
  const checks = [
    checkPolicyType(facts),
    checkName(req, facts),
    checkAddress(req, facts),
    checkLiability(req, facts),
    checkDates(req, facts),
    checkInterestedParty(req, facts),
  ];
  const count = (status: Status) => checks.filter((c) => c.status === status).length;

  if (count("fail")) return { verdict: "needs_fixing", headline: "Needs fixing", checks };
  if (count("unclear")) return { verdict: "check_yourself", headline: "Check this yourself", checks };
  return { verdict: "ready", headline: `Ready: passed all ${count("pass")} checks`, checks };
}
