// Writes made-up policy PDFs and samples/expected.json. Run: npm run samples
import { createWriteStream, mkdirSync, writeFileSync } from "node:fs";
import { finished } from "node:stream/promises";
import PDFDocument from "pdfkit";

const OUT = new URL("../samples/", import.meta.url);

const requirements = {
  tenantName: "Jordan Lee",
  address: "123 Main Street, Apt 204, Dallas, TX 75201",
  minLiability: 100_000,
  activeOn: "2027-01-01",
  leaseEnds: "2027-12-31",
  interestedParty: "Maple Court Apartments",
};

const shared = {
  name: "Jordan Lee",
  street: "123 Main Street, Apt 204",
  city: "Dallas, TX 75201",
  start: "03/15/2026",
  end: "03/15/2027",
  liability: "$100,000",
  property: "$100,000",
  medical: "$5,000",
  deductible: "$500",
  party: "Maple Court Apartments",
};

type Policy = typeof shared;
type Layout = (doc: PDFKit.PDFDocument, p: Policy) => void;

// ---- Layout 1: declarations page with "label: value" rows ----
const hollowbrook: Layout = (doc, p) => {
  doc.font("Helvetica-Bold").fontSize(18).text("Hollowbrook Mutual Insurance");
  doc.fontSize(13).text("Renters Insurance Declarations").moveDown();
  doc.font("Helvetica").fontSize(11);
  const row = (label: string, value: string) => doc.text(`${label}: ${value}`).moveDown(0.3);
  row("Policy number", "HM-RN-000000");
  row("Named insured", p.name);
  row("Insured location", `${p.street}, ${p.city}`);
  row("Policy period", `${p.start} to ${p.end}`);
  doc.moveDown().font("Helvetica-Bold").text("Coverages").font("Helvetica").moveDown(0.3);
  row("Personal property", p.property);
  row("Personal liability", p.liability);
  row("Medical payments to others", p.medical);
  row("Deductible", p.deductible);
  doc.moveDown();
  row("Interested party", p.party);
};

// ---- Layout 2: coverage table with lettered coverages, city on its own line ----
const cedarVale: Layout = (doc, p) => {
  doc.rect(50, 50, 512, 46).fill("#1f4d3a");
  doc.fillColor("#ffffff").font("Times-Bold").fontSize(19).text("CEDAR VALE ASSURANCE", 62, 65);
  doc.fillColor("#000000").fontSize(13).text("HO-4 Tenant Policy Summary", 50, 115);
  doc.font("Times-Roman").fontSize(11);
  doc.text("Policyholder", 50, 145).text(p.name, 50, 160);
  doc.text("Residence premises", 320, 145).text(p.street, 320, 160).text(p.city, 320, 175);
  doc.text(`Effective ${p.start} through ${p.end}`, 50, 205);

  doc.font("Times-Bold").text("Coverage", 50, 240).text("Limit", 440, 240);
  doc.moveTo(50, 255).lineTo(562, 255).stroke();
  const rows = [
    ["Coverage C - Personal Property", p.property],
    ["Coverage D - Loss of Use", "$10,000"],
    ["Coverage E - Personal Liability", p.liability],
    ["Coverage F - Medical Payments to Others", p.medical],
    ["All Peril Deductible", p.deductible],
  ];
  doc.font("Times-Roman");
  rows.forEach(([label, value], i) => doc.text(label, 50, 265 + i * 20).text(value, 440, 265 + i * 20));
  doc.text(`Additional interest: ${p.party}`, 50, 385);
};

// ---- Layout 3: certificate letter written in sentences ----
const northwind: Layout = (doc, p) => {
  doc.font("Courier-Bold").fontSize(15).text("Northwind Harbor Insurance Co.", { align: "right" });
  doc.moveDown(2).text("CERTIFICATE OF RENTERS COVERAGE").moveDown();
  doc.font("Courier").fontSize(11);
  doc.text(`This confirms that ${p.name} holds a renters insurance policy for the home at:`).moveDown(0.5);
  doc.text(`${p.street}, ${p.city}`, { indent: 30 }).moveDown();
  doc.text(`Coverage begins ${p.start} and expires ${p.end}.`).moveDown();
  doc.text(`Belongings coverage: ${p.property}`);
  doc.text(`Liability limit: ${p.liability}`);
  doc.text(`Guest medical limit: ${p.medical}`);
  doc.text(`Deductible: ${p.deductible}`).moveDown();
  doc.text(`Interested party: ${p.party}`);
};

