# Kavitha NEET AI — Printable OMR & Vision Recognition System

## 1. Standardized Multi-Page A4 OMR Sheet
180 questions are split across **3 clean A4 pages** (60 questions per page, organized into 3 columns of 20 rows each) rather than cramming 180 rows onto 1 page, maximizing print legibility and bubble recognition accuracy.

- **Page 1:** Q1–Q60 (Physics Q1–Q45 + Chemistry Q46–Q60)
- **Page 2:** Q61–Q120 (Chemistry Q61–Q90 + Botany Q91–Q120)
- **Page 3:** Q121–Q180 (Botany Q121–Q135 + Zoology Q136–Q180)
- **Markers:** 4 corner square fiducial alignment markers per page, `templateVersion: "v1"`, `examId`, `pageNumber` (`1/3`, `2/3`, `3/3`), and high-contrast bubble outlines labeled `1`, `2`, `3`, `4`.

## 2. Sharp Preprocessing Pipeline (Server-Side)
1. Validate MIME type (`image/jpeg`, `image/png`, `image/webp`), file size (<= 12 MB/page), and attempt ownership.
2. Rotate according to EXIF orientation, normalize grayscale contrast, resize to optimal width (`1800px`), and compute sharpness/brightness metrics to reject blurry or severely underexposed photos before burning Gemini quota.
3. Crop each page into 3 column regions (20 questions per crop) so Gemini Vision reads clear, high-resolution bubble grids instead of tiny dense full-page bubbles.

## 3. Gemini Vision Recognition Safeguards
- Uses Core Exam AI (`GEMINI_OMR_MODEL`) with strict Zod-validated JSON output.
- **Never** passes the answer key to the OMR recognition prompt.
- Detects `answered`, `unanswered`, and `multiple_marked`.
- Heuristic confidence `< 0.85` or `multiple_marked` flags the row as `review_required`, showing the student the cropped OMR column image alongside the extracted bubble so the student confirms or corrects before final backend scoring.
- Duplicate grading attempts are blocked via atomic status check (`completed` state is immutable).
