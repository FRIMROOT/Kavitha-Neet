import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authenticateRequest, resolveAuthorizedStudentId } from "@/lib/firebase/auth-guard";
import { getAdminDb } from "@/lib/firebase/admin";
import { resolveFaultyQuestionAndAdjustScores } from "@/lib/scoring/score-adjuster";

const ResolveReportSchema = z.object({
  reportId: z.string().regex(/^(?!__.*__$)[\w-]{1,150}$/),
  questionId: z.string().regex(/^(?!__.*__$)[\w-]{1,150}$/),
  action: z.enum(["retire_grant_bonus_all", "correct_answer_key", "dismiss_valid"]),
  correctedOption: z.union([z.literal(1), z.literal(2), z.literal(3), z.literal(4)]).optional(),
  notes: z.string().min(3).max(400),
});

export async function GET(req: NextRequest) {
  const auth = await authenticateRequest(req, ["guardian"]);
  if ("error" in auth) return auth.error;
  const studentId = await resolveAuthorizedStudentId(auth.user);
  if (!studentId) return NextResponse.json({ error: "No linked student found." }, { status: 403 });

  const db = getAdminDb();
  const [reportsSnap, adjSnap] = await Promise.all([
    db.collection("questionReports").where("studentId", "==", studentId).orderBy("createdAt", "desc").limit(30).get(),
    db.collection("scoreAdjustments").where("studentId", "==", studentId).orderBy("createdAt", "desc").limit(20).get(),
  ]);

  return NextResponse.json({
    reports: reportsSnap.docs.map((d) => d.data()),
    scoreAdjustments: adjSnap.docs.map((d) => d.data()),
  });
}

export async function POST(req: NextRequest) {
  const auth = await authenticateRequest(req, ["guardian"]);
  if ("error" in auth) return auth.error;
  const studentId = await resolveAuthorizedStudentId(auth.user);
  if (!studentId) return NextResponse.json({ error: "No linked student found." }, { status: 403 });

  const body = await req.json().catch(() => null);
  const parsed = ResolveReportSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid resolution payload", issues: parsed.error.issues }, { status: 400 });
  }
  const report = (await getAdminDb().collection("questionReports").doc(parsed.data.reportId).get()).data();
  if (report?.studentId !== studentId || report.questionId !== parsed.data.questionId) {
    return NextResponse.json({ error: "Report not found for the linked student." }, { status: 404 });
  }
  if (parsed.data.action !== "dismiss_valid") {
    return NextResponse.json({ error: "Send a verified correction to the application administrator." }, { status: 403 });
  }

  const res = await resolveFaultyQuestionAndAdjustScores(parsed.data);
  return NextResponse.json({ ok: true, ...res });
}
