import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/firebase/auth-guard";
import { startExamTransaction } from "@/lib/scheduling/exam-lifecycle";
import { StartExamRequestSchema } from "@/schemas/api-schemas";

export async function POST(req: NextRequest) {
  const auth = await authenticateRequest(req, ["student"]);
  if ("error" in auth) return auth.error;

  const body = await req.json().catch(() => ({}));
  const parsed = StartExamRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid request", issues: parsed.error.issues }, { status: 400 });
  }

  try {
    const attempt = await startExamTransaction(auth.user.uid, parsed.data.examId);
    return NextResponse.json({ attempt });
  } catch (err) {
    const message = err instanceof Error ? err.message : "Unable to start examination.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
