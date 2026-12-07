# Question inventory

## Verified fresh harder mock · 8 December 2026 IST

The authorized gap fill added 64 independently validated originals across 53 topics. Exactly the following subject and level slots were filled.

| Track | L1 | L2 | L3 | L4 | Added |
| --- | ---: | ---: | ---: | ---: | ---: |
| Physics | 3 | 1 | 12 | 0 | 16 |
| Chemistry | 3 | 3 | 14 | 0 | 20 |
| Botany | 2 | 1 | 8 | 0 | 11 |
| Zoology | 2 | 4 | 4 | 7 | 17 |
| **Total** | **10** | **9** | **38** | **7** | **64** |

The independent blind reviewer evaluated 137 candidates in 14 requests using 30,397 input tokens and 47,627 output tokens. The rollout published the matching 64 with their passing reviews and protected keys. The live bank now holds 619 eligible questions, including 546 calibrated and keyed across 96 of 135 topics.

The full alternate is published in Firebase as `exam_20261208_fresh`, booklet **NS-261208-B**. Firestore read-back checked 180 unique IDs, fingerprints and normalized stems, all 180 bank-to-paper answer keys, all 64 new passing validation records, zero overlap with assigned practice and other published papers, and the exact subject and difficulty quotas. It generated a 28-page question PDF and a one-page OMR PDF. Booklet A was preserved. The web app and the alternate-selection code remain local.

## Earlier freshness audit · before the 64-question fill

The read-only Firebase audit checked past quiz assignments, recorded mock attempts, published papers and protected keys. It found three questions in the 8 December booklet already assigned in practice. The existing paper remains in Firestore and the local launch guard blocks it from starting for a student with that overlap.

After excluding assigned practice and published-paper allocations, 116 keyed questions fit the exact five-level quotas for another harder mock. The remaining 64 slots need specific subject and level combinations. Run `npm.cmd run bank:expand -- --project=<project> --audit-freshness` for the current slot counts. This audit reads Firestore.

## Approved batch for empty topics · 7 December 2026 IST

The batch generated 24 original candidates. The independent solver approved 21 and rejected three. Read-back verified 21 accepted questions with their passing review and matching protected key. Calibrated coverage rose from 62 to 70 of 135 topics and eligible inventory rose from 534 to 555.

| Topic | New live questions |
| --- | ---: |
| Dimensional analysis | 3 |
| Semiconductor devices | 2 |
| Rates and rate laws | 3 |
| Aldehydes and ketones | 2 |
| Groups 13–18 | 2 |
| Flowering plant structure | 3 |
| Cell components | 3 |
| Human reproduction | 3 |

The published questions comprise eight L3 and thirteen L4 items. The batch used 16 requests with 15,710 input tokens and 19,062 answer tokens. Reported thinking tokens were zero. The three rejections involved disagreements with the generator’s key. The existing harder-paper snapshot passed the same 180-key read-back after the batch.

The controlled CLI mode `--zero-topics-only` rechecks each topic immediately before generation, caps the requested candidates at 24, and commits passing question, key and review records together. [Current release status](PRODUCTION_READINESS_REPORT.md)

## Initial live expansion

The [content audit](EDUCATIONAL_CONTENT_AUDIT.md) recorded 197 eligible live questions, with 18 of the original 34 app chapters empty and no structured topic IDs. On 7 December 2026, the live bank reached 534 eligible questions in `gurudev-f047e`. The bank added 300 verified deterministic items across 50 families and 37 independently solved and validated Gemini items. A separate blind solver review added topic and level evidence to 124 previously eligible items while retaining their IDs and protected keys. An inventory inspection found 461 mapped, calibrated questions with matching protected keys.

The first harder daily paper was published as `exam_20261208` for 8 December 2026 (IST), booklet `NS-261208-A`. A read-back verified `NEET_180_TRAINING_v2`, 180 question IDs and fingerprints, all 180 protected keys, 45 questions per app track and level counts of 18, 27, 72, 45, and 18. The 7 December paper retained its original blueprint.

`npm.cmd run bank:expand -- --project=<configured Firebase project>` uses a Firestore count to report the accepted total. Add `--verify-bank` when you need the full subject and level breakdown, including a check of the protected answer keys. The operator can select explicit generation batches with `--batch=<topic-id>:<level>:<count>` and independently review legacy records with `--calibrate=<chapter-id>:<count>`. `--apply --seed-numerical` seeds missing deterministic items. With `--apply --publish-next-training`, the command checks the full inventory after generation and tries the next IST date once every quota can be filled. It preserves existing published papers and verifies the blueprint of the resulting record. The live Exam AI usage record for this rollout reported 36 request slots, 42,585 input tokens, 62,427 output tokens, and one failed task. The numerical seed consumes no Gemini calls.

The local maintenance endpoint fills zero-inventory topics first and bounds generation to two batches per run. The read-only bank inspection reports every uncovered topic ID. The guardian bank shows eligibility, quarantine, rejection, topic coverage, training level and template counts. [Current release status](PRODUCTION_READINESS_REPORT.md)
