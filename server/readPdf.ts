// Turns a PDF into lines of text. Works entirely in memory: nothing is written to disk.
import { fileURLToPath } from "node:url";
import { getDocument } from "pdfjs-dist/legacy/build/pdf.mjs";

export const MAX_BYTES = 10 * 1024 * 1024;

// pdfjs needs a folder path that ends in a forward slash, also on Windows.
const FONTS = fileURLToPath(new URL("../node_modules/pdfjs-dist/standard_fonts/", import.meta.url)).replaceAll("\\", "/");

export interface Line {
  page: number;
  text: string;
}

const MESSAGES = {
  too_large: "This file is over 10 MB.",
  not_pdf: "This file is not a PDF.",
  password: "This PDF is password protected. Upload a copy without a password.",
  damaged: "This PDF is damaged and could not be opened.",
  no_text: "No readable text in this PDF. It is probably a scan.",
};

export class PdfError extends Error {
  code: keyof typeof MESSAGES;
  constructor(code: keyof typeof MESSAGES) {
    super(MESSAGES[code]);
    this.name = "PdfError";
    this.code = code;
  }
}

// One piece of text and where it sits. y grows upward in a PDF.
interface Piece {
  str: string;
  x: number;
  y: number;
  width: number;
  height: number;
}

function toLines(pieces: Piece[]): string[] {
  // 1. Top to bottom. Pieces at about the same height belong to one row.
  const rows: Piece[][] = [];
  for (const piece of [...pieces].sort((a, b) => b.y - a.y)) {
    const row = rows.at(-1);
    if (row && Math.abs(row[0].y - piece.y) <= piece.height / 2) row.push(piece);
    else rows.push([piece]);
  }

  // 2. Left to right. The size of the gap decides what goes between two pieces.
  return rows.map((row) => {
    let text = "";
    let end = 0;
    for (const piece of row.sort((a, b) => a.x - b.x)) {
      const gap = piece.x - end;
      if (text && gap > piece.height * 2) text += " | ";
      else if (text && gap > piece.height * 0.15) text += " ";
      text += piece.str;
      end = piece.x + piece.width;
    }
    return text.replace(/\s+/g, " ").trim();
  });
}

export async function readPdf(data: Uint8Array): Promise<Line[]> {
  return (await readDocument(data)).lines;
}

// Also reports how many pages the file has, including pages with no text.
export async function readDocument(data: Uint8Array): Promise<{ lines: Line[]; pageCount: number }> {
  if (data.byteLength > MAX_BYTES) throw new PdfError("too_large");
  // A PDF announces itself near the start of the file.
  if (!Buffer.from(data.subarray(0, 1024)).includes("%PDF-")) throw new PdfError("not_pdf");

  const task = getDocument({
    data: new Uint8Array(data), // a copy, because pdfjs takes ownership of the bytes
    standardFontDataUrl: FONTS,
    verbosity: 0,
  });

  try {
    const pdf = await task.promise;
    const lines: Line[] = [];
    for (let page = 1; page <= pdf.numPages; page++) {
      const content = await (await pdf.getPage(page)).getTextContent();
      const pieces: Piece[] = [];
      for (const item of content.items) {
        if (!("str" in item) || !item.str.trim()) continue;
        const [, , , , x, y] = item.transform;
        pieces.push({ str: item.str, x, y, width: item.width, height: item.height });
      }
      for (const text of toLines(pieces)) lines.push({ page, text });
    }
    if (lines.length === 0) throw new PdfError("no_text");
    return { lines, pageCount: pdf.numPages };
  } catch (error) {
    if (error instanceof PdfError) throw error;
    if (error instanceof Error && error.name === "PasswordException") throw new PdfError("password");
    throw new PdfError("damaged");
  } finally {
    await task.destroy();
  }
}
