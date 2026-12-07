import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/firebase/auth-guard";
import { getAdminDb } from "@/lib/firebase/admin";
import { UpdateSettingsSchema } from "@/schemas/api-schemas";

export async function GET(req: NextRequest) {
  const auth = await authenticateRequest(req);
  if ("error" in auth) return auth.error;

  const db = getAdminDb();
  const settingsSnap = await db.collection("userSettings").doc(auth.user.uid).get();

  return NextResponse.json({
    profile: auth.user.profile,
    settings: settingsSnap.exists ? settingsSnap.data() : null,
  });
}

export async function PATCH(req: NextRequest) {
  const auth = await authenticateRequest(req);
  if ("error" in auth) return auth.error;

  const json = await req.json().catch(() => null);
  const parsed = UpdateSettingsSchema.safeParse(json);
  if (!parsed.success) {
    return NextResponse.json(
      { error: "Invalid settings payload", issues: parsed.error.issues },
      { status: 400 }
    );
  }

  const now = new Date().toISOString();
  const db = getAdminDb();

  await db
    .collection("userSettings")
    .doc(auth.user.uid)
    .set(
      {
        uid: auth.user.uid,
        ...parsed.data,
        updatedAt: now,
      },
      { merge: true }
    );

  // Mirror targetScore and targetExamDate to user profile if provided
  if (parsed.data.targetScore !== undefined || parsed.data.targetExamDate !== undefined) {
    const profilePatch: Record<string, unknown> = { updatedAt: now };
    if (parsed.data.targetScore !== undefined) profilePatch.targetScore = parsed.data.targetScore;
    if (parsed.data.targetExamDate !== undefined) profilePatch.targetExamDate = parsed.data.targetExamDate;
    await db.collection("users").doc(auth.user.uid).set(profilePatch, { merge: true });
  }

  const updated = await db.collection("userSettings").doc(auth.user.uid).get();
  return NextResponse.json({ settings: updated.data() });
}
