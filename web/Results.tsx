// Runs the same checks code as the tests, in the browser. No AI call here.
import { useState, type FormEvent } from "react";
import { checkDocument, parseAddress } from "../checks/checks.ts";
import type { CheckResult, PolicyFacts } from "../checks/types.ts";
import type { ApiResult } from "../server/apiTypes.ts";
import { readableDates } from "./format.ts";
import { toAmount, toRequirements, type Form } from "./form.ts";

const TITLES: Record<CheckResult["id"], string> = {
  policyType: "Policy type",
  name: "Name",
  address: "Address",
  liability: "Liability coverage",
  dates: "Policy dates",
  interestedParty: "Interested party",
};
const STATUS = { pass: "Passed", fail: "Failed", unclear: "Check this", skipped: "Skipped" };
const ORDER = { fail: 0, unclear: 1, pass: 2, skipped: 3 };
const UNAVAILABLE = {
  no_key: "no API key is set",
  limit: "the free limit is reached",
  failed: "the AI call failed",
};

// A typed value the checks cannot use gets no "Confirmed by you" label.
function isUsable(id: CheckResult["id"], facts: PolicyFacts): boolean {
  if (id === "liability") return (facts.liability?.value ?? 0) > 0; // NaN is not above zero
  if (id === "address") return Boolean(parseAddress(facts.address?.value ?? "").number);
  if (id === "name") return /\p{L}/u.test(facts.insuredName?.value ?? "");
  if (id === "interestedParty") return /\p{L}/u.test(facts.interestedParties?.value.join("") ?? "");
  if (id === "dates") return Boolean(facts.period && facts.period.value.start <= facts.period.value.end);
  return true;
}

// The input for one missing fact. The person gives the value; the code still decides.
function TypeValue({ id, onType }: { id: CheckResult["id"]; onType: (change: Partial<PolicyFacts>) => void }) {
  const [first, setFirst] = useState("");
  const [second, setSecond] = useState("");

  function submit(event: FormEvent) {
    event.preventDefault();
    const value = first.trim();
    if (!value || (id === "dates" && !second)) return;
    const confirmed = <T,>(v: T) => ({ value: v, confirmedByPerson: true });
    if (id === "policyType") onType({ policyType: confirmed(value as "renters" | "other") });
    if (id === "name") onType({ insuredName: confirmed(value) });
    if (id === "address") onType({ address: confirmed(value) });
    if (id === "liability") onType({ liability: confirmed(toAmount(value)) });
    if (id === "dates") onType({ period: confirmed({ start: value, end: second }) });
    if (id === "interestedParty") onType({ interestedParties: confirmed(value.split(";")) });
  }

  const label = {
    policyType: "Type of policy",
    name: "Name on your policy",
    address: "Address on your policy, with city and ZIP",
    liability: "Liability amount on your policy",
    dates: "Policy start and end",
    interestedParty: "Interested party on your policy",
  }[id];

  return (
    <form className="type-value" onSubmit={submit}>
      <label>
        {label}
        {id === "policyType" ? (
          <select value={first} onChange={(e) => setFirst(e.target.value)}>
            <option value="">Choose</option>
            <option value="renters">Renters insurance</option>
            <option value="other">Something else</option>
          </select>
        ) : (
          <input type={id === "dates" ? "date" : "text"} value={first} onChange={(e) => setFirst(e.target.value)} />
        )}
      </label>
      {id === "dates" && (
        <input type="date" aria-label="Policy end" value={second} onChange={(e) => setSecond(e.target.value)} />
      )}
      <button className="primary">Check again</button>
    </form>
  );
}

interface Props {
  form: Form;
  complete: boolean;
  result: ApiResult;
  facts: PolicyFacts;
  onType: (change: Partial<PolicyFacts>) => void;
  onTryCorrected?: () => void;
}

export function Results({ form, complete, result, facts, onType, onTryCorrected }: Props) {
  if (!complete) {
    return (
      <section>
        <div className="banner check_yourself">
          <h2>Finish the requirements</h2>
          <p>Fix the fields marked on the left to see the result.</p>
        </div>
      </section>
    );
  }

  const report = checkDocument(toRequirements(form), facts);
  const checks = [...report.checks].sort((a, b) => ORDER[a.status] - ORDER[b.status]);
  const count = (status: string) => checks.filter((c) => c.status === status).length;
  const total = checks.length - count("skipped");
  // The checks decide whether a reminder is due. The page words it.
  const endsEarly = checks.some((c) => c.reminder) ? facts.period?.value.end : undefined;

  return (
    <section aria-live="polite">
      <div className={`banner ${report.verdict}`}>
        <h2>{report.headline}</h2>
        {report.verdict === "ready" ? (
          <p>This covers only the checks shown. It does not prove the policy is genuine or will be accepted.</p>
        ) : (
          <p>
            {count("fail") > 0 && `${count("fail")} of ${total} checks failed. `}
            {count("unclear") > 0 && `${count("unclear")} of ${total} checks ${count("unclear") === 1 ? "needs" : "need"} you.`}
          </p>
        )}
      </div>

      {result.pagesRead && result.pageCount && result.pagesRead.length < result.pageCount && (
        <p className="label">AI read {result.pagesRead.length} of {result.pageCount} pages</p>
      )}
      {result.source === "saved" && (
        <p className="label">Saved AI answer: {result.model}, {readableDates(result.date ?? "")}</p>
      )}
      {result.source === "unavailable" && result.reason && (
        <p className="label">AI unavailable: {UNAVAILABLE[result.reason]}. Type the values from your policy.</p>
      )}

      {checks.map((check) => (
        <article key={check.id} className={check.status}>
          <h3>
            {TITLES[check.id]} <span>{STATUS[check.status]}</span>
          </h3>
          <p>{readableDates(check.message)}</p>
          {check.id === "liability" && check.status === "unclear" && Boolean(result.conflict?.length) && (
            <>
              <p>Your policy shows different liability amounts:</p>
              <ul>
                {result.conflict!.map((line, index) => (
                  <li key={index}>
                    Page {line.page}: {line.text}
                  </li>
                ))}
              </ul>
            </>
          )}
          {check.id === "liability" && check.status === "fail" && onTryCorrected && (
            <button className="primary" onClick={onTryCorrected}>Try the corrected policy</button>
          )}
          {check.confirmedByPerson && isUsable(check.id, facts) && <p className="label">Confirmed by you</p>}
          {(check.status === "unclear" || check.confirmedByPerson) && <TypeValue id={check.id} onType={onType} />}
        </article>
      ))}

      {endsEarly && (
        <p className="panel reminder">
          This policy ends {readableDates(endsEarly)}, before your lease does. Send the renewed copy by then.
        </p>
      )}
    </section>
  );
}
