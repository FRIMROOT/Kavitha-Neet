import { NextRequest, NextResponse } from "next/server";
import { getAdminDb } from "@/lib/firebase/admin";
import { authenticateRequest, firestoreUnavailableResponse } from "@/lib/firebase/auth-guard";
import { examHistoryRow, quizHistoryRow, type SavedQuizAttempt } from "@/lib/student/attempt-history";
import type { ExamAttemptRecord } from "@/types/domain";

export async function GET(req: NextRequest) {
  try {
    const auth = await authenticateRequest(req, ["student"]);
    if ("error" in auth) return auth.error;
    const kind = req.nextUrl.searchParams.get("kind");
    if (kind !== "quiz" && kind !== "exam") return NextResponse.json({ error: "Invalid history type." }, { status: 400 });
    const db = getAdminDb();
    const owned = (name: string) => db.collection(name).where("studentId", "==", auth.user.uid);
    const now = new Date();
    const rows = kind === "quiz"
      ? (await owned("quizAttempts").select("mode", "status", "startedAt", "completedAt", "summary").get()).docs
        .map((doc) => ({ ...doc.data(), id: doc.id }) as SavedQuizAttempt)
        .sort((a, b) => (b.startedAt ?? b.completedAt ?? "").localeCompare(a.startedAt ?? a.completedAt ?? ""))
        .map(quizHistoryRow)
      : (await owned("examAttempts").select("status", "assignedDate", "paperMode", "startedAt", "mainDeadline", "finalDeadline", "scoreBreakdown").get()).docs
        .map((doc) => examHistoryRow({ ...doc.data(), id: doc.id } as ExamAttemptRecord, now))
        .sort((a, b) => b.date.localeCompare(a.date));
    return NextResponse.json({ rows });
  } catch (error) {
    const unavailable = firestoreUnavailableResponse(error);
    if (unavailable) return unavailable;
    throw error;
  }
}
