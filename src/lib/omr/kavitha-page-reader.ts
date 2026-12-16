import sharp from "sharp";
import { KAVITHA_OMR_PAGE as page } from "./kavitha-page-geometry";
import type { OMRBubbleAnswer } from "@/types/domain";

type Point = { x: number; y: number };
type Marker = Point & { size: number };

function findCornerMarker(
  pixels: Buffer, width: number, height: number, right: boolean, bottom: boolean
): Marker | undefined {
  const boxWidth = Math.round(width * 0.3);
  const boxHeight = Math.round(height * 0.26);
  const left = right ? width - boxWidth : 0;
  const top = bottom ? height - boxHeight : 0;
  const mask = new Uint8Array(boxWidth * boxHeight);
  for (let y = 0; y < boxHeight; y++) {
    for (let x = 0; x < boxWidth; x++) {
      mask[y * boxWidth + x] = Number(pixels[(y + top) * width + left + x] < 83);
    }
  }
  let closest: Marker | undefined;
  let distance = Infinity;
  for (let start = 0; start < mask.length; start++) {
    if (!mask[start]) continue;
    const queue = [start];
    mask[start] = 0;
    let minX = boxWidth;
    let minY = boxHeight;
    let maxX = 0;
    let maxY = 0;
    for (let i = 0; i < queue.length; i++) {
      const current = queue[i];
      const x = current % boxWidth;
      const y = Math.floor(current / boxWidth);
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
      const neighbors = [
        x > 0 ? current - 1 : -1,
        x < boxWidth - 1 ? current + 1 : -1,
        y > 0 ? current - boxWidth : -1,
        y < boxHeight - 1 ? current + boxWidth : -1,
      ];
      for (const neighbor of neighbors) {
        if (!mask[neighbor]) continue;
        mask[neighbor] = 0;
        queue.push(neighbor);
      }
    }
    const wide = maxX - minX + 1;
    const tall = maxY - minY + 1;
    const size = Math.sqrt(wide * tall);
    if (size < width * 0.007 || size > width * 0.045 || wide / tall < 0.6 || wide / tall > 1.65 ||
        queue.length / (wide * tall) < 0.65 || minX === 0 || minY === 0 || maxX === boxWidth - 1 || maxY === boxHeight - 1) {
      continue;
    }
    const x = left + (minX + maxX) / 2;
    const y = top + (minY + maxY) / 2;
    const fromCorner = Math.hypot(right ? 1 - x / width : x / width, bottom ? 1 - y / height : y / height);
    if (fromCorner < distance) {
      closest = { x, y, size };
      distance = fromCorner;
    }
  }
  return closest;
}

function alignPage(topLeft: Point, topRight: Point, bottomLeft: Point, bottomRight: Point) {
  const horizontal = { x: topRight.x - bottomRight.x, y: topRight.y - bottomRight.y };
  const vertical = { x: bottomLeft.x - bottomRight.x, y: bottomLeft.y - bottomRight.y };
  const skew = {
    x: topLeft.x - topRight.x - bottomLeft.x + bottomRight.x,
    y: topLeft.y - topRight.y - bottomLeft.y + bottomRight.y,
  };
  const determinant = horizontal.x * vertical.y - vertical.x * horizontal.y;
  if (Math.abs(determinant) < 1) return null;

  const g = (skew.x * vertical.y - vertical.x * skew.y) / determinant;
  const h = (horizontal.x * skew.y - skew.x * horizontal.y) / determinant;
  if (Math.abs(g) > 0.45 || Math.abs(h) > 0.45) return null;

  const columns = page.width - 2 * page.markerLeft;
  const rows = page.height - page.markerBottomInset - page.markerTop;
  return (x: number, y: number): Point => {
    const u = (x - page.markerLeft) / columns;
    const v = (y - page.markerTop) / rows;
    const scale = g * u + h * v + 1;
    return {
      x: ((topRight.x * (1 + g) - topLeft.x) * u + (bottomLeft.x * (1 + h) - topLeft.x) * v + topLeft.x) / scale,
      y: ((topRight.y * (1 + g) - topLeft.y) * u + (bottomLeft.y * (1 + h) - topLeft.y) * v + topLeft.y) / scale,
    };
  };
}

