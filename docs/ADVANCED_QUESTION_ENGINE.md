# Advanced question engine

`question-factory.ts` sends the generator versioned topic IDs and subtopic boundaries. It prompts each subject for different reasoning patterns and distractor errors. The verifier receives the question and its options with the generator answer hidden. It returns its own option, scientific findings and five difficulty evidence fields. The backend checks the requested chapter, topic, subject and class, option uniqueness, diagram structure, answer agreement and confidence before accepting.

New records carry authorship and syllabus version. Existing quiz filters still accept the previous three difficulty strings. The student can select L1–L5 for practice, or practice a syllabus topic directly. A partial set reports its validated count.

The current renderer supports diagrams, assertion/reason and formatted content. The generator can include comparisons, matching lists and tables in the stem. New graph, structural chemistry and biology diagram primitives require separate renderer and print verification. NCERT source matching and grade-level scope are automated estimates until checked by a human benchmark.
