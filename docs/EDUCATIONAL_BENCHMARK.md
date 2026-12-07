# Educational benchmark

## Six-track live benchmark · 7 December 2026 IST

| Track and topic | Requested level | Generated | Accepted | Rejected | Accepted levels | Calls | Input tokens | Output tokens |
| --- | ---: | ---: | ---: | ---: | --- | ---: | ---: | ---: |
| Physics · Circuit experiments | 3 | 2 | 0 | 2 | — | 2 | 1,479 | 1,942 |
| Physical Chemistry · Reaction rates | 3 | 2 | 2 | 0 | 2 × L4 | 2 | 2,456 | 1,704 |
| Organic Chemistry · Carbonyls | 4 | 2 | 1 | 1 | 1 × L3 | 2 | 1,595 | 1,969 |
| Inorganic Chemistry · Groups 13–18 | 3 | 2 | 2 | 0 | 2 × L1 | 2 | 1,726 | 1,452 |
| Botany · Plant structure | 3 | 2 | 2 | 0 | L3, L4 | 2 | 1,810 | 1,498 |
| Zoology · Human reproduction | 3 | 2 | 2 | 0 | L3, L4 | 2 | 1,385 | 1,444 |
| **Total** | | **12** | **9** | **3** | **2 × L1, 3 × L3, 4 × L4** | **12** | **10,451** | **10,009** |

The blind solver rejected three questions for scientific defects and non-unique or missing correct choices. Two of those also had a disagreement with the generator's key. Accepted questions passed the independent syllabus and science checks. All twelve requests recorded zero thinking tokens in the available response metadata. Two of nine accepted questions matched the requested difficulty. Human review against authenticated NEET papers remains open.

## Earlier circuit pilot

On 7 December 2026, a live Gemini preview requested three L4 Current Electricity questions and stored its results in memory. Independent validation accepted one mapped L4 item and rejected two. The two requests reported 1,539 input tokens and 2,626 candidate-output tokens. Thinking-token usage was not tracked by this pilot.

The accepted problem combined battery charging, circuit current, terminal potential difference and internal power loss. A separate arithmetic check gives 2 A of charging current, 13 V at the battery terminals and 2 W of internal dissipation from the supplied values.

Earlier previews found drafting corrections, a truncated validator response, and a potentiometer problem that the model incorrectly classified as in scope. The current factory requests a concise worked solution from the blind solver. Known excluded topics are now gated by code and verified with a regression fixture. No preview questions were published to Firestore. This circuit sample does not establish difficulty calibration or acceptance rates for the syllabus as a whole.

The unit tests also recompute all 24 original numerical template answers. A broader benchmark should stratify Physics, Physical, Organic and Inorganic Chemistry, Botany and Zoology. Compare each band with authenticated exam items, final keys and independently reviewed solutions before enabling a larger rollout.
