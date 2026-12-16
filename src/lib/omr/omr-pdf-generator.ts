import { PDFDocument, StandardFonts, rgb } from "pdf-lib";
import { APP_CONFIG } from "@/config/app-config";
import { KAVITHA_OMR_PAGE } from "./kavitha-page-geometry";

/**
 * Generates an official single-page A4 NTA-format NEET OMR Answer Sheet PDF
 * covering all 180 questions (Q001-Q180) across 4 columns of 45 rows on the right,
 * plus Roll No., Test Booklet No./Code, Declaration, Thumb Impression, and Signatures on the left.
 */
export async function generateStandardOMRPdf(params: {
  examId: string;
  bookletCode: string;
  studentName: string;
  assignedDate: string;
}): Promise<Uint8Array> {
  const pdfDoc = await PDFDocument.create();
  const font = await pdfDoc.embedFont(StandardFonts.Helvetica);
  const fontBold = await pdfDoc.embedFont(StandardFonts.HelveticaBold);

  // A4 Portrait in PDF points: 595.28 x 841.89
  const { width: PAGE_W, height: PAGE_H, markerSize, markerLeft, markerTop, markerBottomInset } = KAVITHA_OMR_PAGE;
  const page = pdfDoc.addPage([PAGE_W, PAGE_H]);

  const accent = rgb(0.72, 0.14, 0.42); // Official NTA pink/magenta outline
  const black = rgb(0.08, 0.08, 0.08);
  const muted = rgb(0.35, 0.35, 0.35);

  // 4 Corner Black Fiducial Alignment Squares (10x10 pt)
  const halfMarker = markerSize / 2;
  const fiducials = [
    [markerLeft, PAGE_H - markerTop],
    [PAGE_W - markerLeft, PAGE_H - markerTop],
    [markerLeft, markerBottomInset],
    [PAGE_W - markerLeft, markerBottomInset],
  ];
  for (const [fx, fy] of fiducials) {
    page.drawRectangle({ x: fx - halfMarker, y: fy - halfMarker, width: markerSize, height: markerSize, color: rgb(0, 0, 0) });
  }

  // Top Header Tabs (OMR ANSWER SHEET | ORIGINAL COPY)
  page.drawRectangle({
    x: 318,
    y: PAGE_H - 42,
    width: 118,
    height: 15,
    borderColor: accent,
    borderWidth: 0.9,
  });
  page.drawText("OMR ANSWER SHEET", { x: 331, y: PAGE_H - 37.5, size: 7.5, font: fontBold, color: black });

  page.drawRectangle({
    x: 454,
    y: PAGE_H - 42,
    width: 108,
    height: 15,
    borderColor: accent,
    borderWidth: 0.9,
  });
  page.drawText("ORIGINAL COPY", { x: 474, y: PAGE_H - 37.5, size: 7.5, font: fontBold, color: black });

  // Exam & Candidate Metadata strip at top left
  page.drawText(
    `Kavitha NEET AI  |  ${params.assignedDate}  |  Booklet: ${params.bookletCode}  |  ID: ${params.examId}`,
    { x: 38, y: PAGE_H - 37.5, size: 6.5, font, color: muted }
  );

  // =========================================================================
  // LEFT COLUMN (x: 36..188): Roll No, Booklet No/Code, Thumb, Declaration, Signatures
  // =========================================================================
  const leftX = 38;
  const leftW = 148;

  // 1. ROLL NO. Box (10 digit columns x 1..9, 0)
  const rollBoxTop = PAGE_H - 54;
  const rollBoxH = 198;
  page.drawRectangle({
    x: leftX,
    y: rollBoxTop - rollBoxH,
    width: leftW,
    height: rollBoxH,
    borderColor: accent,
    borderWidth: 1,
  });
  page.drawText("ROLL NO.", { x: leftX + 49, y: rollBoxTop - 12, size: 8.5, font: fontBold, color: black });
  page.drawLine({
    start: { x: leftX, y: rollBoxTop - 16 },
    end: { x: leftX + leftW, y: rollBoxTop - 16 },
    thickness: 0.7,
    color: accent,
  });

  // 10 write-in squares for Roll No
  const digitW = 13.4;
  const rollGridX = leftX + 7;
  const boxWriteTop = rollBoxTop - 21;
  for (let c = 0; c < 10; c++) {
    page.drawRectangle({
      x: rollGridX + c * digitW,
      y: boxWriteTop - 18,
      width: digitW,
      height: 18,
      borderColor: accent,
      borderWidth: 0.6,
    });
  }

  // Digits 1..9,0 bubbles for Roll No
  const rollDigits = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "0"];
  for (let r = 0; r < 10; r++) {
    const cy = boxWriteTop - 29 - r * 15;
    page.drawText(rollDigits[r], { x: leftX - 9, y: cy - 2.5, size: 6.5, font, color: black });
    for (let c = 0; c < 10; c++) {
      const cx = rollGridX + c * digitW + digitW / 2;
      page.drawCircle({ x: cx, y: cy, size: 4.5, borderColor: accent, borderWidth: 0.7 });
      page.drawText(rollDigits[r], { x: cx - 1.6, y: cy - 2.1, size: 5.5, font, color: muted });
    }
  }

  // 2. TEST BOOKLET NO. (7 cols) & TEST BOOKLET CODE (A,B,C,D)
  const tbTop = rollBoxTop - rollBoxH - 12;
  const tbH = 198;
  const tbW = 104;
  page.drawRectangle({
    x: leftX,
    y: tbTop - tbH,
    width: tbW,
    height: tbH,
    borderColor: accent,
    borderWidth: 1,
  });
  page.drawText("TEST BOOKLET NO.", { x: leftX + 10, y: tbTop - 12, size: 7.5, font: fontBold, color: black });
  page.drawLine({
    start: { x: leftX, y: tbTop - 16 },
    end: { x: leftX + tbW, y: tbTop - 16 },
    thickness: 0.7,
    color: accent,
  });

  const tbGridX = leftX + 5;
  for (let c = 0; c < 7; c++) {
    page.drawRectangle({
      x: tbGridX + c * digitW,
      y: tbTop - 39,
      width: digitW,
      height: 18,
      borderColor: accent,
      borderWidth: 0.6,
    });
  }
  for (let r = 0; r < 10; r++) {
    const cy = tbTop - 50 - r * 15;
    page.drawText(rollDigits[r], { x: leftX - 9, y: cy - 2.5, size: 6.5, font, color: black });
    for (let c = 0; c < 7; c++) {
      const cx = tbGridX + c * digitW + digitW / 2;
      page.drawCircle({ x: cx, y: cy, size: 4.5, borderColor: accent, borderWidth: 0.7 });
      page.drawText(rollDigits[r], { x: cx - 1.6, y: cy - 2.1, size: 5.5, font, color: muted });
    }
  }

  // TEST BOOKLET CODE Box
  const codeX = leftX + tbW + 6;
  const codeW = leftW - tbW - 6;
  page.drawRectangle({
    x: codeX,
    y: tbTop - tbH,
    width: codeW,
    height: tbH,
    borderColor: accent,
    borderWidth: 0.9,
  });
  page.drawText("TEST", { x: codeX + 9, y: tbTop - 14, size: 6.5, font: fontBold, color: black });
  page.drawText("BOOKLET", { x: codeX + 3, y: tbTop - 22, size: 6.2, font: fontBold, color: black });
  page.drawText("CODE", { x: codeX + 8.5, y: tbTop - 30, size: 6.5, font: fontBold, color: black });
  const codes = ["A", "B", "C", "D"];
  for (let i = 0; i < 4; i++) {
    const cy = tbTop - 62 - i * 18;
    page.drawText(codes[i], { x: codeX + 7, y: cy - 2.5, size: 7, font: fontBold, color: black });
    page.drawCircle({ x: codeX + 26, y: cy, size: 5.5, borderColor: accent, borderWidth: 0.8 });
  }

  // 3. Thumb Impression Box
  const thumbTop = tbTop - tbH - 12;
  const thumbH = 92;
  page.drawRectangle({
    x: leftX,
    y: thumbTop - thumbH,
    width: leftW,
    height: thumbH,
    borderColor: accent,
    borderWidth: 0.9,
  });
  page.drawText("Candidate's left hand thumb Impression", {
    x: leftX + 7,
    y: thumbTop - thumbH + 5,
    size: 7,
    font,
    color: black,
  });

  // 4. Declaration Box
  const declTop = thumbTop - thumbH - 8;
  const declH = 82;
  page.drawRectangle({
    x: leftX,
    y: declTop - declH,
    width: leftW,
    height: declH,
    borderColor: accent,
    borderWidth: 0.9,
  });
  page.drawText("Declaration by the Candidate", {
    x: leftX + 18,
    y: declTop - 13,
    size: 7.5,
    font: fontBold,
    color: black,
  });
  const declLines = [
    "I declare that particulars and signature on",
    "this OMR Answer Sheet are mine and are",
    "same as in Attendance Sheet. I further declare",
    "that particulars filled-in and darkened circle",
    "on this Original Copy is accurate.",
  ];
  declLines.forEach((line, i) => {
    page.drawText(line, { x: leftX + 6, y: declTop - 26 - i * 9.5, size: 6, font, color: black });
  });

  // 5. Signature with time
  const sigTop = declTop - declH - 8;
  const sigH = 66;
  page.drawRectangle({
    x: leftX,
    y: sigTop - sigH,
    width: leftW,
    height: sigH,
    borderColor: accent,
    borderWidth: 0.9,
  });
  page.drawText("Signature with time (In running handwriting)", {
    x: leftX + 6,
    y: sigTop - sigH + 5,
    size: 6.4,
    font,
    color: black,
  });

  // 6. Candidate's Name
  const nameTop = sigTop - sigH - 8;
  const nameH = 54;
  page.drawRectangle({
    x: leftX,
    y: nameTop - nameH,
    width: leftW,
    height: nameH,
    borderColor: accent,
    borderWidth: 0.9,
  });
  page.drawText(params.studentName.slice(0, 28), {
    x: leftX + 8,
    y: nameTop - 26,
    size: 8,
    font: fontBold,
    color: muted,
  });
  page.drawText("Candidate's Name (In running handwriting)", {
    x: leftX + 6,
    y: nameTop - nameH + 5,
    size: 6.4,
    font,
    color: black,
  });

  // =========================================================================
  // RIGHT SECTION (x: 198..564): 4 Response Columns (Q001-Q045 .. Q136-Q180)
  // =========================================================================
  const { gridLeft: gridLeftX, columnWidth: colW, columnGap: colGap, headerHeight: headerH, rowStep,
    firstRowInset, firstBubbleInset, bubbleStep, bubbleRadius } = KAVITHA_OMR_PAGE;
  const gridTopY = PAGE_H - KAVITHA_OMR_PAGE.gridTop;
  const gridBodyH = 45 * rowStep + 6;

  for (let col = 0; col < 4; col++) {
    const cx = gridLeftX + col * (colW + colGap);
    const colStartQ = col * 45 + 1;

    // Header + Body Outer Border
    page.drawRectangle({
      x: cx,
      y: gridTopY - headerH - gridBodyH,
      width: colW,
      height: headerH + gridBodyH,
      borderColor: accent,
      borderWidth: 1,
    });
    page.drawLine({
      start: { x: cx, y: gridTopY - headerH },
      end: { x: cx + colW, y: gridTopY - headerH },
      thickness: 0.9,
      color: accent,
    });
    page.drawLine({
      start: { x: cx + 21, y: gridTopY },
      end: { x: cx + 21, y: gridTopY - headerH - gridBodyH },
      thickness: 0.7,
      color: accent,
    });

    page.drawText("Q.No.", { x: cx + 2.5, y: gridTopY - 11, size: 6.5, font: fontBold, color: black });
    page.drawText("Response", { x: cx + 36, y: gridTopY - 9, size: 6.8, font: fontBold, color: black });
    for (let opt = 1; opt <= 4; opt++) {
      const bx = cx + firstBubbleInset + (opt - 1) * bubbleStep;
      page.drawText(String(opt), { x: bx - 1.5, y: gridTopY - 19, size: 6.5, font: fontBold, color: black });
    }

    for (let row = 0; row < 45; row++) {
      const qNum = colStartQ + row;
      const ry = gridTopY - headerH - firstRowInset - row * rowStep;

      if (row % 5 === 4 && row < 44) {
        page.drawLine({
          start: { x: cx + 1, y: ry - 6.8 },
          end: { x: cx + colW - 1, y: ry - 6.8 },
          thickness: 0.25,
          color: rgb(0.85, 0.72, 0.78),
        });
      }

      page.drawText(String(qNum).padStart(3, "0"), {
        x: cx + 4,
        y: ry - 2.5,
        size: 6.8,
        font: fontBold,
        color: black,
      });

      for (let opt = 1; opt <= 4; opt++) {
        const bx = cx + firstBubbleInset + (opt - 1) * bubbleStep;
        page.drawCircle({
          x: bx,
          y: ry,
          size: bubbleRadius,
          borderColor: accent,
          borderWidth: 0.75,
        });
        page.drawText(String(opt), {
          x: bx - 1.6,
          y: ry - 2.1,
          size: 5.5,
          font,
          color: muted,
        });
      }
    }
  }

  // Bottom Footer Boxes under Response Columns (Mother's Name, Father's Name, Invigilator Signatures)
  const footerBoxTop = gridTopY - headerH - gridBodyH - 8;
  const halfFooterW = (4 * colW + 3 * colGap - 6) / 2;
  const halfX1 = gridLeftX;
  const halfX2 = gridLeftX + halfFooterW + 6;

  // Mother's & Father's Names
  page.drawRectangle({ x: halfX1, y: footerBoxTop - 38, width: halfFooterW, height: 38, borderColor: accent, borderWidth: 0.9 });
  page.drawText("Mother's Name (In running handwriting)", { x: halfX1 + 14, y: footerBoxTop - 33, size: 6.4, font, color: black });

  page.drawRectangle({ x: halfX2, y: footerBoxTop - 38, width: halfFooterW, height: 38, borderColor: accent, borderWidth: 0.9 });
  page.drawText("Father's Name (In running handwriting)", { x: halfX2 + 14, y: footerBoxTop - 33, size: 6.4, font, color: black });

  // Invigilator Signatures 01 & 02
  const invTop = footerBoxTop - 44;
  page.drawRectangle({ x: halfX1, y: invTop - 38, width: halfFooterW, height: 38, borderColor: accent, borderWidth: 0.9 });
  page.drawText("Signature of the Invigilator's with time 01", { x: halfX1 + 10, y: invTop - 33, size: 6.4, font, color: black });

  page.drawRectangle({ x: halfX2, y: invTop - 38, width: halfFooterW, height: 38, borderColor: accent, borderWidth: 0.9 });
  page.drawText("Signature of the Invigilator's with time 02", { x: halfX2 + 10, y: invTop - 33, size: 6.4, font, color: black });

  page.drawText(`NEET-SPRINT-NTA-OMR-${APP_CONFIG.omrTemplateVersion}-1P`, {
    x: 42,
    y: 23,
    size: 6.5,
    font,
    color: muted,
  });

  return pdfDoc.save();
}
