import sharp from "sharp";
import { writeFile } from "node:fs/promises";
import { decodePDFRawStream, PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { generateStandardOMRPdf } from "@/lib/omr/omr-pdf-generator";
import { preprocessOMRPage, preprocessOfficialSinglePageOMR } from "@/lib/omr/omr-processor";
import { recognizeKavithaPage } from "@/lib/omr/kavitha-page-reader";
import { KAVITHA_OMR_PAGE as layout } from "@/lib/omr/kavitha-page-geometry";
import { OMRRecognitionSectionSchema } from "@/schemas/ai-schemas";
import { generateQuestionBookletPdf } from "@/lib/exams/question-booklet-pdf";
import { printableDiagramSvg } from "@/lib/exams/diagram-svg";
import { validateDiagramSpec } from "@/lib/diagrams/diagram-validator";
import type { DiagramSpec, ExamPaperQuestion } from "@/types/domain";

describe("Printable question booklet", () => {
  it("prints matching tables, assertion and reason, and both stem and answer-option diagrams", async () => {
    const question = {
      questionNumber: 1,
      subject: "Physics",
      stem: "Interpret the circuit, then use the table to evaluate the force statements.",
      assertionText: "The acceleration is constant.",
      reasonText: "The net force remains constant.",
      matchPairs: { left: ["A. Time", "B. Speed"], right: ["P. m/s", "Q. s"] },
      tableData: { headers: ["Time (s)", "Speed (m/s)"], rows: [["0", "4"], ["2", "8"]] },
      diagramSpec: {
        type: "series_resistor", title: "Circuit A", caption: "The series arrangement",
        components: [{ resistance: 3 }, { resistance: 6 }],
      },
      options: [
        { index: 1, text: "Graph A", diagramSpec: { type: "motion_graph", points: [{ x: 0, y: 4 }, { x: 2, y: 8 }] } },
        { index: 2, text: "Graph B" },
        { index: 3, text: "Graph C" },
        { index: 4, text: "Graph D" },
      ],
    } as ExamPaperQuestion;
    const bytes = await generateQuestionBookletPdf({
      id: "mock_pdf", bookletCode: "MOCK-A", assignedDate: "2026-12-07",
      totalQuestions: 180, totalMarks: 720, questions: [question],
    });
    if (process.env.NEET_BOOKLET_TEST_PREVIEW) await writeFile(process.env.NEET_BOOKLET_TEST_PREVIEW, bytes);
    const document = await PDFDocument.load(bytes);
    const [page] = document.getPages();
    expect(page.node.Resources()?.lookup(PDFName.of("XObject"), PDFDict).keys()).toHaveLength(2);
    const contents = page.node.lookup(PDFName.of("Contents"), PDFArray);
    const tokens = Array.from({ length: contents.size() }, (_, i) =>
      Buffer.from(decodePDFRawStream(contents.lookup(i, PDFRawStream)).decode()).toString(),
    ).join("");
    for (const label of ["Assertion (A)", "Reason (R)", "Column I", "Time (s)", "(1) Graph A", "(4) Graph D"]) {
      expect(tokens.toLowerCase()).toContain(Buffer.from(label).toString("hex").toLowerCase());
    }
  });

  it("keeps a diagram with its preceding stem near a page break and prints degree notation", async () => {
    const options = [1, 2, 3, 4].map((index) => ({ index, text: String(index) }));
    const questions = Array.from({ length: 6 }, (_, index) => ({
      questionNumber: index + 1, subject: "Physics", stem: "Evaluate this statement.", options,
    })) as ExamPaperQuestion[];
    questions.push({
      questionNumber: 7, subject: "Physics", stem: "A projectile is launched at 30^{\\circ}.", options,
      diagramSpec: { type: "motion_graph", title: "Projectile plot", points: [{ x: 0, y: 0 }, { x: 2, y: 8 }] },
    } as ExamPaperQuestion);
    const document = await PDFDocument.load(await generateQuestionBookletPdf({
      id: "figure_break", bookletCode: "TEST-A", assignedDate: "2026-12-07",
      totalQuestions: 180, totalMarks: 720, questions,
    }));
    const [, diagramPage] = document.getPages();
    expect(diagramPage.node.Resources()?.lookup(PDFName.of("XObject"), PDFDict).keys()).toHaveLength(1);
    const contents = diagramPage.node.lookup(PDFName.of("Contents"), PDFArray);
    const stream = Buffer.from(decodePDFRawStream(contents.lookup(0, PDFRawStream)).decode()).toString();
    expect(stream.toLowerCase()).toContain(Buffer.from("Q7. [Physics] A projectile is launched at 30°.", "latin1").toString("hex"));
  });

  it("escapes diagram labels when converting the shared graphic to XML", () => {
    const svg = printableDiagramSvg({
      type: "motion_graph", axes: { xLabel: "A < B & C", yLabel: "Y" }, points: [{ x: 0, y: 0 }, { x: 2, y: 5 }],
    });
    expect(svg).toContain("A &lt; B &amp; C");
    expect(svg).toContain("font-size=");
  });

  it("draws a molecular double bond and rejects links that lack real endpoints", () => {
    const diagram = {
      type: "molecular_structure",
      title: "Ethene",
      points: [{ x: 30, y: 50, label: "H₂C" }, { x: 70, y: 50, label: "CH₂" }],
      links: [{ from: 0, to: 1, style: "double" }],
    } satisfies DiagramSpec;
    expect(validateDiagramSpec(diagram).valid).toBe(true);
    expect(printableDiagramSvg(diagram).match(/<line /g)).toHaveLength(2);
    expect(validateDiagramSpec({ ...diagram, links: [{ from: 0, to: 3, style: "double" }] }).valid).toBe(false);
  });
});

describe("OMR PDF Generation & Sharp Image Preprocessing Integration", () => {
  it("reads the numbered grid from its four corner squares without Gemini and flags double marks", async () => {
    const marked = new Map([[1, [2]], [23, [4]], [46, [1, 3]], [91, [4]], [180, [3]]]);
    let print = "";
    for (const x of [layout.markerLeft, layout.width - layout.markerLeft]) {
      for (const y of [layout.markerTop, layout.height - layout.markerBottomInset]) {
        print += `<rect x="${x - 5}" y="${y - 5}" width="10" height="10"/>`;
      }
    }
    const markersOnly = print;
    for (let q = 1; q <= 180; q++) {
      const col = Math.floor((q - 1) / 45);
      const row = (q - 1) % 45;
      const y = layout.gridTop + layout.headerHeight + layout.firstRowInset + row * layout.rowStep;
      const origin = layout.gridLeft + col * (layout.columnWidth + layout.columnGap) + layout.firstBubbleInset;
      for (let option = 1; option <= 4; option++) {
        const x = origin + (option - 1) * layout.bubbleStep;
        const filled = marked.get(q)?.includes(option);
        print += `<circle cx="${x}" cy="${y}" r="${layout.bubbleRadius}" fill="${filled ? "#202034" : "none"}" stroke="#a62569" stroke-width=".75"/>`;
        if (!filled) print += `<text x="${x}" y="${y + 1.5}" fill="#666" font-size="5" text-anchor="middle">${option}</text>`;
      }
    }
    const photograph = (drawing: string) => sharp(Buffer.from(
      `<svg width="1360" height="1840" viewBox="0 0 680 920">
        <rect width="680" height="920" fill="#836950"/>
        <g transform="translate(61,22) rotate(2.8) skewX(-2)">
          <rect width="${layout.width}" height="${layout.height}" fill="#e9e3d1"/>
          ${drawing}
        </g>
      </svg>`
    )).jpeg({ quality: 78 }).toBuffer();
    const result = await recognizeKavithaPage(await photograph(print));
    expect(result?.map(({ selectedOptions }) => selectedOptions)).toEqual(
      Array.from({ length: 180 }, (_, index) => marked.get(index + 1) ?? [])
    );
    expect(result?.[45]).toMatchObject({ status: "multiple_marked", needsReview: true });
    expect(await recognizeKavithaPage(await photograph(markersOnly))).toBeNull();
  });

  it("generates an official 1-page A4 NTA OMR PDF covering all 180 questions", async () => {
    const bytes = await generateStandardOMRPdf({
      examId: "exam_20261206",
      bookletCode: "NS-261206-A",
      studentName: "Test Student",
      assignedDate: "2026-12-06",
    });

    const doc = await PDFDocument.load(bytes);
    expect(doc.getPageCount()).toBe(1);
  });

  it("rejects low-resolution or blank OMR uploads and slices valid 3-column sheets accurately", async () => {
    const tinyBlank = await sharp({
      create: { width: 300, height: 300, channels: 3, background: { r: 255, g: 255, b: 255 } },
    })
      .jpeg()
      .toBuffer();

    const rejectedTiny = await preprocessOMRPage(tinyBlank, 1);
    expect(rejectedTiny.quality.acceptable).toBe(false);

    // Create a crisp synthetic 1800x2540 high-contrast OMR fixture with dark bubble stripes
    const svgSheet = `
      <svg width="1800" height="2540" xmlns="http://www.w3.org/2000/svg">
        <rect width="1800" height="2540" fill="#ffffff"/>
        <rect x="40" y="40" width="50" height="50" fill="#000000"/>
        <rect x="1710" y="40" width="50" height="50" fill="#000000"/>
        ${Array.from({ length: 20 })
          .map(
            (_, i) =>
              `<circle cx="240" cy="${450 + i * 90}" r="18" fill="#000000"/>
               <circle cx="840" cy="${450 + i * 90}" r="18" fill="#000000"/>
               <circle cx="1440" cy="${450 + i * 90}" r="18" fill="#000000"/>`
          )
          .join("")}
      </svg>
    `;
    const validSheet = await sharp(Buffer.from(svgSheet)).jpeg().toBuffer();

    const prep = await preprocessOMRPage(validSheet, 2);
    expect(prep.quality.acceptable).toBe(true);
    expect(prep.columns).toHaveLength(3);
    expect(prep.columns[0].startQuestion).toBe(61);
    expect(prep.columns[0].endQuestion).toBe(80);
    expect(prep.columns[2].startQuestion).toBe(101);
    expect(prep.columns[2].endQuestion).toBe(120);

    const officialPrep = await preprocessOfficialSinglePageOMR(validSheet);
    expect(officialPrep.quality.acceptable).toBe(true);
    expect(officialPrep.columns).toHaveLength(8);
    expect(officialPrep.columns[0].startQuestion).toBe(1);
    expect(officialPrep.columns[0].endQuestion).toBe(23);
    expect(officialPrep.columns[7].startQuestion).toBe(159);
    expect(officialPrep.columns[7].endQuestion).toBe(180);
  });

  it("validates Gemini OMR JSON payloads strictly via Zod", () => {
    const valid = OMRRecognitionSectionSchema.safeParse({
      examId: "exam_20261206",
      templateVersion: "v1",
      answers: [
        { questionNumber: 1, selectedOptions: [2], status: "answered", confidence: 0.97 },
        { questionNumber: 2, selectedOptions: [], status: "unanswered", confidence: 0.94 },
        { questionNumber: 3, selectedOptions: [1, 4], status: "multiple_marked", confidence: 0.82 },
      ],
    });
    expect(valid.success).toBe(true);
  });
});
