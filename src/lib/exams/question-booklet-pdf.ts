import { PDFDocument, StandardFonts, rgb, type PDFFont } from "pdf-lib";
import sharp from "sharp";
import { questionTables } from "@/lib/questions/question-tables";
import type { DiagramSpec, ExamRecord } from "@/types/domain";
import { printableDiagramSvg } from "./diagram-svg";

const PAGE_WIDTH = 595.28;
const PAGE_HEIGHT = 841.89;
const MARGIN = 42;
const TEXT_WIDTH = PAGE_WIDTH - 2 * MARGIN;
const FIGURE_HEIGHT = 210;
const FIGURE_SPACE = FIGURE_HEIGHT + 32;

function printableText(text: string): string {
  return text
    .replace(/\${1,2}/g, "")
    .replace(/\\(?:dfrac|tfrac|frac)\{([^{}]+)\}\{([^{}]+)\}/g, "($1)/($2)")
    .replace(/\\sqrt\{([^{}]+)\}/g, "sqrt($1)")
    .replace(/\\(?:text|mathrm|mathbf|operatorname)\{([^{}]+)\}/g, "$1")
    .replace(/\\(?:left|right)\b/g, "")
    .replace(/\\(?:times|cdot)\b/g, " x ")
    .replace(/\\(?:rightarrow|to)\b/g, " -> ")
    .replace(/\\(?:leq|geq|neq)\b/g, (value) => ({ "\\leq": "<=", "\\geq": ">=", "\\neq": "!=" })[value] ?? value)
    .replace(/\^\s*(?:\{\s*\\circ\s*\}|\\circ\b)|\\degree\b/g, "°")
    .replace(/\\([a-zA-Z]+)/g, "$1")
    .replace(/\\[,;! ]/g, " ")
    .replace(/Δ/g, "Delta")
    .replace(/α/g, "alpha")
    .replace(/β/g, "beta")
    .replace(/γ/g, "gamma")
    .replace(/θ/g, "theta")
    .replace(/λ/g, "lambda")
    .replace(/μ|µ/g, "mu")
    .replace(/π/g, "pi")
    .replace(/Ω/g, "ohm")
    .replace(/→/g, "->")
    .replace(/⇌/g, "<=>")
    .replace(/≤/g, "<=")
    .replace(/≥/g, ">=")
    .replace(/≠/g, "!=")
    .replace(/[−–]/g, "-")
    .replace(/[×·⋅]/g, " x ")
    .replace(/÷/g, "/")
    .replace(/√/g, "sqrt ")
    .replace(/[₀-₉]+/g, (digits) => "_" + Array.from(digits, (digit) => digit.charCodeAt(0) - 0x2080).join(""))
    .replace(/[⁰¹²³⁴⁵⁶⁷⁸⁹⁺⁻]+/g, (script) => "^" + script.normalize("NFKC").replace(/−/g, "-"))
    .replace(/[“”]/g, '"')
    .replace(/[‘’]/g, "'")
    .replace(/[^\x20-\x7E\xA0-\xFF\s]/g, "?");
}

function wrapText(text: string, font: PDFFont, size: number, width: number): string[] {
  return printableText(text).split(/\r?\n/).flatMap((paragraph) => {
    const lines: string[] = [];
    let line = "";
    for (let word of paragraph.trim().split(/\s+/)) {
      const candidate = line ? line + " " + word : word;
      if (font.widthOfTextAtSize(candidate, size) <= width) {
        line = candidate;
        continue;
      }

      if (line) lines.push(line);
      line = "";
      while (word && font.widthOfTextAtSize(word, size) > width) {
        let end = 1;
        while (font.widthOfTextAtSize(word.slice(0, end + 1), size) <= width) end++;
        lines.push(word.slice(0, end));
        word = word.slice(end);
      }
      line = word;
    }
    lines.push(line);
    return lines;
  });
}

