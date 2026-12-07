import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/firebase/auth-guard";
import { skipExamTransaction } from "@/lib/scheduling/exam-lifecycle";
import { SkipExamRequestSchema } from "@/schemas/api-schemas";

export async function POST(req: NextRequest) {
  const auth = await authenticateRequest(req, ["student"]);
  if ("error" in auth) return auth.error;

  const body = await req.json().catch(() => ({}));
  const parsed = SkipExamRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid skip payload" }, { status: 400 });
  }

  try {
    const result = await skipExamTransaction(auth.user.uid, parsed.data.reason);
    return NextResponse.json(result);
  } catch (err) {
    const message = err instanceof Error ? err.message : "Cannot skip exam.";
    return NextResponse.json({ error: message }, { status: 400 });
  }
}
