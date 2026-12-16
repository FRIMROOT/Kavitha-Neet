import sharp from "sharp";
import { APP_CONFIG } from "@/config/app-config";
import { callCoreExamAI } from "@/lib/ai/clients/exam-client";
import { PROMPT_VERSIONS } from "@/lib/ai/shared/prompt-versions";
import { OMRRecognitionSectionSchema } from "@/schemas/ai-schemas";
import type { OMRBubbleAnswer, OMRSheetLayout } from "@/types/domain";
import { recognizeKavithaPage } from "./kavitha-page-reader";
import { recognizeRedSectionPage } from "./red-section-reader";

export interface ImageQualityReport {
  acceptable: boolean;
  width: number;
  height: number;
  reason?: string;
}

export interface CroppedOMRColumn {
  pageNumber: number;
  columnIndex: number;
  startQuestion: number;
  endQuestion: number;
  base64Jpeg: string;
}

async function validateAndNormalizeSheet(
  imageBuffer: Buffer,
  targetWidth: number
): Promise<{
  quality: ImageQualityReport;
  normalizedBuffer?: Buffer;
  normW: number;
  normH: number;
}> {
  const base = sharp(imageBuffer).rotate();
  const meta = await base.metadata();
  const width = meta.width ?? 0;
  const height = meta.height ?? 0;

  if (width < 600 || height < 700) {
    return {
      quality: {
        acceptable: false,
        width,
        height,
        reason: `Image resolution (${width}x${height}) is too low. Please retake a clearer full-page photo.`,
      },
      normW: width,
      normH: height,
    };
  }

  const normalizedBuffer = await base
    .resize({ width: targetWidth, withoutEnlargement: false })
    .grayscale()
    .normalise()
    .jpeg({ quality: 90 })
    .toBuffer();

  const stats = await sharp(normalizedBuffer).stats();
  const channel = stats.channels[0];
  if (channel && (channel.stdev < 10 || channel.mean < 30 || channel.mean > 253)) {
    return {
      quality: {
        acceptable: false,
        width,
        height,
        reason:
          "Uploaded photo appears blank, overexposed, or too dark/blurry to detect bubbles reliably. Please retake in bright even lighting.",
      },
      normW: width,
      normH: height,
    };
  }

  const normMeta = await sharp(normalizedBuffer).metadata();
  return {
    quality: { acceptable: true, width: normMeta.width ?? targetWidth, height: normMeta.height ?? targetWidth },
    normalizedBuffer,
    normW: normMeta.width ?? targetWidth,
    normH: normMeta.height ?? Math.round(targetWidth * 1.41),
  };
}

/**
 * Kavitha single-page A4 OMR preprocessor (all 180 MCQs across 4 right-side columns:
 * Q001-045, Q046-090, Q091-135, Q136-180). Splits each 45-row column into crisp upper (23 Qs)
 * and lower (22 Qs) strips (8 strips total) for high-precision bubble detection.
 */
export async function preprocessOfficialSinglePageOMR(imageBuffer: Buffer): Promise<{
  quality: ImageQualityReport;
  normalizedBase64?: string;
  columns: CroppedOMRColumn[];
}> {
  const norm = await validateAndNormalizeSheet(imageBuffer, 2200);
  if (!norm.quality.acceptable || !norm.normalizedBuffer) {
    return { quality: norm.quality, columns: [] };
  }

  const { normalizedBuffer, normW, normH } = norm;
  // Match the printed grid's proportions, with room for slightly uneven phone framing.
  const x = (points: number) => Math.round(normW * points / 595.28);
  const y = (points: number) => Math.round(normH * points / 841.89);
  const gridTop = y(46);
  const split = 85 + 22.5 * 14.5;
  const lowerTop = y(split - 19);
  const upperH = y(split + 19) - gridTop;
  const lowerH = y(742) - lowerTop;

  const columns: CroppedOMRColumn[] = [];

  for (let col = 0; col < 4; col++) {
    const colStartQ = col * 45 + 1;
    const left = x(198 + col * 92 - 12);
    const width = x(87 + 24);

    const upperBuf = await sharp(normalizedBuffer)
      .extract({
        left,
        top: gridTop,
        width,
        height: Math.min(upperH, normH - gridTop),
      })
      .jpeg({ quality: 90 })
      .toBuffer();

    columns.push({
      pageNumber: 1,
      columnIndex: col * 2,
      startQuestion: colStartQ,
      endQuestion: colStartQ + 22,
      base64Jpeg: upperBuf.toString("base64"),
    });

    const lowerBuf = await sharp(normalizedBuffer)
      .extract({
        left,
        top: lowerTop,
        width,
        height: lowerH,
      })
      .jpeg({ quality: 90 })
      .toBuffer();

    columns.push({
      pageNumber: 1,
      columnIndex: col * 2 + 1,
      startQuestion: colStartQ + 23,
      endQuestion: colStartQ + 44,
      base64Jpeg: lowerBuf.toString("base64"),
    });
  }

  return {
    quality: { acceptable: true, width: normW, height: normH },
    normalizedBase64: normalizedBuffer.toString("base64"),
    columns,
  };
}

