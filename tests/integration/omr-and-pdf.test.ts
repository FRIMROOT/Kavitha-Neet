import sharp from "sharp";
import { writeFile } from "node:fs/promises";
import { decodePDFRawStream, PDFArray, PDFDict, PDFDocument, PDFName, PDFRawStream } from "pdf-lib";
import { describe, expect, it } from "vitest";
import { generateStandardOMRPdf } from "@/lib/omr/omr-pdf-generator";
import { preprocessOMRPage, preprocessOfficialSinglePageOMR } from "@/lib/omr/omr-processor";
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
