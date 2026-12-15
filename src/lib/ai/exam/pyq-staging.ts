import { createHash } from "node:crypto";
import { z } from "zod";
import { getChapterById } from "@/config/syllabus";
import { OFFICIAL_SYLLABUS, OFFICIAL_TOPICS } from "@/config/syllabus-2026";
import { findScopeExclusion } from "@/config/syllabus-2026/scope";
import { getAdminDb } from "@/lib/firebase/admin";
import { recordQuestionInventoryChanges } from "@/lib/questions/question-inventory";
import { toLegacyDifficulty } from "@/lib/scoring/difficulty-calibration";
import { computeQuestionFingerprint } from "@/lib/validation/duplicate-detector";
import { hasAnswerLeakage, verifyFourDistinctOptions, hasConsistentExplanationAndKey } from "./question-factory";
import { isPermittedSourceUrl } from "./pyq-importer";
import type { ProtectedAnswerKey, SanitizedQuestion } from "@/types/domain";

const HttpsUrl = z.url().refine((url) => url.startsWith("https://"));
const Option = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]);
const Level = z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4), z.literal(5)]);
const Text = z.string().trim().min(1);
const Item = z.object({
  sourceItemId: Text.max(100), exam: z.literal("NEET_UG"), booklet: Text.max(40),
  year: z.coerce.number().int().min(2016).max(OFFICIAL_SYLLABUS.examYear),
  topicId: Text.max(100), stem: Text.min(10).max(2000),
  option1: Text.max(600), option2: Text.max(600), option3: Text.max(600), option4: Text.max(600),
});
const OfficialKey = z.object({
  year: Item.shape.year, booklet: Item.shape.booklet, officialKeyUrl: HttpsUrl.refine(isPermittedSourceUrl),
  correctOption: Option, trainingLevel: Level, explanation: Text.min(15).max(3000),
  optionExplanations: z.object({ "1": Text, "2": Text, "3": Text, "4": Text }),
});
export const PyqApprovalSchema = z.object({
  approvedForQuestionDisplay: z.literal(true),
  fileSha256: z.string().regex(/^[a-f0-9]{64}$/),
  sourceUrl: HttpsUrl, rightsEvidenceUrl: HttpsUrl, rightsStatement: Text.min(20),
  reviewedBy: Text.max(120), reviewedAt: z.iso.datetime(),
  keysBySourceId: z.record(z.string(), OfficialKey),
});
type Approval = z.infer<typeof PyqApprovalSchema>;
const topics = new Map(OFFICIAL_TOPICS.map((topic) => [topic.id, topic]));

interface StagedPyq {
  question: SanitizedQuestion;
  answer: ProtectedAnswerKey;
  provenance: {
    sourceItemId: string; booklet: string; sourceUrl: string; rightsEvidenceUrl: string; rightsStatement: string;
    fileSha256: string; officialKeyUrl: string; reviewedBy: string; reviewedAt: string;
  };
}

