# Syllabus coverage

The versioned `NEET_UG_2026_v2` catalog covers 20 Physics units, 20 Chemistry units and 10 Biology units. It uses the NMC notice dated 22 December 2025. The NTA and NMC listings checked on 7 December 2026 identified this as the latest available official syllabus. [Official NEET UG syllabus](https://neet.nta.nic.in/document/syllabus-for-neet-ug-2026-examination/)

The 50 official units map to 42 app chapter groups, 135 structured topics and 511 subtopics. The previous flat list had 34 chapter groups and 138 labels without a consistent topic/subtopic hierarchy. Existing chapter IDs remain in the catalog. Botany and Zoology are app tracks inside the official Biology syllabus.

Experimental Physics maps to Class 11 and Class 12 groups. The new groups include thermal and mechanical properties, electromagnetic waves, redox, organic purification, practical chemistry and microbes in human welfare. Unit and topic IDs remain stable across revisions. Subtopic labels form part of their initial IDs and are versioned with this catalog.

`src/config/syllabus-2026/index.ts` records source-specific scope notes. The question factory checks new items against the relevant topic IDs and passes those scope notes to its independent solver. Published legacy records need a separate eligibility audit. The Chapters screen shows all catalog groups and distinguishes mapped topic counts from chapter totals.