/**
 * Legacy multi-page OMR preprocessor: slices one page (60 Qs) into 3 vertical columns (20 Qs each).
 */
export async function preprocessOMRPage(
  imageBuffer: Buffer,
  pageNumber: number
): Promise<{
  quality: ImageQualityReport;
  normalizedBase64?: string;
  columns: CroppedOMRColumn[];
}> {
  const norm = await validateAndNormalizeSheet(imageBuffer, 1800);
  if (!norm.quality.acceptable || !norm.normalizedBuffer) {
    return { quality: norm.quality, columns: [] };
  }

  const { normalizedBuffer, normW, normH } = norm;
  const gridTop = Math.floor(normH * 0.14);
  const gridHeight = Math.max(200, Math.floor(normH * 0.82));
  const colWidth = Math.floor(normW / 3);

  const columns: CroppedOMRColumn[] = [];
  const pageStartQ = (pageNumber - 1) * 60 + 1;

  for (let col = 0; col < 3; col++) {
    const left = Math.max(0, col * colWidth - 15);
    const extractWidth = Math.min(normW - left, colWidth + 30);
    const startQuestion = pageStartQ + col * 20;
    const endQuestion = startQuestion + 19;

    const cropBuf = await sharp(normalizedBuffer)
      .extract({
        left,
        top: gridTop,
        width: extractWidth,
        height: Math.min(gridHeight, normH - gridTop),
      })
      .jpeg({ quality: 88 })
      .toBuffer();

    columns.push({
      pageNumber,
      columnIndex: col,
      startQuestion,
      endQuestion,
      base64Jpeg: cropBuf.toString("base64"),
    });
  }

  return {
    quality: { acceptable: true, width: normW, height: normH },
    normalizedBase64: normalizedBuffer.toString("base64"),
    columns,
  };
}

/**
 * Interprets preprocessed OMR column strips via Core Exam AI (never passes answer keys!).
 * Automatically uses the 1-page official 4-column NTA extractor when 1 sheet is uploaded,
 * or 3-page extraction when 2-3 sheets are uploaded.
 */
