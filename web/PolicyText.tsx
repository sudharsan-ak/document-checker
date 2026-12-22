// The real lines from the PDF, with the quoted ones highlighted.
import { useState } from "react";
import { checkDocument } from "../checks/checks.ts";
import type { PolicyFacts, Status } from "../checks/types.ts";
import type { ApiResult } from "../server/apiTypes.ts";
import { toRequirements, type Form } from "./form.ts";

const tidy = (text: string) => text.replace(/\s+/g, " ").trim();
// When one line supports two checks, the worse status wins.
const RANK: Record<Status, number> = { skipped: 0, pass: 1, unclear: 2, fail: 3 };
const TAG: Record<Status, string> = { skipped: "", pass: "Passed", unclear: "Check", fail: "Failed" };

interface Props {
  form: Form;
  complete: boolean;
  result: ApiResult;
  typed: Partial<PolicyFacts>;
}

export function PolicyText({ form, complete, result, typed }: Props) {
  const [showAll, setShowAll] = useState(false);
  const marks = new Map<string, Status>();
  const mark = (line: string, status: Status) => {
    const key = tidy(line);
    if (RANK[status] > RANK[marks.get(key) ?? "skipped"]) marks.set(key, status);
  };

  if (result.facts) {
    const report = checkDocument(toRequirements(form), { ...result.facts, ...typed });
    for (const check of report.checks) check.quote?.split("\n").forEach((line) => mark(line, check.status));
  }
  // Amounts that disagree: point at those lines only.
  // Liability not found at all: point at every line that mentions it.
  if (result.conflict?.length) {
    for (const line of result.conflict) mark(line.text, "unclear");
  } else if (!result.facts?.liability) {
    for (const line of result.lines) if (/liability/i.test(line.text)) mark(line.text, "unclear");
  }

  // No highlights or labels until the requirements are complete.
  if (!complete) marks.clear();

  // A long policy starts with the pages the AI read, plus any page with a highlight.
  const { pagesRead = [], pageCount = 0 } = result;
  const long = pagesRead.length > 0 && pagesRead.length < pageCount;
  const wanted = new Set([
    ...pagesRead,
    ...result.lines.filter((line) => marks.has(tidy(line.text))).map((line) => line.page),
  ]);
  const lines = long && !showAll ? result.lines.filter((line) => wanted.has(line.page)) : result.lines;

  return (
    <section className="panel paper" aria-label="Text read from your PDF">
      {result.lines.length === 0 && <p>No readable text in this PDF. It is probably a scan. Type the values on the right.</p>}
      {long && (
        <button type="button" onClick={() => setShowAll(!showAll)}>
          {showAll ? "Show fewer pages" : "Show all pages"}
        </button>
      )}
      {lines.map((line, index) => {
        const status = marks.get(tidy(line.text));
        return (
          <div key={index}>
            {line.page !== lines[index - 1]?.page && <h3>Page {line.page}</h3>}
            <p className={status ? `mark ${status}` : ""}>
              {line.text}
              {status && <span className="tag">{TAG[status]}</span>}
            </p>
          </div>
        );
      })}
      {result.lines.length > 0 && <p className="note">Text read from your PDF.{complete && " Highlighted lines are the ones used."}</p>}
    </section>
  );
}
