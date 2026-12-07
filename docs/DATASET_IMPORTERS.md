# Dataset import review

The existing `pyq-importer.ts` discovers official document links. Discovery produces source metadata. None of the six evaluated sources was promoted to automatic question-bank import in this release.

| Source | Observed format or provenance | Import status |
| --- | --- | --- |
| [Kshitij-PES NEET Dataset](https://huggingface.co/datasets/Kshitij-PES/NEET_Dataset) | Apache-2.0 dataset card and English MCQ data. The card does not document upstream question sources. | Pending original-content provenance and format checks. |
| [crystalcoderz NEETPYQ](https://github.com/crystalcoderz/NEETPYQ) | Repository describes 2022–24 PYQs and mentions MIT. | Pending question-text rights and booklet-level final-key checks. |
| [RJTR001 benchmark](https://huggingface.co/datasets/RJTR001/jee-neet-benchmark) | MIT card, question images and JSON-style answer metadata. Mixed NEET/JEE and mixed response types. | Evaluate only eligible NEET single-correct entries after image rights and answer checks. |
| [NEET skill tags](https://huggingface.co/datasets/joyboseroy/neet-skill-tags-2016-2024) | CSV annotations and a custom fair-use-derived label. | Candidate for skill mapping research. Question-text reuse unverified. |
| [Nalanda benchmark](https://huggingface.co/datasets/Nalandadata/NalandaJEENEETBench) | Parquet, CC BY-NC sample, with gated access terms and restrictions on redistribution. | Pending use-specific permission. |
| [NTA archive](https://neet.nta.nic.in/archive/) | Official papers and final answer keys in PDFs. | Use to check year, booklet and answers. Establish rights before storing or displaying copied paper content. |

The local importer reads approved JSON arrays, JSONL, CSV and Parquet files in pages of 100 rows. The normalized columns are `sourceItemId`, `exam` (`NEET_UG`), `year`, `booklet`, `topicId`, `stem`, and `option1` through `option4`. The current adapter accepts text-only single-correct items. [CSV parser](https://csv.js.org/parse/api/sync/) · [Parquet reader](https://github.com/hyparam/hyparquet)

The operator-reviewed manifest binds the exact source SHA-256, source and rights evidence URLs, display permission, reviewer and timestamp, and `keysBySourceId`. Each key entry records the exact year and booklet, final official key URL, answer option, worked explanation, distractor explanations and independently reviewed training level. Rights and exact official key verification happen before the manifest is issued.

`npm.cmd run pyq:import -- --file=<path> --approval=<manifest>` previews the batch. Subsequent pages use the printed `nextOffset` with `--offset=<number>`. After project-specific approval, run with `--stage --project=<project>` to create server-only staging records and `--publish --project=<project>` to atomically create question, provenance and protected answer-key records. Stable source IDs and fingerprint claims make repeat staging and publication idempotent. The four adapters were verified with synthetic fixtures. Source permissions and real PYQ imports remain pending.