const inkSamples: Point[] = [];
for (let y = -3; y <= 3; y++) {
  for (let x = -3; x <= 3; x++) {
    if (x * x + y * y <= 10) inkSamples.push({ x, y });
  }
}
const ringSamples = Array.from({ length: 12 }, (_, index) => {
  const angle = index * Math.PI / 6;
  return { x: Math.cos(angle), y: Math.sin(angle) };
});

/** Reads the app's printed page when the four squares and the answer grid agree. */
export async function recognizeKavithaPage(image: Buffer): Promise<OMRBubbleAnswer[] | null> {
  const { data, info: { width, height } } = await sharp(image)
    .rotate().resize({ width: 1500, height: 2200, fit: "inside" })
    .greyscale().normalise().toColourspace("b-w").raw().toBuffer({ resolveWithObject: true });

  const topLeft = findCornerMarker(data, width, height, false, false);
  const topRight = findCornerMarker(data, width, height, true, false);
  const bottomLeft = findCornerMarker(data, width, height, false, true);
  const bottomRight = findCornerMarker(data, width, height, true, true);
  if (!topLeft || !topRight || !bottomLeft || !bottomRight) return null;
  const sizes = [topLeft.size, topRight.size, bottomLeft.size, bottomRight.size];
  if (Math.max(...sizes) > 2 * Math.min(...sizes)) return null;
  const map = alignPage(topLeft, topRight, bottomLeft, bottomRight);
  if (!map) return null;

  const pixelAt = (x: number, y: number) => {
    const point = map(x, y);
    const px = Math.round(point.x);
    const py = Math.round(point.y);
    return px >= 0 && px < width && py >= 0 && py < height ? data[py * width + px] : 255;
  };
  const answers: OMRBubbleAnswer[] = [];
  for (let col = 0; col < 4; col++) {
    let verifiedBubbles = 0;
    for (let row = 0; row < 45; row++) {
      const selectedOptions: number[] = [];
      let ambiguous = false;
      for (let option = 1; option <= 4; option++) {
        const x = page.gridLeft + col * (page.columnWidth + page.columnGap) + page.firstBubbleInset + (option - 1) * page.bubbleStep;
        const y = page.gridTop + page.headerHeight + page.firstRowInset + row * page.rowStep;
        const paper = Math.max(pixelAt(x - 6.5, y), pixelAt(x + 6.5, y), pixelAt(x, y - 6.5), pixelAt(x, y + 6.5));
        const threshold = paper - Math.max(30, paper * 0.22);
        const ringCoverage = ringSamples.filter((point) => [4.4, page.bubbleRadius, 5.2].some((radius) =>
          pixelAt(x + radius * point.x, y + radius * point.y) < threshold
        )).length;
        if (ringCoverage >= 7) verifiedBubbles++;
        else ambiguous = true;
        const filled = inkSamples.filter((point) => pixelAt(x + point.x, y + point.y) < threshold).length / inkSamples.length;
        if (filled >= 0.56) selectedOptions.push(option);
        if (filled >= 0.30 && filled < 0.68) ambiguous = true;
      }
      const status = selectedOptions.length > 1 ? "multiple_marked" : selectedOptions.length === 1 ? "answered" : "unanswered";
      const needsReview = ambiguous || status === "multiple_marked";
      answers.push({ questionNumber: col * 45 + row + 1, selectedOptions, status, confidence: needsReview ? 0.7 : 0.97, needsReview });
    }
    // Every column must align with the actual printed bubble outlines before we trust the positions.
    if (verifiedBubbles < 150) return null;
  }
  return answers;
}
