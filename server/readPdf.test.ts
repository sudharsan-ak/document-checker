import { test } from "node:test";
import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import PDFDocument from "pdfkit";
import { MAX_BYTES, readPdf } from "./readPdf.ts";

const sample = async (id: string) => {
  const lines = await readPdf(await readFile(new URL(`../samples/${id}.pdf`, import.meta.url)));
  return lines.map((line) => line.text);
};

// Builds a small PDF in memory.
function makePdf(options: PDFKit.PDFDocumentOptions, text?: string): Promise<Buffer> {
  return new Promise((resolve) => {
    const doc = new PDFDocument(options);
    const chunks: Buffer[] = [];
    doc.on("data", (chunk) => chunks.push(chunk));
    doc.on("end", () => resolve(Buffer.concat(chunks)));
    if (text) doc.text(text);
    else doc.rect(50, 50, 200, 200).fill("#000000"); // a picture, no text
    doc.end();
  });
}

const START = "03/15/2026";
const END = "03/15/2027";
const HOME = "123 Main Street, Apt 204";

// id, address as written, start, end, liability wording
const cases = [
  ["low-coverage", HOME, START, END, "Personal liability"],
  ["low-coverage-corrected", HOME, START, END, "Personal liability"],
  ["expired", HOME, "03/15/2025", "03/15/2026", "Personal liability"],
  ["same-address", "123 Main St #204", START, END, "Coverage E - Personal Liability"],
  ["wrong-unit", "123 Main Street, Unit 240", START, END, "Coverage E - Personal Liability"],
  ["no-unit", "123 Main Street,", START, END, "Liability limit"],
  ["missing-amount", HOME, START, END, "Liability limit"],
  ["wrong-address", "125 Main Street, Apt 204", START, END, "Liability limit"],
  ["car-insurance", HOME, START, END, "Bodily injury liability"],
];

for (const [id, address, start, end, liability] of cases) {
  test(`${id}: name, address, period and liability wording are in the lines`, async () => {
    const lines = await sample(id);
    for (const wanted of ["Jordan Lee", address, "Dallas, TX 75201", liability]) {
      assert.ok(lines.some((line) => line.includes(wanted)), `missing "${wanted}"`);
    }
    assert.ok(lines.some((line) => line.includes(start) && line.includes(end)), "period not on one line");
  });
}

test("same-address: Coverage E and its amount share a line", async () => {
  const line = (await sample("same-address")).find((l) => l.includes("Coverage E"));
  assert.equal(line, "Coverage E - Personal Liability | $100,000");
});

test("low-coverage: liability is paired with $50,000, not $100,000", async () => {
  const line = (await sample("low-coverage")).find((l) => l.includes("Personal liability"));
  assert.match(line ?? "", /\$50,000/);
  assert.doesNotMatch(line ?? "", /\$100,000/);
});

test("missing-amount: no amount on the liability line", async () => {
  const lines = await sample("missing-amount");
  assert.doesNotMatch(lines.find((l) => l.includes("Liability limit")) ?? "$", /\$/);
  assert.match(lines.find((l) => l.includes("Belongings coverage")) ?? "", /\$100,000/);
});

test("lines carry page numbers", async () => {
  const lines = await readPdf(await makePdf({}, "first page"));
  assert.deepEqual(lines, [{ page: 1, text: "first page" }]);
});

test("errors", async () => {
  const rejects = (data: Uint8Array, code: string) => assert.rejects(readPdf(data), { code });
  await rejects(Buffer.from("just a text file"), "not_pdf");
  await rejects(new Uint8Array(0), "not_pdf");
  await rejects(await makePdf({}), "no_text");
  await rejects(await makePdf({ userPassword: "secret" }, "hidden"), "password");
  await rejects(Buffer.from("%PDF-1.7\nnot really a pdf"), "damaged");
  await rejects(new Uint8Array(MAX_BYTES + 1), "too_large");
});
