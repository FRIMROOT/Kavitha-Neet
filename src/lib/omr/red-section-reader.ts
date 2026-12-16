import sharp from "sharp";
import type { OMRBubbleAnswer } from "@/types/domain";

type Point = readonly [number, number];
type Section = {
  first: number;
  rows: number;
  top: readonly [Point, Point];
  bottom: readonly [Point, Point];
};

// The geometry describes the printed two-section form. Section B resumes each
// column after its first 35 rows. The last 20 rows serve only as alignment checks.
const FORM_WIDTH = 803;
const FORM_HEIGHT = 1599;
const PRINT_BOUNDS = { left: 34, right: 787, top: 128, bottom: 1485 };
const sections: Section[] = [
  { first: 1, rows: 35, top: [[177, 130], [257, 129]], bottom: [[124, 952], [208, 956]] },
  { first: 51, rows: 35, top: [[347, 126], [429, 121]], bottom: [[306, 961], [392, 967]] },
  { first: 101, rows: 35, top: [[518, 108], [603, 109]], bottom: [[491, 970], [580, 976]] },
  { first: 151, rows: 35, top: [[699, 106], [786, 105]], bottom: [[685, 981], [780, 985]] },
  { first: 36, rows: 15, top: [[109, 1044], [199, 1049]], bottom: [[68, 1446], [162, 1454]] },
  { first: 86, rows: 15, top: [[297, 1052], [387, 1060]], bottom: [[270, 1462], [364, 1471]] },
  { first: 136, rows: 15, top: [[488, 1064], [580, 1071]], bottom: [[474, 1476], [571, 1483]] },
  { first: 186, rows: 15, top: [[684, 1078], [780, 1086]], bottom: [[684, 1490], [786, 1502]] },
];
const options = [0, 1, 2, 3];
const ringProbe = [-0.62, -0.34, 0, 0.34, 0.62].map(x => [x, Math.sqrt(1 - x * x)] as const);
const rowOffsets: Point[] = [-6, -3, 0, 3, 6].flatMap(x =>
  [-10, -7.5, -5, -2.5, 0, 2.5, 5, 7.5, 10].map(y => [x, y] as const)
);
const fillProbe: Point[] = [];
for (let y = -3; y <= 3; y++) {
  for (let x = -3; x <= 3; x++) {
    if (x * x + y * y <= 10) fillProbe.push([x / 5, y / 5]);
  }
}

const mix = (a: Point, b: Point, t: number): Point => [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t];

function printedRow(section: Section, row: number) {
  const last = section.rows - 1;
  const linear = (row + Math.floor(row / 5) * 0.35) / (last + Math.floor(last / 5) * 0.35);
  const t = linear - linear * (1 - linear) * 0.045;
  const a = mix(section.top[0], section.bottom[0], t);
  const d = mix(section.top[1], section.bottom[1], t);
  return {
    centers: options.map(option => mix(a, d, option / 3)),
    rx: (d[0] - a[0]) / 7.2,
    ry: (section.bottom[0][1] - section.top[0][1]) / last * 0.33,
  };
}

type PrintedRow = ReturnType<typeof printedRow>;
type Transform = { sx: number; sy: number; dx: number; dy: number; tilt: number };

function percentile(histogram: Uint32Array, fraction: number) {
  const total = histogram.reduce((sum, count) => sum + count, 0);
  if (total === 0) return 0;
  const threshold = total * fraction;
  let seen = 0;
  return histogram.findIndex(count => (seen += count) >= threshold);
}

