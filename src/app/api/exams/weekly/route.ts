import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest, firestoreUnavailableResponse } from "@/lib/firebase/auth-guard";
import { getAdminDb } from "@/lib/firebase/admin";
import { examHistoryRow } from "@/lib/student/attempt-history";
import { WEEKLY_MOCK_POLICY_START, weeklyMockProgress } from "@/lib/scheduling/weekly-mocks";
import type { ExamAttemptRecord } from "@/types/domain";

export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req, ["student"]);
    if ("error" in auth) return auth.error;
    const owned = getAdminDb().collection("examAttempts").where("studentId", "==", auth.user.uid);
    const fields = ["assignedDate", "status", "startedAt", "mainDeadline", "finalDeadline", "scoreBreakdown.totalScore"];
    const snapshot = await owned.where("assignedDate", ">=", WEEKLY_MOCK_POLICY_START).orderBy("assignedDate", "desc").select(...fields).get()
      .catch((error: { code?: string | number; message?: string }) => {
        if ((error.code === 9 || error.code === "failed-precondition") && /index/i.test(error.message ?? "")) return owned.select(...fields).get();
        throw error;
      });
    const now = new Date();
    const attempts = snapshot.docs.map((doc) => ({ ...doc.data(), id: doc.id }) as ExamAttemptRecord)
      .filter((attempt) => attempt.status !== "completed" || typeof attempt.scoreBreakdown?.totalScore === "number")
      .map((attempt) => examHistoryRow(attempt, now));
    const weekly = weeklyMockProgress(attempts.map((row) => ({ assignedDate: row.date, status: row.status as ExamAttemptRecord["status"] })), now);
    const pending = attempts.filter((row) => row.date >= WEEKLY_MOCK_POLICY_START && ["awaiting_omr", "review_required", "omr_uploaded"].includes(row.status))
      .sort((a, b) => Number(b.date === weekly.dateKey) - Number(a.date === weekly.dateKey) || a.date.localeCompare(b.date))[0];
    return NextResponse.json({ ...weekly, pendingAttemptId: pending?.id ?? null });
  } catch (error) {
    const unavailable = firestoreUnavailableResponse(error);
    if (unavailable) return unavailable;
    throw error;
  }
}
