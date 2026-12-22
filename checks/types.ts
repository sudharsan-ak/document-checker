// What the person (or later, a company system) says is required.
// The checks do not care where these values came from.
export interface Requirements {
  tenantName: string;
  address: string;
  minLiability: number;
  activeOn: string; // YYYY-MM-DD
  leaseEnds: string; // YYYY-MM-DD
  interestedParty?: string;
}

// A value taken from the policy. It needs a quoted line, or a person who typed it.
export interface Found<T> {
  value: T;
  quote?: string;
  confirmedByPerson?: boolean;
}

export interface PolicyPeriod {
  start: string; // YYYY-MM-DD
  end: string; // YYYY-MM-DD
}

// null means "not found, or could not be confirmed".
export interface PolicyFacts {
  policyType: Found<"renters" | "other" | "unclear"> | null;
  insuredName: Found<string> | null;
  address: Found<string> | null;
  liability: Found<number> | null;
  period: Found<PolicyPeriod> | null;
  interestedParties: Found<string[]> | null;
}

export type Status = "pass" | "fail" | "unclear" | "skipped";

export interface CheckResult {
  id: "policyType" | "name" | "address" | "liability" | "dates" | "interestedParty";
  status: Status;
  message: string;
  quote?: string;
  confirmedByPerson?: boolean;
  reminder?: string;
}

export type Verdict = "ready" | "needs_fixing" | "check_yourself";

export interface Report {
  verdict: Verdict;
  headline: string;
  checks: CheckResult[];
}
