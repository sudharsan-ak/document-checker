import { useRef, useState, type FormEvent } from "react";
import type { PolicyFacts } from "../checks/types.ts";
import expected from "../samples/expected.json";
import type { ApiResult } from "../server/apiTypes.ts";
import { EMPTY, formErrors, type Form } from "./form.ts";
import { money } from "./format.ts";
import { MoreSamples } from "./MoreSamples.tsx";
import { PolicyText } from "./PolicyText.tsx";
import { RequirementFields } from "./RequirementFields.tsx";
import { Results } from "./Results.tsx";

const MAIN_SAMPLES = [
  ["low-coverage", "Low coverage"],
  ["same-address", "Same address"],
  ["missing-amount", "Missing amount"],
];
const MORE_SAMPLES = [
  ["low-coverage-corrected", "Corrected policy"],
  ["wrong-unit", "Wrong unit"],
  ["no-unit", "No unit"],
  ["expired", "Expired"],
  ["wrong-address", "Wrong address"],
  ["car-insurance", "Car insurance"],
];

const NO_FACTS: PolicyFacts = {
  policyType: null,
  insuredName: null,
  address: null,
  liability: null,
  period: null,
  interestedParties: null,
};

const SAMPLE_FORM: Form = { ...expected.requirements, minLiability: money(expected.requirements.minLiability) };

export function App() {
  const [form, setForm] = useState<Form>(EMPTY);
  const [file, setFile] = useState<File | null>(null);
  const [result, setResult] = useState<ApiResult | null>(null);
  const [typed, setTyped] = useState<Partial<PolicyFacts>>({}); // values a person supplied
  const [sample, setSample] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [submitted, setSubmitted] = useState(false);

  // Each analysis gets a number. A reply that arrives after "Start over" is ignored.
  const latest = useRef(0);
  const [round, setRound] = useState(0);

  const errors = formErrors(form);
  const complete = Object.keys(errors).length === 0;

  async function analyzeFile(pdf: Blob) {
    const mine = ++latest.current;
    setBusy(true);
    setError("");
    try {
      const response = await fetch("/api/analyze", {
        method: "POST",
        headers: { "Content-Type": "application/pdf" },
        body: pdf,
      });
      const body = await response.json();
      if (mine !== latest.current) return;
      setTyped({});
      setRound(mine);
      if (response.ok) setResult(body);
      // A scan has no text to read, so the person types the values instead.
      else if (body.code === "no_text") setResult({ source: "unavailable", lines: [], facts: null });
      else {
        setResult(null);
        setError(body.message);
      }
    } catch {
      if (mine !== latest.current) return;
      setResult(null);
      setError("Could not reach the server. Try again.");
    } finally {
      if (mine === latest.current) setBusy(false);
    }
  }

  async function trySample(id: string) {
    setSample(id);
    setForm(SAMPLE_FORM);
    setSubmitted(false);
    setBusy(true);
    const before = latest.current;
    try {
      const response = await fetch(`/samples/${id}.pdf`);
      if (!response.ok) throw new Error();
      const pdf = new File([await response.blob()], `${id}.pdf`, { type: "application/pdf" });
      if (before !== latest.current) return;
      setFile(pdf);
      await analyzeFile(pdf);
    } catch {
      if (before !== latest.current) return;
      setResult(null);
      setError("Could not load the sample.");
      setBusy(false);
    }
  }

  function submit(event: FormEvent) {
    event.preventDefault();
    setSubmitted(true);
    if (!file) return setError("Add your insurance PDF first.");
    if (complete) void analyzeFile(file);
  }

  function choose(pdf: File | undefined) {
    if (!pdf) return;
    setFile(pdf);
    setSample("");
    setError("");
  }

  // Keeps the requirements, for trying another document against the same apartment.
  function uploadAnother() {
    setResult(null);
    setFile(null);
    setSample("");
    setError("");
  }

  // Back to an empty start screen. Nothing from the last document is kept.
  function startOver() {
    latest.current++;
    uploadAnother();
    setForm(EMPTY);
    setTyped({});
    setSubmitted(false);
    setBusy(false);
  }

  const sampleButton = ([id, label]: string[]) => (
    <button key={id} type="button" className={id === sample ? "chosen" : ""} disabled={busy} onClick={() => trySample(id)}>
      {label}
    </button>
  );

  const samples = (
    <div className="samples">
      <span>Try a sample</span>
      {MAIN_SAMPLES.map(sampleButton)}
      <MoreSamples>{MORE_SAMPLES.map(sampleButton)}</MoreSamples>
    </div>
  );

  return (
    <>
      <header>
        <button type="button" className="title" onClick={startOver}>Document checker</button>
        <span>Use sample documents only</span>
        {result && samples}
      </header>

      {!result ? (
        <main className="start">
          <h1>Does your renters insurance meet the requirements?</h1>
          <p>Upload your policy and enter what your apartment requires.</p>
          {samples}
          <form className="panel" onSubmit={submit} noValidate>
            <label
              className="drop"
              onDragOver={(e) => e.preventDefault()}
              onDrop={(e) => {
                e.preventDefault();
                choose(e.dataTransfer.files[0]);
              }}
            >
              <span>
                <b>Add your insurance PDF</b>
                {file ? file.name : "Drop it here or choose a file. Use the page that lists your coverage and dates."}
              </span>
              <span className="button">Choose PDF</span>
              <input type="file" accept="application/pdf,.pdf" onChange={(e) => choose(e.target.files?.[0])} />
            </label>
            <h2>What your apartment requires</h2>
            <RequirementFields form={form} errors={submitted ? errors : {}} onChange={setForm} />
            {error && <p className="error" role="alert">{error}</p>}
            <button className="primary" disabled={busy}>{busy ? "Reading your PDF..." : "Check document"}</button>
            <p className="note">
              The text of your PDF, including your name and address, is sent to Groq, an AI service, to find the details.
              Your file is not saved.
            </p>
          </form>
        </main>
      ) : (
        <main className="columns">
          <form onSubmit={submit} noValidate>
            <h2>Your apartment requires</h2>
            <RequirementFields form={form} errors={errors} onChange={setForm} />
            <button className="primary" disabled={busy}>{busy ? "Reading your PDF..." : "Check document"}</button>
            <button type="button" disabled={busy} onClick={uploadAnother}>Upload another PDF</button>
            <button type="button" onClick={startOver}>Start over</button>
            <p className="note">PDF text, including name and address, is sent to Groq.</p>
          </form>
          {/* The last document's result must never sit next to a new one. */}
          {busy ? (
            <div className="banner reading" role="status">
              <h2>Reading your PDF...</h2>
            </div>
          ) : (
            <>
              <PolicyText key={`text-${round}`} form={form} complete={complete} result={result} typed={typed} />
              <Results
                key={round}
                form={form}
                complete={complete}
                result={result}
                facts={{ ...NO_FACTS, ...result.facts, ...typed }}
                onType={(change) => setTyped((old) => ({ ...old, ...change }))}
                onTryCorrected={sample === "low-coverage" ? () => trySample("low-coverage-corrected") : undefined}
              />
            </>
          )}
        </main>
      )}
    </>
  );
}