export async function recognizeOMRPages(params: {
  examId: string;
  pages: Array<{ pageNumber: number; buffer: Buffer }>;
  layout?: OMRSheetLayout;
}): Promise<{
  answers: OMRBubbleAnswer[];
  reviewRequiredCount: number;
  rejectedPages: Array<{ pageNumber: number; reason: string }>;
}> {
  if (params.layout === "red-ab") {
    const page = params.pages[0];
    const answers = params.pages.length === 1 && page.pageNumber === 1
      ? await recognizeRedSectionPage(page.buffer)
      : null;
    return answers
      ? { answers, reviewRequiredCount: answers.filter((answer) => answer.needsReview).length, rejectedPages: [] }
      : {
          answers: [], reviewRequiredCount: 0,
          rejectedPages: [{
            pageNumber: 1, reason: "The red Section A/B grid could not be aligned. Retake one upright photo with Q001–Q200 fully visible and nothing covering the sheet.",
          }],
        };
  }

  const answerMap = new Map<number, OMRBubbleAnswer>();
  const rejectedPages: Array<{ pageNumber: number; reason: string }> = [];
  const allStrips: CroppedOMRColumn[] = [];

  const isSinglePageOfficial = params.pages.length === 1;
  if (isSinglePageOfficial) {
    const answers = await recognizeKavithaPage(params.pages[0].buffer);
    if (answers) return {
      answers,
      reviewRequiredCount: answers.filter((answer) => answer.needsReview).length,
      rejectedPages: [],
    };
  }


  for (const page of params.pages) {
    const prep = isSinglePageOfficial
      ? await preprocessOfficialSinglePageOMR(page.buffer)
      : await preprocessOMRPage(page.buffer, page.pageNumber);

    if (!prep.quality.acceptable) {
      rejectedPages.push({
        pageNumber: page.pageNumber,
        reason: prep.quality.reason || "Unacceptable image quality",
      });
      continue;
    }
    allStrips.push(...prep.columns);
  }

  if (rejectedPages.length) return { answers: [], reviewRequiredCount: 0, rejectedPages };

  const readSection = async (strips: CroppedOMRColumn[]) => {
    const first = strips[0];
    const last = strips[strips.length - 1];
    const prompt = [
      `Read the provided strips in order, covering printed Q${first.startQuestion}–Q${last.endQuestion}.`,
      `Exam ID: ${params.examId} | Template Version: ${APP_CONFIG.omrTemplateVersion}`,
      "Verify that the printed question labels and four numbered bubbles (1, 2, 3, 4) match the Kavitha sheet.",
      "If the image shows an A/B/C/D sheet, Section A and Section B, or another paper, return unsupportedTemplate: true and answers: [].",
      "Read the printed question number for every result. Omit unreadable or incomplete rows. Never guess a number from its position.",
      "Return answered for one filled bubble, multiple_marked for several, and unanswered for a readable blank row.",
      "Return confidence below 0.80 for faint or ambiguous marks.",
    ].join("\n");
    const result = await callCoreExamAI({
      model: APP_CONFIG.ai.models.omrVision,
      promptVersion: PROMPT_VERSIONS.omrVision,
      taskName: `omr_recognize_p${first.pageNumber}_c${first.columnIndex}`,
      priority: "critical",
      systemInstruction: "Extract only the visually observed OMR markings and their printed row numbers.",
      prompt,
      inlineImages: strips.map(({ base64Jpeg }) => ({ mimeType: "image/jpeg", base64Data: base64Jpeg })),
      schema: OMRRecognitionSectionSchema,
      temperature: 0.05,
      maxRetries: 0,
      timeoutMs: 25_000,
    });
    const rows = result.data.answers.filter(({ questionNumber }) =>
      questionNumber >= first.startQuestion && questionNumber <= last.endQuestion
    );
    return { unsupportedTemplate: result.data.unsupportedTemplate, rows };
  };

  const addRows = (rows: Awaited<ReturnType<typeof readSection>>["rows"]) => {
    for (const row of rows) {
      const selectedOptions = [...new Set(row.selectedOptions)];
      const status = selectedOptions.length === 0 ? "unanswered" : selectedOptions.length === 1 ? "answered" : "multiple_marked";
      const previous = answerMap.get(row.questionNumber);
      const needsReview = Boolean(previous?.needsReview || (previous &&
        JSON.stringify(previous.selectedOptions) !== JSON.stringify(selectedOptions))) ||
        row.confidence < 0.85 || status === "multiple_marked" || row.status !== status ||
        selectedOptions.length !== row.selectedOptions.length;
      answerMap.set(row.questionNumber, {
        questionNumber: row.questionNumber, selectedOptions, status, confidence: row.confidence, needsReview,
      });
    }
  };

  if (isSinglePageOfficial) {
    // Check the first numbered column before spending requests on the rest of an incompatible sheet.
    const mismatch = {
      answers: [], reviewRequiredCount: 0,
      rejectedPages: [{ pageNumber: 1, reason: "The scan could not match this photo to the Kavitha Q001–Q180 sheet. Use the one-page PDF from Daily Exam, or enter the existing sheet’s marks manually." }],
    };
    const first = await readSection(allStrips.slice(0, 2));
    addRows(first.rows);
    if (first.unsupportedTemplate || answerMap.size < 20) return mismatch;

    const remaining = await Promise.allSettled([2, 4, 6].map((start) => readSection(allStrips.slice(start, start + 2))));
    for (const result of remaining) {
      if (result.status === "fulfilled") {
        if (result.value.unsupportedTemplate) return mismatch;
        addRows(result.value.rows);
      }
    }
    if (answerMap.size < 135) {
      const blocked = remaining.find((result) => result.status === "rejected");
      if (blocked) throw blocked.reason;
      return mismatch;
    }
  } else {
    for (let i = 0; i < allStrips.length; i += 3) {
      const wave = await Promise.allSettled(allStrips.slice(i, i + 3).map((strip) => readSection([strip])));
      for (const result of wave) {
        if (result.status === "rejected") throw result.reason;
        addRows(result.value.rows);
      }
    }
  }

  // Ensure full 1..180 coverage, flagging any missing rows for review
  const answers: OMRBubbleAnswer[] = [];
  let reviewRequiredCount = 0;

  for (let q = 1; q <= 180; q++) {
    const existing = answerMap.get(q);
    if (existing) {
      if (existing.needsReview) reviewRequiredCount += 1;
      answers.push(existing);
    } else {
      reviewRequiredCount += 1;
      answers.push({
        questionNumber: q,
        selectedOptions: [],
        status: "unanswered",
        confidence: 0,
        needsReview: true,
      });
    }
  }

  return { answers, reviewRequiredCount, rejectedPages };
}
