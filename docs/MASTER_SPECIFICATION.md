# Kavitha NEET AI 2.0 implementation

Start with the [content audit](EDUCATIONAL_CONTENT_AUDIT.md). The application builds on the existing student and guardian portals, single-email sign-in, Firebase data, and dual Gemini clients. Preserve the current OMR, scoring, exam timing and IST skip rules.

## Implementation order

1. Record read-only inventory and coverage, trace both generation paths, and establish a baseline for paper repetition. Keep the snapshot reproducible and separate published inventory from actual student exposure.
2. Add the latest verified official syllabus version with stable unit, topic and subtopic IDs. Map published chapter IDs in place, add missing chapters, and expose coverage through the Chapters route. Verify a repeatable additive migration before touching live records.
3. Define five training levels with a compatibility mapping. Update independent calibration and prompts to use scope, reasoning depth, numerical complexity and distractor evidence. Store observed performance separately.
4. Inspect reuse rights and provenance for each dataset before enabling import. Add deterministic numerical families, stronger duplicate and scientific validation, and a benchmark with known solutions.
5. Use the five-level blueprint in full papers after verified supply exists for every required level and subject. Separate paper availability and inventory gaps from assembly. Preserve existing papers and grade their original snapshots.
6. Add difficulty-aware practice and adaptive checks to the existing quiz and wrong-answer flow. Base changes in difficulty on sufficient observations from the student.
7. Make bank replenishment resumable and quota-aware, with guardian reporting on coverage, difficulty, source and gaps. Benchmark a small real batch before controlled expansion. Verify each release with targeted tests, production build, and browser checks.

The inventory targets are 2,000, 5,000, 10,000, 25,000 and 50,000 eligible questions. A target is reached only when the eligible records exist. Advance the rollout based on acceptance rate, scientific checks and actual quota use.
