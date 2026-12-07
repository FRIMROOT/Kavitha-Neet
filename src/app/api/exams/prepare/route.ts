import { after, NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { getAdminDb } from "@/lib/firebase/admin";
import { authenticateRequest, firestoreUnavailableResponse } from "@/lib/firebase/auth-guard";
import { addDaysToDateKey, getISTParts } from "@/lib/scheduling/ist-clock";
import { getTodayExamState } from "@/lib/scheduling/exam-lifecycle";
import { prepareMobileExam, reserveMobileExamPreparation } from "@/lib/scheduling/mobile-exam-preparation";

export const maxDuration = 180;

const RequestSchema = z.object({
  afterAttemptId: z.string().max(150).regex(/^(?!__.*__$)[\w-]+$/).optional(),
});

export async function POST(req: NextRequest) {
  const auth = await authenticateRequest(req, ["student"]);
  if ("error" in auth) return auth.error;
  const parsed = RequestSchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid exam preparation request." }, { status: 400 });

  try {
    const today = getISTParts().dateKey;
    let date = today;
    if (parsed.data.afterAttemptId) {
      const attempt = (await getAdminDb().collection("examAttempts").doc(parsed.data.afterAttemptId).get()).data();
      if (attempt?.studentId !== auth.user.uid || attempt.status !== "completed") {
        return NextResponse.json({ error: "A completed exam is required to prepare the next paper." }, { status: 403 });
      }
      if (attempt.assignedDate === today) date = addDaysToDateKey(today, 1);
    }
    if (date === today) {
      const current = await getTodayExamState(auth.user.uid);
      if (current.exam || current.attempt) return NextResponse.json({ date, status: "ready" });
    }
    const preparation = await reserveMobileExamPreparation(date);
    if (preparation.run) {
      const run = preparation.run;
      after(() => prepareMobileExam(date, run, { allowGeneration: false }));
    }
    return NextResponse.json({ date, status: preparation.status }, { status: preparation.status === "preparing" ? 202 : 200 });
  } catch (error) {
    const unavailable = firestoreUnavailableResponse(error);
    if (unavailable) return unavailable;
    throw error;
  }
}