// ---- Wrong document type: an auto policy ----
const autoPolicy: Layout = (doc, p) => {
  doc.font("Helvetica-Bold").fontSize(18).text("Redpine Motor Insurance");
  doc.fontSize(13).text("Personal Auto Policy Declarations").moveDown();
  doc.font("Helvetica").fontSize(11);
  const row = (label: string, value: string) => doc.text(`${label}: ${value}`).moveDown(0.3);
  row("Named insured", p.name);
  row("Garaging address", `${p.street}, ${p.city}`);
  row("Policy period", `${p.start} to ${p.end}`);
  row("Vehicle", "2019 sedan, VIN SAMPLE00000000000");
  doc.moveDown();
  row("Bodily injury liability, each person", p.liability);
  row("Property damage liability", "$100,000");
  row("Medical payments", p.medical);
  row("Collision deductible", p.deductible);
  doc.moveDown();
  row("Interested party", p.party);
};

interface Sample {
  id: string;
  layout: Layout;
  changes?: Partial<Policy>;
  pageLabel?: string;
  verdict: "ready" | "needs_fixing" | "check_yourself";
  // Only the checks that should not pass.
  problems?: Record<string, "fail" | "unclear">;
}

const samples: Sample[] = [
  { id: "low-coverage", layout: hollowbrook, changes: { liability: "$50,000" }, verdict: "needs_fixing", problems: { liability: "fail" } },
  { id: "low-coverage-corrected", layout: hollowbrook, verdict: "ready" },
  { id: "same-address", layout: cedarVale, changes: { street: "123 Main St #204" }, verdict: "ready" },
  { id: "wrong-unit", layout: cedarVale, changes: { street: "123 Main Street, Unit 240" }, verdict: "needs_fixing", problems: { address: "fail" } },
  { id: "no-unit", layout: northwind, changes: { street: "123 Main Street" }, verdict: "check_yourself", problems: { address: "unclear" } },
  { id: "missing-amount", layout: northwind, changes: { liability: "see attached page" }, pageLabel: "Page 1 of 2", verdict: "check_yourself", problems: { liability: "unclear" } },
  { id: "expired", layout: hollowbrook, changes: { start: "03/15/2025", end: "03/15/2026" }, verdict: "needs_fixing", problems: { dates: "fail" } },
  { id: "wrong-address", layout: northwind, changes: { street: "125 Main Street, Apt 204" }, verdict: "needs_fixing", problems: { address: "fail" } },
  { id: "car-insurance", layout: autoPolicy, verdict: "needs_fixing", problems: { policyType: "fail" } },
];

async function write(sample: Sample) {
  // A fixed date keeps the files identical between runs.
  const doc = new PDFDocument({ size: "LETTER", margin: 50, info: { CreationDate: new Date("2026-01-01T00:00:00Z") } });
  const stream = doc.pipe(createWriteStream(new URL(`${sample.id}.pdf`, OUT)));
  sample.layout(doc, { ...shared, ...sample.changes });

  doc.font("Helvetica-Bold").fontSize(10).fillColor("#b00020");
  doc.text("SAMPLE DOCUMENT - made-up data, not a real policy", 50, 700, { lineBreak: false });
  if (sample.pageLabel) doc.fillColor("#000000").text(sample.pageLabel, 500, 720, { lineBreak: false });

  doc.end();
  await finished(stream);
}

mkdirSync(OUT, { recursive: true });
for (const sample of samples) await write(sample);

const expected = samples.map(({ id, verdict, problems = {} }) => ({ file: `${id}.pdf`, verdict, problems }));
writeFileSync(new URL("expected.json", OUT), `${JSON.stringify({ requirements, samples: expected }, null, 2)}\n`);
console.log(`Wrote ${samples.length} PDFs and expected.json`);
