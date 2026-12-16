import { beforeEach, describe, expect, it, vi } from "vitest";
import { Tokens } from "@google/genai";
import { NextRequest } from "next/server";
import sharp from "sharp";
import * as learningAI from "@/lib/ai/clients/learning-client";
import * as examAI from "@/lib/ai/clients/exam-client";
import { getChapterById } from "@/config/syllabus";
import { OFFICIAL_TOPICS } from "@/config/syllabus-2026";
import { generateAndValidateQuestionBatch } from "@/lib/ai/exam/question-factory";
import { seedNumericalInventory } from "@/lib/firebase/seed-numerical-inventory";
import { recordQuestionInventoryChanges } from "@/lib/questions/question-inventory";
import type { Firestore } from "firebase-admin/firestore";

type DocData = Record<string, unknown>;
type Store = Map<string, Map<string, DocData>>;

const store: Store = new Map();
let currentMockTokenUid = "stu_1";
const userClaims = new Map<string, Record<string, unknown>>();

vi.mock("firebase-admin/firestore", () => ({ FieldValue: {
  increment: (amount: number) => ({ mockIncrement: amount }),
} }));

function mergeDocument(previous: DocData, patch: DocData): DocData {
  const result = { ...previous };
  for (const [key, value] of Object.entries(patch)) {
    if (value && typeof value === "object" && !Array.isArray(value)) {
      const object = value as DocData;
      const prior = result[key];
      result[key] = typeof object.mockIncrement === "number" ? Number(prior ?? 0) + object.mockIncrement
        : mergeDocument(prior && typeof prior === "object" ? prior as DocData : {}, object);
    } else result[key] = structuredClone(value);
  }
  return result;
}

function getCollectionMap(name: string): Map<string, DocData> {
  let m = store.get(name);
  if (!m) {
    m = new Map();
    store.set(name, m);
  }
  return m;
}

function assertNoUndefinedValues(obj: unknown, path = ""): void {
  if (obj === undefined) {
    throw new Error(`Cannot use "undefined" as a Firestore value (found at ${path || "root"}).`);
  }
  if (obj === null || typeof obj !== "object") return;
  if (Array.isArray(obj)) {
    obj.forEach((item, i) => assertNoUndefinedValues(item, `${path}[${i}]`));
    return;
  }
  for (const [k, v] of Object.entries(obj as Record<string, unknown>)) {
    assertNoUndefinedValues(v, path ? `${path}.${k}` : k);
  }
}

class MockDocRef {
  constructor(
    public readonly collectionName: string,
    public readonly id: string
  ) {}

  get parent() {
    return { id: this.collectionName };
  }

  async get() {
    const col = getCollectionMap(this.collectionName);
    const data = col.get(this.id);
    return {
      id: this.id,
      ref: this,
      exists: data !== undefined,
      data: () => (data ? structuredClone(data) : undefined),
    };
  }

  async set(data: DocData, opts?: { merge?: boolean }) {
    assertNoUndefinedValues(data, this.collectionName);
    const col = getCollectionMap(this.collectionName);
    if (opts?.merge) {
      const prev = col.get(this.id) ?? {};
      col.set(this.id, mergeDocument(prev, data));
    } else {
      col.set(this.id, structuredClone(data));
    }
  }

  async update(patch: DocData) {
    const col = getCollectionMap(this.collectionName);
    const prev = col.get(this.id) ?? {};
    col.set(this.id, { ...structuredClone(prev), ...structuredClone(patch) });
  }
}

class MockQuery {
  constructor(
    private readonly collectionName: string,
    private readonly filters: Array<{ field: string; op: string; val: unknown }> = [],
    private readonly orderByClause: { field: string; dir: "asc" | "desc" } | null = null,
    private readonly limitCount: number | null = null,
    private readonly afterId: string | null = null,
  ) {}

  where(field: string, op: string, val: unknown) {
    return new MockQuery(
      this.collectionName,
      [...this.filters, { field, op, val }],
      this.orderByClause,
      this.limitCount,
      this.afterId,
    );
  }

  orderBy(field: string, dir: "asc" | "desc" = "asc") {
    return new MockQuery(this.collectionName, this.filters, { field, dir }, this.limitCount, this.afterId);
  }

  limit(n: number) {
    return new MockQuery(this.collectionName, this.filters, this.orderByClause, n, this.afterId);
  }

  startAfter(doc: { id: string }) {
    return new MockQuery(this.collectionName, this.filters, this.orderByClause, this.limitCount, doc.id);
  }

  select() {
    return this;
  }

  count() {
    return { get: async () => {
      const { size } = await this.get();
      return { data: () => ({ count: size }) };
    } };
  }

  async get() {
    const col = getCollectionMap(this.collectionName);
    let rows = Array.from(col.entries()).map(([id, data]) => ({
      id,
      ref: new MockDocRef(this.collectionName, id),
      data: structuredClone(data),
    }));

    for (const f of this.filters) {
      rows = rows.filter((r) => {
        const v = r.data[f.field];
        if (f.op === "==") return v === f.val;
        if (f.op === "in" && Array.isArray(f.val)) return f.val.includes(v);
        if (f.op === ">=") return String(v ?? "") >= String(f.val);
        if (f.op === "<") return typeof v === "string" && v < String(f.val);
        return true;
      });
    }

    if (this.orderByClause) {
      const { field, dir } = this.orderByClause;
      rows.sort((a, b) => {
        const av = String(a.data[field] ?? "");
        const bv = String(b.data[field] ?? "");
        return dir === "desc" ? bv.localeCompare(av) : av.localeCompare(bv);
      });
    }

    if (this.afterId !== null) {
      rows = rows.slice(rows.findIndex((row) => row.id === this.afterId) + 1);
    }
    if (this.limitCount !== null) {
      rows = rows.slice(0, this.limitCount);
    }

    const docs = rows.map((r) => ({
      id: r.id,
      ref: r.ref,
      exists: true,
      data: () => r.data,
    }));

    return {
      empty: docs.length === 0,
      size: docs.length,
      docs,
    };
  }
}

const mockAdminDb = {
  collection: (name: string) => {
    const q = new MockQuery(name);
    return {
      doc: (id: string) => new MockDocRef(name, id),
      where: (f: string, op: string, v: unknown) => q.where(f, op, v),
      orderBy: (f: string, dir?: "asc" | "desc") => q.orderBy(f, dir),
      limit: (n: number) => q.limit(n),
      select: () => q,
      get: () => q.get(),
    };
  },
  async getAll(...refs: MockDocRef[]) {
    return Promise.all(refs.map((r) => r.get()));
  },
  batch() {
    const ops: Array<() => Promise<void>> = [];
    return {
      create(ref: MockDocRef, data: DocData) {
        ops.push(async () => {
          if ((await ref.get()).exists) throw new Error("Document already exists.");
          await ref.set(data);
        });
      },
      set(ref: MockDocRef, data: DocData, opts?: { merge?: boolean }) {
        ops.push(() => ref.set(data, opts));
      },
      update(ref: MockDocRef, data: DocData) {
        ops.push(() => ref.update(data));
      },
      async commit() {
        for (const op of ops) await op();
      },
    };
  },
  async runTransaction<T>(fn: (tx: {
    get: (ref: MockDocRef) => Promise<{ id: string; exists: boolean; data: () => DocData | undefined }>;
    set: (ref: MockDocRef, data: DocData, opts?: { merge?: boolean }) => void;
    update: (ref: MockDocRef, data: DocData) => void;
    getAll: (...refs: MockDocRef[]) => ReturnType<MockDocRef["get"]>[] | Promise<Awaited<ReturnType<MockDocRef["get"]>>[]>;
  }) => Promise<T>) {
    const pending: Array<() => Promise<void>> = [];
    const tx = {
      get: (ref: MockDocRef) => ref.get(),
      getAll: (...refs: MockDocRef[]) => Promise.all(refs.map((ref) => ref.get())),
      set: (ref: MockDocRef, data: DocData, opts?: { merge?: boolean }) => {
        pending.push(() => ref.set(data, opts));
      },
      update: (ref: MockDocRef, data: DocData) => {
        pending.push(() => ref.update(data));
      },
    };
    const res = await fn(tx);
    for (const op of pending) await op();
    return res;
  },
};

vi.mock("@/lib/firebase/admin", () => ({
  isFirebaseAdminConfigured: () => true,
  getAdminDb: () => mockAdminDb,
  getAdminAuth: () => ({
    verifyIdToken: async () => ({ uid: currentMockTokenUid, email: `${currentMockTokenUid}@test.local` }),
    setCustomUserClaims: async (uid: string, claims: Record<string, unknown>) => {
      userClaims.set(uid, claims);
    },
  }),
  getAdminStorage: () => ({ bucket: () => ({ name: "" }) }),
}));