export async function recognizeRedSectionPage(image: Buffer): Promise<OMRBubbleAnswer[] | null> {
  const { data, info: { width, height } } = await sharp(image).rotate()
    .resize({ width: 1000, height: 1800, fit: "inside" }).removeAlpha().toColourspace("srgb")
    .raw().toBuffer({ resolveWithObject: true });
  if (width < 600 || height < 800 || width / height < 0.40 || width / height > 0.86) return null;

  const red = new Uint8Array(width * height);
  const luminance = new Uint8Array(width * height);
  const sectionBInk = new Uint32Array(width);
  const rightColumnInk = new Uint32Array(height);
  for (let i = 0; i < red.length; i++) {
    const index = i * 3;
    const r = data[index];
    const g = data[index + 1];
    const b = data[index + 2];
    red[i] = b - g <= 14 ? Math.max(0, r - (g * 0.75 + b * 0.25) - 9) : 0;
    luminance[i] = (r * 54 + g * 183 + b * 19) >> 8;
    if (r - g > 27 && b - g <= 14) {
      const x = i % width;
      const y = Math.floor(i / width);
      if (y > height * 0.64) sectionBInk[x]++;
      if (x > width * 0.535 && y > height * 0.05) rightColumnInk[y]++;
    }
  }

  const pixel = (channel: Uint8Array, x: number, y: number) => {
    const xp = Math.round(x);
    const yp = Math.round(y);
    return xp >= 0 && xp < width && yp >= 0 && yp < height ? channel[yp * width + xp] : 0;
  };

  const xScale = width / FORM_WIDTH;
  const yScale = height / FORM_HEIGHT;
  const rows = sections.map(section => Array.from({ length: section.rows }, (_, index) => printedRow(section, index)));
  const sparse = rows.flatMap(section => section.filter((_, i) => i % 4 === 0));
  const toPixels = (row: PrintedRow, t: Transform) => ({
    centers: row.centers.map(([x, y]): Point => [
      (FORM_WIDTH / 2 + (x - FORM_WIDTH / 2) * t.sx + t.dx - (y - FORM_HEIGHT / 2) * t.tilt) * xScale,
      (FORM_HEIGHT / 2 + (y - FORM_HEIGHT / 2) * t.sy + t.dy + (x - FORM_WIDTH / 2) * t.tilt) * yScale,
    ]),
    rx: row.rx * t.sx * xScale,
    ry: row.ry * t.sy * yScale,
  });

  function ringContrast(x: number, y: number, rx: number, ry: number) {
    let ink = 0;
    let paper = 0;
    for (const [px, py] of ringProbe) {
      for (const side of [-1, 1]) {
        const yy = py * ry * side;
        const xx = x + px * rx;
        ink += Math.max(pixel(red, xx, y + yy), pixel(red, xx, y + yy + side * 1.4));
        paper += pixel(red, xx, y + yy + side * 4);
      }
    }
    return (ink - paper) / (2 * ringProbe.length);
  }

  const scoreRow = (row: PrintedRow, transform: Transform, offsetX = 0, offsetY = 0) => {
    const { centers, rx, ry } = toPixels(row, transform);
    return centers.reduce((sum, [x, y]) => sum + ringContrast(x + offsetX, y + offsetY, rx, ry), 0) / centers.length;
  };

  const scoreGrid = (transform: Transform) => sparse.reduce((sum, row) => sum + scoreRow(row, transform), 0) / sparse.length;
  let transform: Transform = { sx: 1, sy: 1, dx: 0, dy: 0, tilt: 0 };
  let bestScore = scoreGrid(transform);
  const left = percentile(sectionBInk, 0.02) / xScale;
  const right = percentile(sectionBInk, 0.98) / xScale;
  const top = percentile(rightColumnInk, 0.025) / yScale;
  const bottom = percentile(rightColumnInk, 0.975) / yScale;
  const sx = (right - left) / (PRINT_BOUNDS.right - PRINT_BOUNDS.left);
  const sy = (bottom - top) / (PRINT_BOUNDS.bottom - PRINT_BOUNDS.top);
  if (sx < 0.66 || sy < 0.67) return null;
  const dx = (left + right - FORM_WIDTH - (PRINT_BOUNDS.left + PRINT_BOUNDS.right - FORM_WIDTH) * sx) / 2;
  const dy = (top + bottom - FORM_HEIGHT - (PRINT_BOUNDS.top + PRINT_BOUNDS.bottom - FORM_HEIGHT) * sy) / 2;
  const keepBetter = (candidate: Transform) => {
    const score = scoreGrid(candidate);
    if (score > bestScore) {
      transform = candidate;
      bestScore = score;
    }
  };
  // Estimate the answer area's scale first, then test the print pattern across
  // the whole form to avoid shifting a run of bubbles onto a neighboring row.
  for (const tilt of [-0.055, -0.037, -0.018, 0, 0.018, 0.037, 0.055]) {
    for (const stretchX of [sx - 0.025, sx, sx + 0.025]) {
      for (const stretchY of [sy - 0.025, sy, sy + 0.025]) {
        for (const offsetX of [dx - 7, dx, dx + 7]) {
          for (const offsetY of [dy - 8, dy, dy + 8]) {
            keepBetter({ sx: stretchX, sy: stretchY, dx: offsetX, dy: offsetY, tilt });
          }
        }
      }
    }
  }
  for (const step of [1, 0.5, 0.25]) {
    for (const [key, move] of [["dx", 6], ["dy", 8], ["sx", 0.016], ["sy", 0.014], ["tilt", 0.012]] as const) {
      for (const direction of [-1, 1]) {
        keepBetter({ ...transform, [key]: transform[key] + direction * move * step });
      }
    }
  }
  if (bestScore < 2.7) return null;

  function alignRows(grid: PrintedRow[]) {
    const scores = grid.map(row => rowOffsets.map(([x, y]) =>
      scoreRow(row, transform, x, y) - 0.17 * Math.hypot(x, y)
    ));
    const predecessors = scores.map(row => new Int8Array(row.length));
    let best = scores[0];
    // Nearby printed rows move together under perspective. Prefer continuous
    // offsets so a dark mark in the preceding row cannot pull one row off-grid.
    for (let row = 1; row < scores.length; row++) {
      best = scores[row].map((score, option) => {
        const [x, y] = rowOffsets[option];
        let strongest = -Infinity;
        for (const [prior, [px, py]] of rowOffsets.entries()) {
          const total = best[prior] - 0.30 * Math.abs(x - px) - 0.48 * Math.abs(y - py);
          if (total > strongest) {
            strongest = total;
            predecessors[row][option] = prior;
          }
        }
        return score + strongest;
      });
    }
    const aligned = new Array<{ offset: Point; contrast: number }>(grid.length);
    let option = best.indexOf(Math.max(...best));
    for (let row = grid.length - 1; row >= 0; row--) {
      aligned[row] = { offset: rowOffsets[option], contrast: scores[row][option] };
      option = predecessors[row][option];
    }
    return aligned;
  }

  const answers: OMRBubbleAnswer[] = [];
  for (const [index, section] of sections.entries()) {
    const aligned = alignRows(rows[index]);
    let confirmed = 0;
    let sectionContrast = 0;
    for (const [rowIndex, row] of rows[index].entries()) {
      const { centers, rx, ry } = toPixels(row, transform);
      const { offset: alignment, contrast: match } = aligned[rowIndex];
      sectionContrast += match;
      const rowAligned = match >= 3.3;
      if (rowAligned) confirmed++;
      const questionNumber = section.first + rowIndex;
      if (questionNumber > 180) continue;

      const selectedOptions: number[] = [];
      let needsReview = !rowAligned;
      for (const [option, center] of centers.entries()) {
        const [x, y] = [center[0] + alignment[0], center[1] + alignment[1]];
        if (x - rx < 0 || x + rx >= width || y - ry < 0 || y + ry >= height) return null;
        const paper = Math.max(
          pixel(luminance, x - rx * 1.3, y), pixel(luminance, x + rx * 1.3, y),
          pixel(luminance, x, y - ry * 1.5), pixel(luminance, x, y + ry * 1.5),
        );
        const coverage = fillProbe.filter(([px, py]) => {
          const sx = x + px * rx;
          const sy = y + py * ry;
          return pixel(luminance, sx, sy) < paper * 0.64 && pixel(red, sx, sy) < 15;
        }).length / fillProbe.length;
        if (coverage >= 0.46) selectedOptions.push(option + 1);
        if (coverage >= 0.13 && coverage < 0.64) needsReview = true;
      }
      const status = selectedOptions.length > 1 ? "multiple_marked" : selectedOptions.length === 1 ? "answered" : "unanswered";
      needsReview ||= status === "multiple_marked";
      answers.push({ questionNumber, selectedOptions, status, confidence: needsReview ? 0.7 : 0.97, needsReview });
    }
    if (confirmed < section.rows * 0.55 || sectionContrast / section.rows < 3.6) return null;
  }
  return answers.sort((a, b) => a.questionNumber - b.questionNumber);
}
