# Kavitha NEET AI — AI Prompts & Structured Schemas

All Gemini prompts enforce strict JSON Schema (`responseMimeType: "application/json"`, `responseSchema`) and are versioned in `src/lib/ai/shared/prompt-versions.ts`.

## 1. Question Generation (`exam_gen_v1`, `learning_gen_v1`)
- Generates batches of 10–15 original NEET UG questions aligned to official NCERT Class 11/12 chapters.
- Prohibits reproducing verbatim copyrighted textbook passages or labeling AI questions as PYQs.
- When a visual is needed, outputs a typed `diagramSpec` (`parallel_resistor`, `series_resistor`, `capacitor_circuit`, `ray_optics`, `pulley_system`, `motion_graph`, `force_diagram`, `chemical_reaction`, `energy_diagram`, `cell_structure`, `genetics_cross`, etc.) instead of executable SVG/HTML.

## 2. Independent Question Validation (`exam_val_v1`)
- Receives **only** the question stem, diagram spec, and 4 options (the generator's `correctOption` is **withheld**).
- Independently derives the numerical/conceptual answer, checks option uniqueness, unit consistency, syllabus alignment, and diagram consistency.
- Backend compares the validator's derived `derivedOption` against the generator's `correctOption` plus deterministic numeric checks before setting status to `auto_accepted`.

## 3. OMR Vision Recognition (`omr_vision_v1`)
- Receives cropped 20-question column strips from Sharp preprocessing.
- Never receives the answer key.
- Outputs `{ questionNumber, selectedOptions, status: "answered" | "unanswered" | "multiple_marked", confidence }`.

## 4. Wrong-Answer & Unanswered Teaching (`teaching_v1`)
- Processes 5–10 incorrect/unanswered questions per batch.
- Uses tentative diagnostic phrasing ("You may have confused...") instead of claiming certainty about the student's unobserved mental steps.
- Produces `whySelectedIncorrect`, `conceptExplanation`, `stepByStepSolution`, `formulas`, `shortcuts`, `commonMisconceptions`, `ncertReference`, and a fresh `followUpQuestion` testing the same concept.

## 5. Personal AI Teacher (`teacher_v1`)
- Summarizes recent weak chapters, target score, and preferred language (`en` | `ta` | `ta-en`).
- Never answers questions from an active `in_progress` or `grace_period` exam attempt.