import { POST as bootstrapPost } from "@/app/api/admin/bootstrap/route";
import { GET as meGet, PATCH as mePatch } from "@/app/api/auth/me/route";
import { GET as examTodayGet } from "@/app/api/exams/today/route";
import { POST as examStartPost } from "@/app/api/exams/start/route";
import { POST as examPreparePost } from "@/app/api/exams/prepare/route";
import { POST as examFinishPost } from "@/app/api/exams/finish/route";
import { POST as omrConfirmPost } from "@/app/api/exams/omr/confirm/route";
import { POST as omrUploadPost } from "@/app/api/exams/omr/upload/route";
import { GET as examResultsGet } from "@/app/api/exams/[attemptId]/results/route";
import { POST as quizPost, PUT as quizPut } from "@/app/api/quizzes/route";
import { GET as quizResultGet } from "@/app/api/quizzes/[attemptId]/results/route";
import { GET as historyGet } from "@/app/api/student/history/route";
import { GET as studentAnalyticsGet } from "@/app/api/student/analytics/route";
import { GET as chaptersGet } from "@/app/api/student/chapters/route";
import { POST as teacherPost } from "@/app/api/teacher/route";
import { POST as liveSessionPost, PUT as liveSessionPut } from "@/app/api/teacher/live-session/route";
import { GET as revisionGet, POST as revisionPost } from "@/app/api/student/revision/route";
import { POST as reportPost } from "@/app/api/student/reports/route";
import { GET as guardianOverviewGet, POST as guardianExcusePost } from "@/app/api/guardian/overview/route";
import { GET as guardianPerfReportGet, POST as guardianPerfReportPost } from "@/app/api/guardian/performance-report/route";
import { POST as guardianReportsPost } from "@/app/api/guardian/reports/route";
import { getISTParts } from "@/lib/scheduling/ist-clock";
import { readQuestionExposure } from "@/lib/questions/question-exposure";
import { prepareTomorrowExam } from "@/lib/scheduling/prepare-tomorrow-exam";
import { prepareMobileExam, readMobileExamPreparation, reserveMobileExamPreparation } from "@/lib/scheduling/mobile-exam-preparation";
import { TRAINING_QUOTAS } from "@/lib/scheduling/training-blueprint";
import type { SubjectName } from "@/types/domain";

function makeReq(path: string, method = "GET", body?: unknown, headers?: Record<string, string>) {
  return new NextRequest(`http://localhost:3000${path}`, {
    method,
    headers: {
      authorization: "Bearer mock-token",
      ...(body ? { "content-type": "application/json" } : {}),
      ...(headers ?? {}),
    },
    ...(body ? { body: JSON.stringify(body) } : {}),
  });
}

function seed180QuestionsAndExam(dateKey: string) {
  const subjects = ["Physics", "Chemistry", "Botany", "Zoology"] as const;
  const examQuestions: DocData[] = [];
  const examKeys: Record<string, DocData> = {};
  let qNum = 1;

  for (const subject of subjects) {
    for (let i = 0; i < 45; i++) {
      const id = `q_${qNum}`;
      const qDoc: DocData = {
        id,
        version: 1,
        subject,
        classLevel: 12,
        chapterId: `${subject.toLowerCase()}_ch1`,
        chapterName: `${subject} Chapter 1`,
        topic: "Core Concept",
        questionType: "mcq",
        difficulty: i < 14 ? "easy" : i < 36 ? "medium" : "hard",
        stem: `Sample NEET question ${qNum} on ${subject}`,
        options: [
          { index: 1, text: "Option A" },
          { index: 2, text: "Option B" },
          { index: 3, text: "Option C" },
          { index: 4, text: "Option D" },
        ],
        sourceType: "ncert_aligned",
        syllabusVersion: "NEET_UG_2026_v1",
        validationStatus: "auto_accepted",
        fingerprint: `fp_${qNum}`,
        createdAt: "2026-01-01T00:00:00Z",
        updatedAt: "2026-01-01T00:00:00Z",
      };
      const kDoc: DocData = {
        questionId: id,
        questionVersion: 1,
        correctOption: 1,
        explanation: `Detailed NCERT explanation for Q${qNum}`,
        optionExplanations: { "1": "Correct", "2": "No", "3": "No", "4": "No" },
        validatorModel: "gemini-2.5-pro",
        validatorVersion: "v1",
        validatedAt: "2026-01-01T00:00:00Z",
        deterministicCheckPassed: true,
      };
      getCollectionMap("questions").set(id, qDoc);
      getCollectionMap("questionAnswerKeys").set(id, kDoc);
      examQuestions.push({ ...qDoc, questionNumber: qNum });
      examKeys[id] = kDoc;
      qNum += 1;
    }
  }

  const examId = `exam_${dateKey.replace(/-/g, "")}`;
  getCollectionMap("exams").set(examId, {
    id: examId,
    assignedDate: dateKey,
    timezone: "Asia/Kolkata",
    blueprintVersion: "NEET_180_v1",
    bookletCode: "NS-TEST-A",
    omrTemplateVersion: "v1",
    totalQuestions: 180,
    totalMarks: 720,
    mainDurationMinutes: 120,
    graceDurationMinutes: 30,
    isReserve: false,
    status: "published",
    questions: examQuestions,
    createdAt: "2026-01-01T00:00:00Z",
  });
  getCollectionMap("examAnswerKeys").set(examId, {
    examId,
    keys: examKeys,
    createdAt: "2026-01-01T00:00:00Z",
  });

  return examId;
}