export async function generateQuestionBookletPdf(
  exam: Pick<ExamRecord, "id" | "bookletCode" | "assignedDate" | "questions" | "totalQuestions" | "totalMarks" | "paperMode">,
) {
  const pdf = await PDFDocument.create();
  const normal = await pdf.embedFont(StandardFonts.Helvetica);
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold);
  const diagrams = new Map<string, Awaited<ReturnType<typeof pdf.embedPng>>>();
  const ink = rgb(0.12, 0.12, 0.12);
  const border = rgb(0.72, 0.72, 0.72);
  const draw = (value: string, x: number, baseline: number, font: PDFFont, size: number) =>
    page.drawText(value, { x, y: baseline, size, font, color: ink });
  const newPage = () => {
    const next = pdf.addPage([PAGE_WIDTH, PAGE_HEIGHT]);
    next.drawText(printableText(exam.bookletCode), { x: MARGIN, y: 24, size: 8, font: normal, color: ink });
    next.drawText(String(pdf.getPageCount()), { x: PAGE_WIDTH - MARGIN - 12, y: 24, size: 8, font: normal, color: ink });
    return next;
  };
  let page = newPage();
  let y = PAGE_HEIGHT - MARGIN;
  const reserve = (height: number) => {
    if (y - height >= MARGIN) return;
    page = newPage();
    y = PAGE_HEIGHT - MARGIN;
  };
  const text = (value: string, x = MARGIN, font = normal, size = 10) => {
    for (const line of wrapText(value, font, size, PAGE_WIDTH - MARGIN - x)) {
      reserve(size + 4);
      draw(line, x, y - size, font, size);
      y -= size + 4;
    }
  };
  const table = (headers: string[], rows: string[][]) => {
    if (headers.length === 0) return;
    const columnWidth = TEXT_WIDTH / headers.length;
    const size = 9;
    const lineHeight = 12;
    const printRow = (cells: string[], font: PDFFont) => {
      const lines = headers.map((_, i) => wrapText(cells[i] ?? "", font, size, columnWidth - 12));
      const lineCount = Math.max(...lines.map((column) => column.length));
      const linesPerPage = Math.floor((PAGE_HEIGHT - 2 * MARGIN - 10) / lineHeight);
      for (let offset = 0; offset < lineCount; offset += linesPerPage) {
        const count = Math.min(linesPerPage, lineCount - offset);
        const height = count * lineHeight + 8;
        reserve(height);
        lines.forEach((column, i) => {
          const x = MARGIN + i * columnWidth;
          page.drawRectangle({ x, y: y - height, width: columnWidth, height, borderColor: border, borderWidth: 0.5 });
          column.slice(offset, offset + count).forEach((line, j) => draw(line, x + 6, y - 13 - j * lineHeight, font, size));
        });
        y -= height;
      }
    };
    reserve(42);
    printRow(headers, bold);
    rows.forEach((row) => printRow(row, normal));
    y -= 6;
  };
  const figure = async (spec: DiagramSpec, x: number) => {
    const key = JSON.stringify(spec);
    let image = diagrams.get(key);
    if (!image) {
      const png = await sharp(Buffer.from(printableDiagramSvg(spec)), { density: 144 }).png().toBuffer();
      image = await pdf.embedPng(png);
      diagrams.set(key, image);
    }
    const { width, height } = image.scaleToFit(310, FIGURE_HEIGHT);
    reserve(height + 32);
    if (spec.title) text(spec.title, x, bold, 9);
    reserve(height + 5);
    page.drawImage(image, { x, y: y - height, width, height });
    y -= height + 5;
    if (spec.caption) text(spec.caption, x, normal, 9);
  };

  text("KAVITHA NEET AI | QUESTION BOOKLET", MARGIN, bold, 14);
  text(exam.id + " | " + exam.assignedDate + " | " + exam.totalQuestions + " Questions | " + exam.totalMarks + " Marks (+4 / -1 / 0)");
  if (exam.paperMode) text(exam.paperMode === "revision" ? "REVISION MOCK - Includes previously assigned questions" : "FRESH BENCHMARK");
  y -= 12;

  for (const question of exam.questions) {
    const stem = "Q" + question.questionNumber + ". [" + question.subject + "] " + question.stem;
    const openingHeight = question.diagramSpec ? wrapText(stem, bold, 10, TEXT_WIDTH).length * 14 + FIGURE_SPACE : 84;
    reserve(Math.min(openingHeight, PAGE_HEIGHT - 2 * MARGIN));
    text(stem, MARGIN, bold);
    if (question.assertionText) text("Assertion (A)  " + question.assertionText);
    if (question.reasonText) text("Reason (R)  " + question.reasonText);
    for (const { headers, rows } of questionTables(question)) table(headers, rows);
    if (question.diagramSpec) await figure(question.diagramSpec, MARGIN);
    for (const option of question.options) {
      if (option.diagramSpec) reserve(265);
      text("(" + option.index + ") " + option.text, MARGIN + 14);
      if (option.diagramSpec) await figure(option.diagramSpec, MARGIN + 24);
    }
    y -= 10;
  }

  return pdf.save();
}
