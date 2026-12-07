"use client";

import type { SanitizedQuestion, SubjectName, TrainingLevel } from "@/types/domain";

export type PracticeQuizMode =
  | "daily_quiz"
  | "quick_test"
  | "subject_test"
  | "chapter_test"
  | "pyq_practice"
  | "weak_topics"
  | "mistakes";

export interface StartPracticeSessionRequest {
  mode: PracticeQuizMode;
  questionCount: number;
  subject?: SubjectName | "Mixed";
  chapterId?: string;
  topicId?: string;
  difficulty?: "easy" | "medium" | "hard" | "mixed";
  trainingLevel?: TrainingLevel;
  adaptive?: boolean;
  freshGenerate?: boolean;
}

export interface StartPracticeSessionResponse {
  quizId: string;
  mode: string;
  questions: SanitizedQuestion[];
  fallbackNotice?: string;
  practiceLevel?: TrainingLevel;
}

/** Starts a timed practice session via POST /api/quizzes with a 55s timeout guard. */
export async function startPracticeSession(
  getIdToken: () => Promise<string | null>,
  payload: StartPracticeSessionRequest
): Promise<StartPracticeSessionResponse> {
  const token = await getIdToken();
  if (!token) {
    throw new Error("Please sign in to start a practice test.");
  }

  const controller = new AbortController();
  const timeout = window.setTimeout(() => controller.abort(), 65000);

  try {
    const res = await fetch("/api/quizzes", {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${token}`,
      },
      body: JSON.stringify(payload),
      signal: controller.signal,
    });

    const data = (await res.json().catch(() => null)) as
      | (StartPracticeSessionResponse & { error?: string })
      | null;

    if (!res.ok || !data || !Array.isArray(data.questions)) {
      throw new Error(data?.error || `Unable to start test (${res.status}).`);
    }

    if (data.questions.length === 0) {
      throw new Error("No questions matched this selection yet. Try another option.");
    }

    return data;
  } catch (err) {
    if (err instanceof DOMException && err.name === "AbortError") {
      throw new Error("Question preparation timed out. Please try a smaller question count or try again.");
    }
    throw err;
  } finally {
    window.clearTimeout(timeout);
  }
}
