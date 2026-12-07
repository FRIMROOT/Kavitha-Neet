# Educational content audit

Read-only baseline captured 7 December 2026 from the configured Firestore project and the application source. The application treats Botany and Zoology as separate tracks within the official Biology paper.

| Measure | Observed baseline |
| --- | ---: |
| App subject tracks | 4 |
| App chapter records in source and Firestore | 34 |
| Flat source topic labels | 138 |
| Chapters with zero eligible questions | 18 |
| Questions with structured topic IDs | 0 of 212 |
| Eligible, rejected, quarantined | 197, 15, 0 |
| Eligible Physics, Chemistry, Botany, Zoology | 49, 50, 46, 52 |
| Source label `ncert_aligned` | 212 |
| Confirmed PYQ records | 0 |
| Easy, medium, hard labels across all statuses | 65, 101, 46 |
| Question keys with explanations | 212 |
| Questions with structured diagrams | 2 |
| Stems containing delimited math | 92 |
| Duplicate stored fingerprint values | 0 |
| Published paper slots and distinct question IDs | 360 slots, 197 IDs |

The `ncert_aligned` label describes alignment and cannot distinguish imported originals from generated records by itself. The production generator uses it for Gemini outputs. Topic coverage, semantic duplicates, chemical-structure coverage and actual student exposure require separate measurement. The repeated slots above measure overlap in published papers.

Patterns across all statuses include 130 generic MCQs, 31 numerical questions, 27 conceptual questions, 10 statement questions, five assertion/reason questions, four multiple-statement questions, three matching questions and two graph questions.

## Eligible questions by existing chapter

| Track | Eligible chapters and counts |
| --- | --- |
| Physics | Measurement 25, Kinematics 8, Work/Energy 5, Rotation 11 |
| Chemistry | Mole Concept/Atomic Structure 11, Bonding/Periodicity 16, Organic Principles/Hydrocarbons 11, Blocks/Coordination 12 |
| Botany | Diversity/Classification 12, Morphology/Anatomy 10, Plant Physiology 12, Genetics/Molecular Biology 12 |
| Zoology | Animal Kingdom/Structure 18, Biomolecules 12, Movement/Neural/Endocrine 12, Evolution/Health 10 |

Zero eligible questions were found in Laws of Motion, Gravitation, Thermodynamics/Kinetic Theory, Oscillations/Waves, Electrostatics, Current Electricity, Current/Magnetism/Induction, Optics, Modern Physics, Chemical Thermodynamics/Equilibrium, Solutions/Electrochemistry/Kinetics, Organic Functional Groups, Cell/Cycle, Flowering-Plant Reproduction, Ecology, Breathing/Circulation/Excretion, Human Reproduction, and Biotechnology.

## Root causes

- `src/config/syllabus.ts` used a flat chapter list with no official-unit IDs. Experimental Physics, Practical Chemistry and several other topics were missing or abbreviated. Some existing labels extended beyond the published scope.
- `src/lib/ai/exam/question-factory.ts` and `functions/src/scheduled/daily-jobs.ts` independently generate and validate questions. Chapter-level scheduling and coarse difficulty labels leave topic gaps and allow inconsistent behavior across runtimes. The source label does not record who authored the item.
- `src/lib/scheduling/exam-assembler.ts` uses a coarse target and can relax it to fill subject quotas. The scheduled assembler has a separate selection path. With 197 eligible questions and 180 slots per paper, major repetition is unavoidable.
- The generic MCQ tag dominates the bank. This count alone does not establish whether the items are easy. Verified difficulty requires comparing representative questions with official papers and measuring reasoning depth and distractor quality.

The official syllabus contains 20 Physics units, 20 Chemistry units and 10 Biology units. The verified source is the NMC notice dated 22 December 2025, republished by NTA for NEET UG 2026. [Official NEET UG syllabus](https://neet.nta.nic.in/document/syllabus-for-neet-ug-2026-examination/)