describe("Complete Student & Guardian API Journeys", () => {
  beforeEach(() => {
    store.clear();
    userClaims.clear();
    currentMockTokenUid = "stu_1";
    process.env.BOOTSTRAP_ADMIN_SECRET = "test-bootstrap-secret-value";
    process.env.ALLOWED_LOGIN_EMAILS = "stu_1@test.local,grd_1@test.local";
    delete process.env.GEMINI_EXAM_API_KEY;
    delete process.env.GEMINI_LEARNING_API_KEY;
  });

  it("blocks unauthorized email IDs even with a valid Firebase token", async () => {
    currentMockTokenUid = "intruder_99";
    const blocked = await meGet(makeReq("/api/auth/me"));
    expect(blocked.status).toBe(403);
  });

  it("reports the database quota separately from an invalid sign-in", async () => {
    const collection = vi.spyOn(mockAdminDb, "collection").mockImplementationOnce(() => {
      throw Object.assign(new Error("Quota exceeded"), { code: 8 });
    });
    try {
      const result = await meGet(makeReq("/api/auth/me"));
      expect(result.status).toBe(503);
      expect(await result.json()).toMatchObject({ code: "FIRESTORE_QUOTA_EXCEEDED" });
    } finally {
      collection.mockRestore();
    }
  });

  it("lets a student enter a marked sheet manually and requires review before scoring", async () => {
    const bootstrap = await bootstrapPost(makeReq("/api/admin/bootstrap", "POST", {
      uid: "stu_1", email: "student@test.com", displayName: "Aarthi", role: "student",
    }, {
      "x-bootstrap-secret": "test-bootstrap-secret-value",
    }));
    expect(bootstrap.status).toBe(200);
    seed180QuestionsAndExam(getISTParts().dateKey);
    const started = await examStartPost(makeReq("/api/exams/start", "POST", {}));
    expect(started.status).toBe(200);
    const { attempt } = await started.json();
    const finished = await examFinishPost(makeReq("/api/exams/finish", "POST", { attemptId: attempt.id }));
    expect(finished.status).toBe(200);

    const image = await sharp({
      create: { width: 600, height: 850, channels: 3, background: "white" },
    }).jpeg().toBuffer();
    const form = new FormData();
    form.set("attemptId", attempt.id);
    form.set("entryMode", "manual");
    form.set("page1", new File([new Uint8Array(image)], "marked-sheet.jpg", { type: "image/jpeg" }));
    const upload = await omrUploadPost(new NextRequest("http://localhost:3000/api/exams/omr/upload", {
      method: "POST", headers: { authorization: "Bearer mock-token" }, body: form,
    }));
    expect(upload.status).toBe(200);
    const draft = await upload.json();
    expect(draft.status).toBe("review_required");
    expect(draft.answers).toHaveLength(180);
    expect(draft.answers.every((answer: { needsReview: boolean }) => answer.needsReview)).toBe(true);
    const saved = getCollectionMap("examAttempts").get(attempt.id);
    expect(saved?.omrEntryMode).toBe("manual");
    const [reviewedUploadId] = saved?.omrUploadIds as string[];
    const confirmation = {
      attemptId: attempt.id,
      reviewedUploadId,
      answers: Array.from({ length: 180 }, (_, index) => ({
        questionNumber: index + 1,
        selectedOptions: index === 0 ? [1] : [],
        status: index === 0 ? "answered" : "unanswered",
        manuallyReviewed: true,
      })),
    };
    const unreviewed = await omrConfirmPost(makeReq("/api/exams/omr/confirm", "POST", confirmation));
    expect(unreviewed.status).toBe(400);
    const reviewed = await omrConfirmPost(makeReq("/api/exams/omr/confirm", "POST", {
      ...confirmation, reviewAccepted: true,
    }));
    expect(reviewed.status).toBe(200);
    expect(await reviewed.json()).toMatchObject({ breakdown: { totalScore: 4 } });
  });

  it("replaces a manual review with one scanned Kavitha page on the same attempt", async () => {
    getCollectionMap("users").set("stu_1", { role: "student", targetScore: 650 });
    const attempts = getCollectionMap("examAttempts");
    const firstUpload = "2026-01-01T00:00:00.000Z";
    attempts.set("manual_attempt", {
      id: "manual_attempt", examId: "exam_original", studentId: "stu_1", status: "review_required",
      omrEntryMode: "manual", omrUploadIds: ["manual_upload"], omrUploadedAt: firstUpload,
      submittedWithinWindow: true, finalDeadline: firstUpload,
    });
    const sheet = await sharp(Buffer.from(
      '<svg width="600" height="850"><rect width="600" height="850" fill="white"/><rect x="240" y="120" width="250" height="530" fill="black"/></svg>'
    )).jpeg().toBuffer();
    const image = new File([new Uint8Array(sheet)], "one-sheet.jpg", { type: "image/jpeg" });
    const submit = (extraPhoto: boolean) => {
      const body = new FormData();
      body.set("attemptId", "manual_attempt");
      body.set("entryMode", "scan");
      body.set("layout", "single");
      body.set("page1", image);
      if (extraPhoto) body.set("page2", image);
      return omrUploadPost(new NextRequest("http://localhost:3000/api/exams/omr/upload", {
        method: "POST", headers: { authorization: "Bearer mock-token" }, body,
      }));
    };
    const visionResult = {
      model: "mock-vision", promptVersion: "test", inputTokens: 0, outputTokens: 0,
      thinkingTokens: 0, estimatedCostUsd: 0, requests: 1,
    };
    const vision = vi.spyOn(examAI, "callCoreExamAI").mockImplementation(async (call) => {
      const column = Number(call.taskName.split("_c").at(-1)) / 2;
      expect(call.inlineImages).toHaveLength(2);
      expect(call.maxRetries).toBe(0);
      return {
        ...visionResult,
        data: { answers: Array.from({ length: 45 }, (_, index) => ({
          questionNumber: 1 + column * 45 + index, selectedOptions: [2], status: "answered", confidence: 0.98,
        })) },
      };
    });
    try {
      expect((await submit(true)).status).toBe(400);
      expect(vision).not.toHaveBeenCalled();
      expect(attempts.get("manual_attempt")?.omrUploadIds).toEqual(["manual_upload"]);
      const response = await submit(false);
      expect(response.status).toBe(200);
      const review = await response.json();
      expect(review.answers).toHaveLength(180);
      expect(review.answers[0]).toMatchObject({ questionNumber: 1, selectedOptions: [2] });
      expect(review.uploadIds).toHaveLength(1);
      expect(vision).toHaveBeenCalledTimes(4);
      expect(attempts.get("manual_attempt")).toMatchObject({
        examId: "exam_original", status: "review_required", omrEntryMode: "scan",
        omrUploadIds: review.uploadIds, omrUploadedAt: firstUpload, submittedWithinWindow: true,
      });
      vision.mockClear();
      vision.mockResolvedValueOnce({ ...visionResult, data: { unsupportedTemplate: true, answers: [] } });
      const mismatch = await submit(false);
      expect(mismatch.status).toBe(422);
      expect(vision).toHaveBeenCalledTimes(1);
      expect(attempts.get("manual_attempt")?.omrUploadIds).toEqual(review.uploadIds);
    } finally {
      vision.mockRestore();
    }
  });

  it("reads the red A/B sheet through Q180 and keeps it in review before scoring", async () => {
    getCollectionMap("users").set("stu_1", { role: "student", targetScore: 650 });
    seed180QuestionsAndExam(getISTParts().dateKey);
    const started = await examStartPost(makeReq("/api/exams/start", "POST", {}));
    expect(started.status).toBe(200);
    const { attempt } = await started.json();
    const finished = await examFinishPost(makeReq("/api/exams/finish", "POST", { attemptId: attempt.id }));
    expect(finished.status).toBe(200);

    const printedColumns = [
      [1, 35, 178, 129, 124, 954], [51, 35, 348, 125, 305, 963],
      [101, 35, 518, 108, 491, 973], [151, 35, 700, 106, 684, 982],
      [36, 15, 109, 1045, 68, 1447], [86, 15, 297, 1055, 270, 1464],
      [136, 15, 488, 1066, 473, 1479], [186, 15, 685, 1081, 683, 1495],
    ];
    const marks = new Map([[1, [1]], [36, [2]], [146, [1, 4]], [180, [3]], [181, [1]], [200, [4]]]);
    let grid = "";
    for (const [first, count, topX, topY, bottomX, bottomY] of printedColumns) {
      for (let row = 0; row < count; row++) {
        const t = (row + Math.floor(row / 5) / 3) / (count - 1 + Math.floor((count - 1) / 5) / 3);
        const progress = t * (0.96 + 0.04 * t);
        const y = topY + (bottomY - topY) * progress;
        for (let option = 1; option <= 4; option++) {
          const x = topX + (bottomX - topX) * progress + (option - 1) * (27 + (y - 110) / 220);
          const fill = marks.get(first + row)?.includes(option) ? "#202231" : "none";
          grid += `<ellipse cx="${x}" cy="${y}" rx="11.3" ry="${7.9 + t}" fill="${fill}" stroke="#923b37" stroke-width="1.5"/>`;
        }
      }
    }
    const photo = await sharp(Buffer.from(
      `<svg width="803" height="1599"><rect width="803" height="1599" fill="#e1ddd0"/>${grid}</svg>`
    )).jpeg().toBuffer();
    const body = new FormData();
    body.set("attemptId", attempt.id);
    body.set("layout", "red-ab");
    body.set("page1", new File([new Uint8Array(photo)], "red-sheet.jpg", { type: "image/jpeg" }));
    const response = await omrUploadPost(new NextRequest("http://localhost:3000/api/exams/omr/upload", {
      method: "POST", headers: { authorization: "Bearer mock-token" }, body,
    }));
    const scan = await response.json();
    expect(response.status, JSON.stringify(scan.error)).toBe(200);
    expect(scan.status).toBe("review_required");
    expect(scan.answers.map((row: { questionNumber: number }) => row.questionNumber)).toEqual(
      Array.from({ length: 180 }, (_, index) => index + 1)
    );
    expect(scan.answers.map((row: { selectedOptions: number[] }) => row.selectedOptions)).toEqual(
      Array.from({ length: 180 }, (_, index) => marks.get(index + 1) ?? [])
    );
    expect(scan.answers[145]).toMatchObject({ status: "multiple_marked", needsReview: true });
    const stored = getCollectionMap("examAttempts").get(attempt.id);
    expect(stored).toMatchObject({ status: "review_required", omrSheetLayout: "red-ab" });
    expect(stored?.scoreBreakdown).toBeUndefined();
    const answers = scan.answers.map((row: { questionNumber: number; selectedOptions: number[]; status: string }) => ({
      ...row, manuallyReviewed: true,
    }));
    const confirm = (reviewAccepted: boolean, rows = answers) => omrConfirmPost(makeReq("/api/exams/omr/confirm", "POST", {
      attemptId: attempt.id, reviewedUploadId: scan.uploadIds[0], reviewAccepted, answers: rows,
    }));
    expect((await confirm(false)).status).toBe(400);
    expect((await confirm(true, [...answers.slice(0, -1), { ...answers[179], questionNumber: 181 }])).status).toBe(400);
    expect((await confirm(true)).status).toBe(200);
  });

  it("prepares the next IST paper headlessly, keeps keys private, and excludes quiz and legacy exam exposure", async () => {
    const date = "2026-12-09";
    const examId = seed180QuestionsAndExam(date);
    getCollectionMap("exams").delete(examId);
    const protectedPaperKeys = getCollectionMap("examAnswerKeys");
    protectedPaperKeys.delete(examId);
    const bank = getCollectionMap("questions");
    const keys = getCollectionMap("questionAnswerKeys");
    for (const [track, quotas] of Object.entries(TRAINING_QUOTAS)) {
      const subject = track as SubjectName;
      const topic = OFFICIAL_TOPICS.find((item) => getChapterById(item.chapterId)?.subject === subject)!;
      const levels = Object.entries(quotas).flatMap(([level, count]) => Array<number>(count).fill(Number(level)));
      [...bank.values()].filter((question) => question.subject === subject).forEach((question, index) => {
        bank.set(String(question.id), { ...question, topicId: topic.id, chapterId: topic.chapterId, estimatedTrainingLevel: levels[index] });
      });
    }
    getCollectionMap("quizAttempts").set("previous_quiz", { studentId: "stu_1", questionIds: ["q_1"] });
    getCollectionMap("examAttempts").set("previous_exam", { studentId: "stu_1", assignedQuestionIds: ["q_2"], status: "completed" });
    const now = new Date("2026-12-07T19:00:00Z");
    expect(await prepareTomorrowExam(now)).toMatchObject({ assignedDate: date, status: "insufficient_inventory", availableCount: 178 });
    expect(getCollectionMap("exams").size).toBe(0);
    expect(protectedPaperKeys.size).toBe(0);

    const replacementStems = ["Find the impulse from the area under a force–time curve.", "Pick the correct units of the gravitational constant."];
    for (const [index, id] of ["q_1", "q_2"].entries()) {
      const freshId = `fresh_${index}`;
      bank.set(freshId, { ...bank.get(id), id: freshId, fingerprint: freshId, stem: replacementStems[index] });
      keys.set(freshId, { ...keys.get(id), questionId: freshId });
    }
    const next = await prepareTomorrowExam(now);
    expect(next).toMatchObject({ assignedDate: date, examId, status: "ready", assembled: true, repeatCount: 0, verifiedKeys: 180 });
    const paper = getCollectionMap("exams").get(examId)!;
    const rows = paper.questions as DocData[];
    expect(rows.map((question) => question.id)).not.toContain("q_1");
    expect(rows.map((question) => question.id)).not.toContain("q_2");
    expect(rows.every((question) => !("correctOption" in question))).toBe(true);
    expect(Object.keys(protectedPaperKeys.get(examId)!.keys!)).toHaveLength(180);
    const repeated = await prepareTomorrowExam(now);
    expect(repeated).toMatchObject({ status: "ready", assembled: false, examId, verifiedKeys: 180, repeatCount: 0 });
    expect(getCollectionMap("exams").size).toBe(1);
    expect(getCollectionMap("exams").get(examId)).toEqual(paper);
  });

  it("carries an unopened booklet forward without starting the timer and records exposure on Start", async () => {
    const student = "stu_1";
    getCollectionMap("users").set(student, { uid: student, role: "student", totalXp: 0, targetScore: 650 });
    const examId = seed180QuestionsAndExam("2020-01-01");
    const legacy = getCollectionMap("exams").get(examId)!;
    const legacyLobby = await examTodayGet(makeReq("/api/exams/today"));
    expect((await legacyLobby.json()).examMeta).toBeNull();
    getCollectionMap("exams").set(examId, { ...legacy, blueprintVersion: "NEET_180_TRAINING_v2" });
    getCollectionMap("examAvailability").set(examId, { withholdNewStarts: true });
    const heldLobby = await examTodayGet(makeReq("/api/exams/today"));
    expect((await heldLobby.json()).examMeta).toBeNull();
    expect((await examStartPost(makeReq("/api/exams/start", "POST", { examId }))).status).toBeGreaterThanOrEqual(400);
    getCollectionMap("examAvailability").delete(examId);
    getCollectionMap("examAttempts").set("historical_missed", { studentId: student, examId, status: "missed", startedAt: null });
    const lobby = await examTodayGet(makeReq("/api/exams/today"));
    expect(lobby.status).toBe(200);
    expect(await lobby.json()).toMatchObject({ examMeta: { id: examId }, attempt: null, questions: null });
    expect([...getCollectionMap("examAttempts").keys()]).toEqual(["historical_missed"]);

    const start = await examStartPost(makeReq("/api/exams/start", "POST", { examId }));
    expect(start.status).toBe(200);
    const { attempt } = await start.json();
    expect(attempt.assignedDate).toBe(getISTParts().dateKey);
    expect(attempt.assignedQuestionIds).toHaveLength(180);
    expect(Date.parse(attempt.mainDeadline) - Date.parse(attempt.startedAt)).toBe(120 * 60_000);
    expect(Date.parse(attempt.finalDeadline) - Date.parse(attempt.mainDeadline)).toBe(30 * 60_000);

    getCollectionMap("examAvailability").set(examId, { withholdNewStarts: true });
    const resumed = await (await examTodayGet(makeReq("/api/exams/today"))).json();
    expect(resumed.attempt.startedAt).toBe(attempt.startedAt);
    expect(resumed.questions).toHaveLength(180);
    expect(resumed.questions.every((question: DocData) => !("correctOption" in question))).toBe(true);
    const results = await examResultsGet(makeReq(`/api/exams/${attempt.id}/results`), { params: Promise.resolve({ attemptId: attempt.id }) });
    expect(results.status).toBe(403);
  });

  it("uses a shared mobile preparation lease and reports a shortage without publishing a partial paper", async () => {
    const date = "2026-12-10";
    process.env.GEMINI_EXAM_API_KEY = "test-key-for-mocked-fallback";
    const factory = await import("@/lib/ai/exam/question-factory");
    const generate = vi.spyOn(factory, "generateAndValidateQuestionBatch").mockResolvedValue({
      generated: 2, accepted: 0, rejected: 2, duplicatesSkipped: 0, acceptedIds: [],
      rejectionCounts: { scope: 0, structure: 0, diagram: 0, validation: 2 }, validationFailures: {}, acceptedLevels: {},
      usage: { requests: 2, inputTokens: 100, outputTokens: 100, thinkingTokens: 0 },
    });
    try {
      const first = await reserveMobileExamPreparation(date);
      expect(first.status).toBe("preparing");
      expect(await reserveMobileExamPreparation(date)).toEqual({ status: "preparing", run: null });
      expect(await readMobileExamPreparation(date)).toMatchObject({ status: "preparing" });
      await prepareMobileExam(date, first.run!);
      const status = await readMobileExamPreparation(date);
      expect(status).toMatchObject({ status: "waiting_for_questions" });
      expect(status?.trainingGaps).toHaveLength(20);
      expect(getCollectionMap("exams").size).toBe(0);
      expect(await reserveMobileExamPreparation(date)).toEqual({ status: "waiting_for_questions", run: null });
      expect(generate).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({
        engine: "exam", count: 6, trainingLevel: 3, topicId: expect.any(String), publishAcceptedOnly: true,
      }));
    } finally {
      generate.mockRestore();
      delete process.env.GEMINI_EXAM_API_KEY;
    }
  });

  it("reuses a shortage with a published revision, still validates gap drafts, and retries assembly when stock changes", async () => {
    const date = "2026-12-10";
    const paperId = seed180QuestionsAndExam(date);
    const paper = getCollectionMap("exams").get(paperId)!;
    const revisionId = `${paperId}_revision`;
    getCollectionMap("exams").delete(paperId);
    getCollectionMap("exams").set(revisionId, { ...paper, id: revisionId, paperMode: "revision" });
    const stateId = `mobile_exam_preparation_${date}`;
    const states = getCollectionMap("automationRuns");
    const run = async (allowGeneration = false) => {
      const prior = states.get(stateId);
      if (prior) states.set(stateId, { ...prior, nextCheckAt: 0 });
      await prepareMobileExam(date, (await reserveMobileExamPreparation(date)).run!, { allowGeneration });
    };
    await run();
    expect(states.get(stateId)).toMatchObject({ status: "ready", paperMode: "revision", freshInventoryChecks: 1 });

    vi.stubEnv("GEMINI_EXAM_API_KEY", "test-key-for-mocked-fallback");
    const factory = await import("@/lib/ai/exam/question-factory");
    const validate = vi.spyOn(factory, "generateAndValidateQuestionBatch").mockResolvedValue({
      generated: 2, accepted: 0, rejected: 2, duplicatesSkipped: 0, acceptedIds: [],
      rejectionCounts: { scope: 0, structure: 0, diagram: 0, validation: 2 }, validationFailures: {}, acceptedLevels: {},
      usage: { requests: 2, inputTokens: 100, outputTokens: 100, thinkingTokens: 0 },
    });
    const bankQueries = vi.spyOn(MockQuery.prototype, "get");
    try {
      await run(true);
      expect(bankQueries).not.toHaveBeenCalled();
      expect(validate).toHaveBeenCalledExactlyOnceWith(expect.objectContaining({ publishAcceptedOnly: true }));
      expect(states.get(stateId)).toMatchObject({ status: "ready", paperMode: "revision", freshInventoryChecks: 0, reusedShortage: true });
      const db = mockAdminDb as unknown as Firestore;
      const newQuestion = { validationStatus: "auto_accepted", subject: "Physics", chapterId: "phy_12_current_electricity" } as const;
      const batch = db.batch();
      batch.create(db.collection("questions").doc("new_validated"), newQuestion);
      recordQuestionInventoryChanges(db, batch, [[undefined, newQuestion]]);
      await batch.commit();
      await run();
      expect(states.get(stateId)).toMatchObject({ freshInventoryChecks: 1, reusedShortage: false });
    } finally {
      bankQueries.mockRestore();
      validate.mockRestore();
      vi.unstubAllEnvs();
    }
  });

  it("materializes chapter counts once and uses the saved totals after a question is quarantined", async () => {
    getCollectionMap("users").set("stu_1", { role: "student" });
    const chapterId = "phy_12_current_electricity";
    const topicId = "phy-12-circuits";
    const question = { chapterId, topicId, subject: "Physics", validationStatus: "auto_accepted" } as const;
    getCollectionMap("questions").set("inventory_question", question);
    const first = await (await chaptersGet(makeReq("/api/student/chapters"))).json();
    expect(first).toMatchObject({ chapterCounts: { [chapterId]: 1 }, topicCounts: { [topicId]: 1 } });
    const db = mockAdminDb as unknown as Firestore;
    const batch = db.batch();
    batch.update(db.collection("questions").doc("inventory_question"), { validationStatus: "quarantined" });
    recordQuestionInventoryChanges(db, batch, [[question, undefined]]);
    await batch.commit();
    const queries = vi.spyOn(MockQuery.prototype, "get");
    try {
      const second = await (await chaptersGet(makeReq("/api/student/chapters"))).json();
      expect(second).toMatchObject({ chapterCounts: { [chapterId]: 0 }, topicCounts: { [topicId]: 0 } });
      expect(queries).toHaveBeenCalledTimes(2);
    } finally { queries.mockRestore(); }
  });

  it("allows assigned questions only in a labelled same-day revision and still rejects duplicates within that paper", async () => {
    const student = "stu_1";
    getCollectionMap("users").set(student, { uid: student, role: "student", totalXp: 0, targetScore: 650 });
    const day = getISTParts().dateKey;
    const id = seed180QuestionsAndExam(day);
    const original = getCollectionMap("exams").get(id)!;
    const variant = { ...original, blueprintVersion: "NEET_180_TRAINING_v2", paperMode: "revision", reusedQuestionCount: 1 };
    getCollectionMap("quizAttempts").set("old_practice", { studentId: student, questionIds: ["q_1"] });
    const questions = original.questions as DocData[];
    getCollectionMap("exams").set(id, { ...variant, questions: [questions[0], { ...questions[0], questionNumber: 2 }, ...questions.slice(2)] });
    expect((await examStartPost(makeReq("/api/exams/start", "POST", { examId: id }))).status).toBeGreaterThanOrEqual(400);
    getCollectionMap("exams").set(id, variant);
    const lobby = await (await examTodayGet(makeReq("/api/exams/today"))).json();
    expect(lobby.examMeta).toMatchObject({ paperMode: "revision", reusedQuestionCount: 1 });
    expect(lobby.questions).toBeNull();
    const start = await examStartPost(makeReq("/api/exams/start", "POST", { examId: id }));
    expect(start.status).toBe(200);
    expect((await start.json()).attempt).toMatchObject({ paperMode: "revision" });
  });

  it("rejects malformed attempt IDs and results belonging to another student before starting preparation", async () => {
    getCollectionMap("users").set("stu_1", { uid: "stu_1", role: "student", targetScore: 650 });
    getCollectionMap("examAttempts").set("another_attempt", { studentId: "stu_2", status: "completed" });
    const request = (afterAttemptId: string) => examPreparePost(makeReq("/api/exams/prepare", "POST", { afterAttemptId }));
    expect((await request("__invalid_document__")).status).toBe(400);
    expect((await request("another_attempt")).status).toBe(403);
    expect(getCollectionMap("automationRuns").size).toBe(0);
  });

  it("keeps an earlier pending OMR accessible while allowing a fresh paper in Daily Exam", async () => {
    const student = "stu_1";
    getCollectionMap("users").set(student, { uid: student, role: "student", targetScore: 650 });
    const older = seed180QuestionsAndExam("2020-01-01");
    const earlier = getCollectionMap("exams").get(older)!;
    const date = getISTParts().dateKey;
    const todays = `exam_${date.replaceAll("-", "")}`;
    getCollectionMap("exams").set(todays, {
      ...earlier, id: todays, assignedDate: date,
      questions: (earlier.questions as DocData[]).map((question, index) => ({
        ...question, id: `different_${index}`, fingerprint: `unique_${index}`, stem: `New problem from today's mock ${index}`,
      })),
    });
    getCollectionMap("examAttempts").set("previous_attempt", {
      id: "previous_attempt", studentId: student, examId: older, assignedDate: "2020-01-01", status: "awaiting_omr", startedAt: "2020-01-01T07:00:00.000Z",
    });
    expect(await (await examTodayGet(makeReq("/api/exams/today"))).json()).toMatchObject({
      examMeta: { id: todays }, attempt: null, questions: null,
    });
    expect(await (await examTodayGet(makeReq("/api/exams/today?view=omr"))).json()).toMatchObject({
      examMeta: { id: older }, attempt: { id: "previous_attempt" }, questions: null,
    });
  });

  it("uses a legacy paper snapshot and reads only question IDs missing from it", async () => {
    const examId = seed180QuestionsAndExam(getISTParts().dateKey);
    const bank = getCollectionMap("questions");
    const snapshotQuestion = bank.get("q_1")!;
    const missingQuestion = { ...bank.get("q_2"), id: "legacy_outside_snapshot", fingerprint: "legacy-other" };
    bank.set(missingQuestion.id, missingQuestion);
    const reads = vi.spyOn(mockAdminDb, "getAll");
    try {
      const exposure = await readQuestionExposure(mockAdminDb as unknown as Parameters<typeof readQuestionExposure>[0], [], [
        { status: "completed", examId, assignedQuestionIds: ["q_1", missingQuestion.id] },
      ]);
      expect(reads.mock.calls.map((refs) => refs.map((ref) => [ref.collectionName, ref.id]))).toEqual([
        [["exams", examId]], [["questions", missingQuestion.id]],
      ]);
      expect(exposure.has({ ...snapshotQuestion, id: "new_id" } as Parameters<typeof exposure.has>[0])).toBe(true);
      expect(exposure.has({ ...missingQuestion, id: "other_id" } as Parameters<typeof exposure.has>[0])).toBe(true);
    } finally {
      reads.mockRestore();
    }
  });

  it("keeps mock questions and similar historical questions out of fresh practice and blocks an overlapping mock", async () => {
    getCollectionMap("users").set("stu_1", { uid: "stu_1", role: "student", totalXp: 0, targetScore: 650 });
    const dateKey = getISTParts().dateKey;
    const examId = seed180QuestionsAndExam(dateKey);
    const bank = getCollectionMap("questions");
    const seen = { ...bank.get("q_1"), id: "old_quiz_q", fingerprint: "old-key", stem: "A metal cube expands uniformly after heating. Which way does its density change?" };
    bank.set("old_quiz_q", seen);
    bank.set("alias", { ...seen, id: "alias", fingerprint: "changed-key" });
    bank.set("fresh", { ...seen, id: "fresh", fingerprint: "fresh", stem: "Two perpendicular vectors have magnitudes 3 and 4. Find the resultant magnitude." });
    const oldPaper = getCollectionMap("exams").get(examId)!;
    getCollectionMap("exams").set("older_paper", {
      ...oldPaper, id: "older_paper", assignedDate: "2020-01-01", questions: [bank.get("q_2")],
    });
    getCollectionMap("examAttempts").set("legacy_completed_mock", {
      studentId: "stu_1", examId: "older_paper", assignedDate: "2020-01-01", status: "completed",
    });
    getCollectionMap("quizAttempts").set("legacy_practice", { studentId: "stu_1", questionIds: ["old_quiz_q"] });

    const start = () => quizPost(makeReq("/api/quizzes", "POST", { mode: "quick_test", subject: "Physics", questionCount: 5, freshGenerate: false }));
    const quiz = await start();
    expect(quiz.status).toBe(200);
    expect(await quiz.json()).toMatchObject({ questions: [{ id: "fresh" }], fallbackNotice: "This set has 1 fresh question." });
    expect((await start()).status).toBe(404);

    const today = await (await examTodayGet(makeReq("/api/exams/today"))).json();
    expect(today).toMatchObject({ examMeta: null, freshPaperPending: true });
    const mock = await examStartPost(makeReq("/api/exams/start", "POST", { examId }));
    expect(mock.status).toBe(400);
    expect((await mock.json()).error).toMatch(/already seen/i);

    const alternateId = examId + "_fresh";
    const alternateQuestions = (oldPaper.questions as DocData[]).map((question, index) => ({
      ...question, id: "alternate_" + index, fingerprint: "alternate_" + index,
      stem: "Alternate paper problem with new context number " + index,
    }));
    getCollectionMap("exams").set(alternateId, {
      ...oldPaper, id: alternateId, bookletCode: "NS-TEST-B", supersedesExamId: examId, questions: alternateQuestions,
    });
    const available = await (await examTodayGet(makeReq("/api/exams/today"))).json();
    expect(available).toMatchObject({ examMeta: { id: alternateId }, questions: null });
    const alternateStart = await examStartPost(makeReq("/api/exams/start", "POST", { examId: alternateId }));
    expect(alternateStart.status).toBe(200);
    expect(await alternateStart.json()).toMatchObject({ attempt: { examId: alternateId } });
    expect(getCollectionMap("exams").get(examId)).toEqual(oldPaper);
  });

  it("starts adaptive practice below the target when only easier fresh material is available", async () => {
    getCollectionMap("users").set("stu_1", { uid: "stu_1", role: "student", totalXp: 0, targetScore: 650 });
    seed180QuestionsAndExam(getISTParts().dateKey);
    getCollectionMap("exams").clear();
    const questions = getCollectionMap("questions");
    const base = questions.get("q_1");
    questions.clear();
    questions.set("foundation", { ...base, id: "foundation", estimatedTrainingLevel: 1, stem: "Which base unit measures electric current?" });
    questions.set("challenge", { ...base, id: "challenge", fingerprint: "challenge", estimatedTrainingLevel: 5, stem: "Combine Kirchhoff’s laws and thermal power to calculate the equilibrium temperature." });
    const response = await quizPost(makeReq("/api/quizzes", "POST", {
      mode: "daily_quiz", adaptive: true, questionCount: 5, freshGenerate: false,
    }));
    expect(response.status).toBe(200);
    expect(await response.json()).toMatchObject({ practiceLevel: 1, questions: [{ id: "foundation" }] });
    const exhausted = await quizPost(makeReq("/api/quizzes", "POST", {
      mode: "daily_quiz", adaptive: true, questionCount: 5, freshGenerate: false,
    }));
    expect(exhausted.status).toBe(404);
  });

  it("starts the default Daily Quiz from unused questions on held and revision papers", async () => {
    getCollectionMap("users").set("stu_1", { uid: "stu_1", role: "student" });
    const date = getISTParts().dateKey;
    const examId = seed180QuestionsAndExam(date);
    const papers = getCollectionMap("exams");
    const benchmark = papers.get(examId)!;
    const bank = getCollectionMap("questions");
    const base = bank.get("q_1");
    const question = (id: string, stem: string) => ({
      ...base, id, stem, fingerprint: id, estimatedTrainingLevel: 2,
    });
    const held = question("held_item", "What is the SI unit of electric charge?");
    const revision = question("revision_item", "What causes the splitting of white light in a glass prism?");
    const reserved = question("reserved_item", "Which process produces the pressure exerted by gas molecules?");
    bank.clear();
    for (const item of [held, revision, reserved]) bank.set(item.id, item);
    papers.set(examId, { ...benchmark, questions: [reserved] });
    papers.set("held_paper", { ...benchmark, id: "held_paper", questions: [held] });
    papers.set("revision_paper", { ...benchmark, id: "revision_paper", paperMode: "revision", questions: [revision] });
    getCollectionMap("examAvailability").set("held_paper", { withholdNewStarts: true });

    const response = await quizPost(makeReq("/api/quizzes", "POST", {
      mode: "daily_quiz", subject: "Mixed", adaptive: true, questionCount: 10, freshGenerate: false,
    }));
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(result.questions.map(({ id }: { id: string }) => id).sort()).toEqual(["held_item", "revision_item"]);
    expect(result.practiceLevel).toBe(2);
  });

  it("fills an adaptive set with nearby fresh levels without using mixed scores for level progression", async () => {
    getCollectionMap("users").set("stu_1", { uid: "stu_1", role: "student", totalXp: 0, targetScore: 650 });
    const scheduled = seed180QuestionsAndExam(getISTParts().dateKey);
    const questions = getCollectionMap("questions");
    const base = questions.get("q_1");
    expect(getCollectionMap("exams").has(scheduled)).toBe(true);
    const items = [
      [2, "Which principle explains the force on a current-carrying wire?"],
      [1, "Identify the SI unit of power."],
      [1, "Which mirror forms a virtual image for any object position?"],
      [3, "How much impulse acts on a cart whose momentum doubles from 12 newton seconds?"],
      [3, "Determine the change in escape speed if planetary mass quadruples at constant radius."],
    ] as const;
    for (const [index, [level, stem]] of items.entries()) {
      const id = `novel_${index}`;
      questions.set(id, { ...base, id, estimatedTrainingLevel: level, stem, fingerprint: id });
    }
    const response = await quizPost(makeReq("/api/quizzes", "POST", {
      mode: "quick_test", adaptive: true, questionCount: 5, freshGenerate: false,
    }));
    expect(response.status).toBe(200);
    const result = await response.json();
    expect(result.questions.map((question: { estimatedTrainingLevel: number }) => question.estimatedTrainingLevel)).toEqual([2, 1, 1, 3, 3]);
    expect(result.fallbackNotice).toContain("1 at L2, 2 at L1, 2 at L3");
    expect(getCollectionMap("quizAttempts").get(result.quizId)?.trainingLevel).toBeNull();
  });

  it("seeds original numerical items once and preserves a quarantined record", async () => {
    expect(await seedNumericalInventory()).toBe(300);
    const questions = getCollectionMap("questions");
    const first = [...questions.values()][0];
    questions.set(String(first.id), { ...first, validationStatus: "quarantined" });
    expect(await seedNumericalInventory()).toBe(0);
    expect(questions.get(String(first.id))?.validationStatus).toBe("quarantined");
    expect(getCollectionMap("questionAnswerKeys").size).toBe(300);
  });

  it("includes an omitted assigned question in the practice result and rejects missing keys", async () => {
    getCollectionMap("users").set("stu_1", { uid: "stu_1", role: "student", totalXp: 0, targetScore: 650 });
    seed180QuestionsAndExam(getISTParts().dateKey);
    for (const id of ["q_1", "q_2"]) {
      const questions = getCollectionMap("questions");
      questions.set(id, {
        ...questions.get(id), chapterId: "phy_12_current_electricity", topicId: "phy-12-circuits", estimatedTrainingLevel: 3,
      });
    }
    const quiz = { studentId: "stu_1", mode: "quick_test", status: "in_progress", questionIds: ["q_1", "q_2"] };
    getCollectionMap("quizAttempts").set("partial-quiz", quiz);
    const answer = { questionId: "q_1", selectedOption: getCollectionMap("questionAnswerKeys").get("q_1")?.correctOption };
    const response = await quizPut(makeReq("/api/quizzes", "PUT", { quizId: "partial-quiz", answers: [answer] }));
    expect(response.status).toBe(200);
    const saved = await response.json();
    expect(saved.summary).toMatchObject({ correct: 1, unanswered: 1, maxMarks: 8 });
    expect(saved.newBadges).toContain("first_steps");
    const retry = await quizPut(makeReq("/api/quizzes", "PUT", { quizId: "partial-quiz", answers: [] }));
    expect(retry.status).toBe(200);
    expect(await retry.json()).toMatchObject({ summary: saved.summary, review: saved.review, xpAwarded: saved.xpAwarded });
    expect(getCollectionMap("users").get("stu_1")?.totalXp).toBe(saved.xpAwarded);
    expect(getCollectionMap("dailyStats").get(`stu_1_${getISTParts().dateKey}`)?.questionsAnswered).toBe(1);
    getCollectionMap("quizAttempts").set("other-student", { ...quiz, studentId: "another-student" });
    const history = await historyGet(makeReq("/api/student/history?kind=quiz"));
    expect(await history.json()).toMatchObject({ rows: [{ id: "partial-quiz", status: "completed", counts: { correct: 1, incorrect: 0, unanswered: 1 }, score: 4 }] });
    const reopen = await quizResultGet(makeReq("/api/quizzes/partial-quiz/results"), { params: Promise.resolve({ attemptId: "partial-quiz" }) });
    expect(await reopen.json()).toMatchObject({ review: [{ id: "q_1", marks: 4 }, { id: "q_2", marks: 0 }] });
    const analytics = await studentAnalyticsGet(makeReq("/api/student/analytics"));
    const report = await analytics.json();
    expect(report.days.at(-1)).toMatchObject({ questionsAnswered: 1, correct: 1, incorrect: 0, unanswered: 1 });
    expect(report.subjects).toContainEqual(expect.objectContaining({ subject: "Physics", attempted: 1, accuracy: 100 }));
    getCollectionMap("quizGrading").delete("partial-quiz");
    const legacyResult = await quizResultGet(makeReq("/api/quizzes/partial-quiz/results"), { params: Promise.resolve({ attemptId: "partial-quiz" }) });
    expect(await legacyResult.json()).toMatchObject({ review: [{ id: "q_1", marks: 4 }, { id: "q_2", marks: 0 }] });
    const mastery = () => getCollectionMap("conceptMastery").get("stu_1_phy-12-circuits_L3");
    expect(mastery()).toMatchObject({ attempted: 1, correct: 1 });
    getCollectionMap("quizAttempts").set("repeated-quiz", quiz);
    expect((await quizPut(makeReq("/api/quizzes", "PUT", { quizId: "repeated-quiz", answers: [answer] }))).status).toBe(200);
    expect(mastery()).toMatchObject({ attempted: 1, correct: 1 });

    getCollectionMap("quizAttempts").set("missing-key-quiz", quiz);
    getCollectionMap("questionAnswerKeys").delete("q_2");
    const failed = await quizPut(makeReq("/api/quizzes", "PUT", { quizId: "missing-key-quiz", answers: [answer] }));
    expect(failed.status).toBe(409);
    expect(getCollectionMap("quizAttempts").get("missing-key-quiz")?.status).toBe("in_progress");
    const locked = await quizResultGet(makeReq("/api/quizzes/missing-key-quiz/results"), { params: Promise.resolve({ attemptId: "missing-key-quiz" }) });
    expect(locked.status).toBe(404);
  });

  it("keeps the generator key hidden and publishes only independently verified mapped questions", async () => {
    const resultMeta = { inputTokens: 0, outputTokens: 0, thinkingTokens: 0, requests: 1, estimatedCostUsd: 0, model: "test-model", promptVersion: "v4" };
    const ai = vi.spyOn(examAI, "callCoreExamAI");
    try {
      ai.mockResolvedValueOnce({
        ...resultMeta,
        data: { questions: [{
          subject: "Physics", classLevel: 12, chapterId: "phy_12_current_electricity", chapterName: "Current Electricity",
          topic: "DC circuits", topicId: "phy-12-circuits", questionType: "numerical", difficulty: "hard",
          stem: "A 6 V ideal source drives two 3 ohm resistors in series. What is the circuit current?",
          options: [1, 2, 3, 4].map((index) => ({ index, text: `${index} A` })), correctOption: 1,
        }, {
          subject: "Physics", classLevel: 12, chapterId: "phy_12_current_electricity", chapterName: "Current Electricity",
          topic: "DC circuits", topicId: "phy-12-circuits", questionType: "numerical", difficulty: "hard",
          stem: "A potentiometer wire balances a cell at 30 cm. Calculate the EMF of the cell.",
          options: [1, 2, 3, 4].map((index) => ({ index, text: `${index} V` })), correctOption: 2,
        }, {
          subject: "Physics", classLevel: 12, chapterId: "phy_12_current_electricity", chapterName: "Current Electricity",
          topic: "DC circuits", topicId: "phy-12-circuits", questionType: "numerical", difficulty: "medium",
          stem: "What power is dissipated by an ohmic 4 ohm load carrying 2 A?",
          options: ["8 W", "16 W", "12 W", "24 W"].map((text, index) => ({ index: index + 1, text })), correctOption: 1,
        }] },
      });
      ai.mockImplementationOnce(async ({ prompt }) => {
        expect(prompt).not.toContain('"correctOption"');
        expect(prompt.slice(prompt.lastIndexOf("\n\n") + 2)).not.toContain("potentiometer");
        const payload = JSON.parse(prompt.slice(prompt.lastIndexOf("\n\n") + 2));
        return { ...resultMeta, data: { results: [{
          questionId: payload[0].questionId, derivedOption: 1, confidence: 0.99,
          isScientificallyValid: true, hasUniqueCorrectOption: true, unitCheckPassed: true, diagramConsistent: true, syllabusAligned: true,
          reasoningSummary: "Series resistance totals 6 ohms, so Ohm's law gives 6 V divided by 6 ohms, or 1 A.",
          optionExplanations: { "1": "Matches the series calculation.", "2": "Uses just one resistor.", "3": "Uses the resistance as current.", "4": "Ignores the series connection." },
          difficultyEvidence: { reasoningSteps: 2, distinctConcepts: 2, multiStepCalculation: false, interpretsData: false, plausibleDistractors: true },
        }, {
          questionId: payload[1].questionId, derivedOption: 2, confidence: 0.99,
          isScientificallyValid: true, hasUniqueCorrectOption: true, unitCheckPassed: true, diagramConsistent: true, syllabusAligned: true,
          reasoningSummary: "Joule heating gives the dissipated power as 4 ohms times 4 amperes squared, or 16 W.",
          optionExplanations: { "1": "Does not square current.", "2": "Matches power dissipated.", "3": "Incorrect resistance.", "4": "Incorrect current." },
          difficultyEvidence: { reasoningSteps: 1, distinctConcepts: 1, multiStepCalculation: false, interpretsData: false, plausibleDistractors: true },
        }] } };
      });
      const chapter = getChapterById("phy_12_current_electricity")!;
      const result = await generateAndValidateQuestionBatch({ chapter, topicId: "phy-12-circuits", count: 3, publishAcceptedOnly: true });
      expect(result.accepted).toBe(1);
      expect(result.rejectionCounts.scope).toBe(1);
      expect(result.validationFailures.answerMismatch).toBe(1);
      expect(getCollectionMap("questions").size).toBe(1);
      expect(getCollectionMap("questionValidationRuns").size).toBe(1);
      expect(getCollectionMap("questionAnswerKeys").size).toBe(1);
      const id = result.acceptedIds[0];
      expect(getCollectionMap("questions").get(id)).toMatchObject({ estimatedTrainingLevel: 3, authoredBy: "gemini", topicId: "phy-12-circuits" });
      expect(getCollectionMap("questions").get(id)).not.toHaveProperty("correctOption");
      expect(getCollectionMap("questionAnswerKeys").get(id)).toMatchObject({ correctOption: 1, validatorModel: "test-model" });
    } finally {
      ai.mockRestore();
    }
  });

  it("applies each study mode to text and live voice and carries the lesson across channels", async () => {
    getCollectionMap("users").set("stu_1", { role: "student", targetScore: 650 });
    vi.stubEnv("GEMINI_LEARNING_API_KEY", "mock-learning-key");
    const textRequest = vi.spyOn(learningAI, "callLearningAI").mockResolvedValue({
      data: { reply: "Which formula relates voltage, current, and resistance?" },
      inputTokens: 0,
      outputTokens: 0,
      thinkingTokens: 0,
      requests: 1,
      estimatedCostUsd: 0,
      model: "mock-teacher",
      promptVersion: "teacher_v2",
    });
    const voiceRequest = vi.spyOn(Tokens.prototype, "create").mockResolvedValue({ name: "mock-live-token" });

    try {
      for (const [mode, instruction] of [
        ["strict", "Withhold the final answer"],
        ["teach", "including the correct answer"],
        ["relax", "offer a short pause"],
      ]) {
        const textResponse = await teacherPost(makeReq("/api/teacher", "POST", {
          message: "Help me study Ohm's law.",
          mode,
          language: "ta-en",
        }));
        expect(textResponse.status).toBe(200);
        expect(textRequest).toHaveBeenLastCalledWith(expect.objectContaining({
          systemInstruction: expect.stringContaining(instruction),
        }));

        const { conversationId } = await textResponse.json();
        const voiceResponse = await liveSessionPost(makeReq("/api/teacher/live-session", "POST", {
          conversationId,
          mode,
          language: "ta-en",
        }));
        expect(voiceResponse.status).toBe(200);
        const voiceConfig = voiceRequest.mock.lastCall?.[0]?.config?.liveConnectConstraints?.config;
        expect(voiceConfig?.systemInstruction).toContain(instruction);
        expect(voiceConfig?.systemInstruction).toContain("Which formula relates voltage, current, and resistance?");
      }
    } finally {
      textRequest.mockRestore();
      voiceRequest.mockRestore();
      vi.unstubAllEnvs();
    }
  });

  it("executes bootstrap -> settings -> quiz/mistake repeat count -> exam OMR -> results -> fault report -> guardian oversight", async () => {
    // 1. Bootstrap requires valid secret
    const badBoot = await bootstrapPost(
      makeReq("/api/admin/bootstrap", "POST", { uid: "stu_1" }, { "x-bootstrap-secret": "wrong" })
    );
    expect(badBoot.status).toBe(401);

    // Provision student + linked guardian
    const stuBoot = await bootstrapPost(
      makeReq(
        "/api/admin/bootstrap",
        "POST",
        { uid: "stu_1", email: "student@test.com", displayName: "Aarthi", role: "student" },
        { "x-bootstrap-secret": "test-bootstrap-secret-value" }
      )
    );
    expect(stuBoot.status).toBe(200);
    expect(userClaims.get("stu_1")).toEqual({ role: "student" });
    expect(getCollectionMap("chapters").size).toBeGreaterThan(20);

    const guardBoot = await bootstrapPost(
      makeReq(
        "/api/admin/bootstrap",
        "POST",
        {
          uid: "grd_1",
          email: "guardian@test.com",
          displayName: "Parent",
          role: "guardian",
          linkedStudentId: "stu_1",
        },
        { "x-bootstrap-secret": "test-bootstrap-secret-value" }
      )
    );
    expect(guardBoot.status).toBe(200);
    expect(getCollectionMap("guardianLinks").has("grd_1_stu_1")).toBe(true);

    // 2. Profile & settings update
    const patchRes = await mePatch(
      makeReq("/api/auth/me", "PATCH", { targetScore: 680, teachingLanguage: "ta-en" })
    );
    expect(patchRes.status).toBe(200);
    const meData = await (await meGet(makeReq("/api/auth/me"))).json();
    expect(meData.profile.targetScore).toBe(680);
    expect(meData.settings.teachingLanguage).toBe("ta-en");

    // 3. Seed 180-Q exam and verify answer keys are stripped before completion
    const ist = getISTParts();
    seed180QuestionsAndExam(ist.dateKey);

    const preStart = await (await examTodayGet(makeReq("/api/exams/today"))).json();
    expect(preStart.questions).toBeNull();

    const startRes = await examStartPost(makeReq("/api/exams/start", "POST", {}));
    expect(startRes.status).toBe(200);
    const { attempt } = await startRes.json();

    // Active exam blocks AI Teacher (text & live voice) to maintain integrity
    const lockedTeacher = await teacherPost(
      makeReq("/api/teacher", "POST", { message: "Solve Q1 for me", mode: "hint", language: "en" })
    );
    expect(lockedTeacher.status).toBe(403);

    const lockedLive = await liveSessionPost(
      makeReq("/api/teacher/live-session", "POST", { language: "ta-en", mode: "explain_simply" })
    );
    expect(lockedLive.status).toBe(403);

    // Finish early -> simulate completed OMR recognition -> confirm & score
    const finishRes = await examFinishPost(
      makeReq("/api/exams/finish", "POST", { attemptId: attempt.id })
    );
    expect(finishRes.status).toBe(200);

    // Results MUST still be forbidden before OMR confirmation
    const lockedResults = await examResultsGet(makeReq(`/api/exams/${attempt.id}/results`), {
      params: Promise.resolve({ attemptId: attempt.id }),
    });
    expect(lockedResults.status).toBe(403);

    // Simulate uploaded OMR recognition state & confirm bubbles (175 correct, 5 wrong on q_1..q_5)
    await new MockDocRef("examAttempts", attempt.id).update({
      status: "review_required",
      omrUploadIds: ["omr_test_1"],
      responses: Array.from({ length: 180 }, (_, idx) => ({ questionNumber: idx + 1, selectedOptions: [1],
        status: "answered", confidence: idx === 0 ? 0.6 : 0.99, needsReview: idx === 0 })),
    });
    const confirmedAnswers = Array.from({ length: 180 }, (_, idx) => ({
      questionNumber: idx + 1,
      selectedOptions: [idx < 5 ? 2 : 1],
      status: "answered" as const,
      manuallyReviewed: idx < 5,
    }));
    const withoutReview = await omrConfirmPost(makeReq("/api/exams/omr/confirm", "POST", {
      attemptId: attempt.id, reviewedUploadId: "omr_test_1", answers: confirmedAnswers,
    }));
    expect(withoutReview.status).toBe(400);

    const confirmRes = await omrConfirmPost(
      makeReq("/api/exams/omr/confirm", "POST", {
        attemptId: attempt.id,
        reviewedUploadId: "omr_test_1",
        reviewAccepted: true,
        answers: confirmedAnswers,
      })
    );
    expect(confirmRes.status).toBe(200);
    const confirmBody = await confirmRes.json();
    expect(confirmBody.breakdown.totalScore).toBe(175 * 4 - 5); // 695

    // Now results unlock cleanly
    const resultsRes = await examResultsGet(makeReq(`/api/exams/${attempt.id}/results`), {
      params: Promise.resolve({ attemptId: attempt.id }),
    });
    expect(resultsRes.status).toBe(200);
    const resultsBody = await resultsRes.json();
    expect(resultsBody.reviewItems).toHaveLength(180);
    expect(resultsBody.reviewItems.reduce((sum: number, item: { marks: number }) => sum + item.marks, 0)).toBe(confirmBody.breakdown.totalScore);
    const historyRes = await historyGet(makeReq("/api/student/history?kind=exam"));
    expect(await historyRes.json()).toMatchObject({ rows: [{ id: attempt.id, status: "completed", score: 695, counts: { correct: 175, incorrect: 5, unanswered: 0 } }] });

    // 4. Spaced repetition reactivation check: mark revision due in the past, GET /api/student/revision reactivates it
    const revId = `stu_1_rev_q_1`;
    await new MockDocRef("revisionTasks", revId).update({
      status: "completed",
      dueAt: "2020-01-01T00:00:00.000Z",
    });
    const revList = await (await revisionGet(makeReq("/api/student/revision"))).json();
    const reactivatedItem = revList.tasks.find((t: { id: string }) => t.id === revId);
    expect(reactivatedItem.status).toBe("pending");

    const revAdvance = await revisionPost(
      makeReq("/api/student/revision", "POST", { taskId: revId, mastered: true })
    );
    expect(revAdvance.status).toBe(200);

    // 5. Mistake Retry check + Quiz fresh unseen selection + strict Firestore undefined guard
    const mStart = await quizPost(
      makeReq("/api/quizzes", "POST", {
        mode: "mistakes",
        questionCount: 5,
      })
    );
    expect(mStart.status).toBe(200);
    const mStartBody = await mStart.json();

    const mSubmit = await quizPut(
      makeReq("/api/quizzes", "PUT", {
        quizId: mStartBody.quizId,
        answers: mStartBody.questions.map((q: { id: string }) => ({
          questionId: q.id,
          selectedOption: 3, // wrong on all
        })),
        durationSecondsObserved: 90,
      })
    );
    expect(mSubmit.status).toBe(200);
    expect(getCollectionMap("mistakeRecords").get("stu_1_q_1")?.repeatCount).toBe(2);

    const bank = getCollectionMap("questions");
    for (const [index, stem] of [
      "A metal expands when heated at constant pressure. Explain the density change.",
      "Find the minimum incident angle for total internal reflection in glass.",
      "How does the capacitance change when a dielectric fills the gap?",
      "What does the slope of a velocity-time graph represent?",
      "A rotating wheel slows at constant angular acceleration. Find its stopping time.",
    ].entries()) {
      const id = "fresh_" + index;
      bank.set(id, { ...bank.get("q_1"), id, stem, fingerprint: id });
    }
    const qStart = await quizPost(
      makeReq("/api/quizzes", "POST", {
        mode: "quick_test",
        questionCount: 5,
        subject: "Physics",
        freshGenerate: true,
      })
    );
    expect(qStart.status).toBe(200);
    const qStartBody = await qStart.json();
    expect(qStartBody.questions).toHaveLength(5);

    for (const xpDoc of getCollectionMap("xpEvents").values()) {
      expect(Object.prototype.hasOwnProperty.call(xpDoc, "metadata") && xpDoc.metadata === undefined).toBe(false);
    }

    // 6. Report faulty question -> guardian sees the linked student's activity but cannot regrade papers.
    const repRes = await reportPost(
      makeReq("/api/student/reports", "POST", {
        questionId: "q_2",
        attemptId: attempt.id,
        reason: "wrong_answer_key",
        details: "Unit discrepancy noticed in option 2",
      })
    );
    expect(repRes.status).toBe(200);
    expect(getCollectionMap("questions").get("q_2")?.validationStatus).toBe("quarantined");
    const repBody = await repRes.json();

    // Student cannot call guardian overview
    const stuForbidden = await guardianOverviewGet(makeReq("/api/guardian/overview"));
    expect(stuForbidden.status).toBe(403);

    // Switch caller to Guardian
    currentMockTokenUid = "grd_1";
    const gOverview = await guardianOverviewGet(makeReq("/api/guardian/overview"));
    expect(gOverview.status).toBe(200);
    const gOverviewBody = await gOverview.json();
    expect(gOverviewBody.performance.latestScore).toBe(695);

    const gResolve = await guardianReportsPost(
      makeReq("/api/guardian/reports", "POST", {
        reportId: repBody.reportId,
        questionId: "q_2",
        action: "retire_grant_bonus_all",
        notes: "Retiring confirmed ambiguous question and granting +4 bonus.",
      })
    );
    expect(gResolve.status).toBe(403);

    // A guardian-side request cannot change an authoritative score.
    const adjustedAttempt = getCollectionMap("examAttempts").get(attempt.id);
    expect((adjustedAttempt?.scoreBreakdown as { totalScore: number }).totalScore).toBe(695);

    const gPerfGet = await guardianPerfReportGet(makeReq("/api/guardian/performance-report"));
    expect(gPerfGet.status).toBe(200);
    const gPerfPost = await guardianPerfReportPost(
      makeReq("/api/guardian/performance-report", "POST", {})
    );
    expect(gPerfPost.status).toBe(200);

    const gExcuse = await guardianExcusePost(
      makeReq("/api/guardian/overview", "POST", {
        studentId: "stu_1",
        assignedDate: "2026-12-10",
        reason: "Medical clinic checkup in morning",
      })
    );
    expect(gExcuse.status).toBe(200);

    // Switch back to student and verify Live Voice transcript persistence works
    currentMockTokenUid = "stu_1";
    const livePersist = await liveSessionPut(
      makeReq("/api/teacher/live-session", "PUT", {
        conversationId: "conv_live_1",
        language: "ta-en",
        studentText: "Ohm law formula enna?",
        teacherText: "V equals I times R, Kavitha.",
      })
    );
    expect(livePersist.status).toBe(200);
    expect(getCollectionMap("teacherConversations").has("conv_live_1")).toBe(true);

    const tutorOnly = await liveSessionPut(makeReq("/api/teacher/live-session", "PUT", {
      conversationId: "conv_live_1",
      language: "ta-en",
      teacherText: "Water molecules split aagumbothu oxygen gas release aagum.",
    }));
    expect(tutorOnly.status).toBe(200);
    expect(await tutorOnly.json()).toMatchObject({ studentMsgId: null });
    const liveMessages = [...getCollectionMap("teacherMessages").values()].filter((message) => message.conversationId === "conv_live_1");
    expect(liveMessages.filter((message) => message.role === "student").map((message) => message.text))
      .toEqual(["Ohm law formula enna?"]);
    expect(getCollectionMap("teacherConversations").get("conv_live_1")?.title).toBe("Ohm law formula enna?");
  });
});