export function preparePyqBatch(rows: unknown[], fileSha256: string, approval: Approval, now: string) {
  if (fileSha256 !== approval.fileSha256) throw new Error("The data file does not match the reviewed approval.");
  const items: StagedPyq[] = [];
  const rejected: Record<string, number> = {};
  const identities = new Set<string>();
  const fingerprints = new Set<string>();
  const reject = (reason: string) => { rejected[reason] = (rejected[reason] ?? 0) + 1; };

  for (const raw of rows) {
    const parsed = Item.safeParse(raw);
    if (!parsed.success) { reject("format"); continue; }
    const row = parsed.data;
    const review = Object.hasOwn(approval.keysBySourceId, row.sourceItemId) ? approval.keysBySourceId[row.sourceItemId] : undefined;
    if (!review || review.year !== row.year || review.booklet !== row.booklet) { reject("officialKey"); continue; }
    const topic = topics.get(row.topicId);
    const chapter = topic && getChapterById(topic.chapterId);
    const options: SanitizedQuestion["options"] = [
      { index: 1, text: row.option1 }, { index: 2, text: row.option2 },
      { index: 3, text: row.option3 }, { index: 4, text: row.option4 },
    ];
    const questionText = [row.stem, ...options.map(({ text }) => text)].join(" ");
    if (!topic || !chapter || findScopeExclusion([topic.unitId], questionText)) { reject("syllabus"); continue; }
    if (!verifyFourDistinctOptions(options) || hasAnswerLeakage(questionText) || !hasConsistentExplanationAndKey(review).consistent) {
      reject("verification"); continue;
    }

    const provenance = {
      sourceItemId: row.sourceItemId, booklet: row.booklet, sourceUrl: approval.sourceUrl, rightsStatement: approval.rightsStatement,
      fileSha256, rightsEvidenceUrl: approval.rightsEvidenceUrl, officialKeyUrl: review.officialKeyUrl,
      reviewedBy: approval.reviewedBy, reviewedAt: approval.reviewedAt,
    };
    const fingerprint = computeQuestionFingerprint(row.stem, options.map(({ text }) => text));
    const id = "pyq_" + createHash("sha256").update(JSON.stringify([
      approval.sourceUrl, row.year, row.booklet, row.sourceItemId,
    ])).digest("hex").slice(0, 24);
    if (identities.has(id) || fingerprints.has(fingerprint)) { reject("duplicate"); continue; }
    identities.add(id);
    fingerprints.add(fingerprint);
    items.push({
      question: {
        id, version: 1, subject: chapter.subject, classLevel: chapter.classLevel, chapterId: chapter.id, chapterName: chapter.name,
        topic: topic.name, topicId: topic.id, questionType: "mcq", difficulty: toLegacyDifficulty(review.trainingLevel),
        estimatedTrainingLevel: review.trainingLevel, stem: row.stem, options, sourceType: "pyq", authoredBy: "import",
        sourceReference: approval.sourceUrl, pyqYear: row.year, syllabusVersion: OFFICIAL_SYLLABUS.id,
        validationStatus: "auto_accepted", fingerprint, createdAt: now, updatedAt: now,
      },
      answer: {
        questionId: id, questionVersion: 1, correctOption: review.correctOption, explanation: review.explanation,
        optionExplanations: review.optionExplanations, validatorModel: "official-key+subject-review", validatorVersion: "pyq-review-v1",
        validatedAt: approval.reviewedAt, deterministicCheckPassed: true,
      },
      provenance,
    });
  }
  return { items, rejected };
}

export async function writePyqBatch(items: readonly StagedPyq[], publish: boolean) {
  const db = getAdminDb();
  const questions = db.collection("questions");
  const staged = db.collection("questionImportStaging");
  let changed = 0;
  for (const item of items) {
    const { question, provenance } = item;
    const stagingRef = staged.doc(question.id);
    const fingerprintRef = db.collection("questionImportFingerprintClaims").doc(question.fingerprint);
    const applied = await db.runTransaction(async (tx) => {
      const [prior, claim, existing] = await Promise.all([
        tx.get(stagingRef), tx.get(fingerprintRef), tx.get(questions.doc(question.id)),
      ]);
      if (existing.exists || (claim.exists && claim.get("questionId") !== question.id)) return false;
      const duplicate = await tx.get(questions.where("fingerprint", "==", question.fingerprint).limit(1));
      if (!duplicate.empty) return false;
      if (!publish) {
        if (prior.exists) return false;
        tx.create(stagingRef, { ...item, status: "verified" });
        tx.set(fingerprintRef, { questionId: question.id });
        return true;
      }
      if (prior.get("status") !== "verified" ||
          prior.get("provenance.fileSha256") !== provenance.fileSha256 ||
          prior.get("question.fingerprint") !== question.fingerprint) return false;
      const publishedQuestion = prior.get("question") as SanitizedQuestion;
      tx.create(questions.doc(question.id), publishedQuestion);
      tx.create(db.collection("questionAnswerKeys").doc(question.id), prior.get("answer"));
      tx.create(db.collection("questionProvenance").doc(question.id), prior.get("provenance"));
      tx.update(stagingRef, { status: "published" });
      recordQuestionInventoryChanges(db, tx, [[undefined, publishedQuestion]]);
      return true;
    });
    if (applied) changed += 1;
  }
  return changed;
}
