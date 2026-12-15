import { NextRequest, NextResponse } from "next/server";
import { z } from "zod";
import { authenticateRequest } from "@/lib/firebase/auth-guard";
import { getAdminDb } from "@/lib/firebase/admin";
import { getISTParts } from "@/lib/scheduling/ist-clock";
import { getStudyPushKeys, PushSubscriptionSchema } from "@/lib/student/web-push";

const Body = z.discriminatedUnion("action", [
  z.object({ action: z.literal("enable"), subscription: PushSubscriptionSchema }),
  z.object({ action: z.literal("opened"), subscription: PushSubscriptionSchema }),
]);

export async function GET(req: NextRequest) {
  const auth = await authenticateRequest(req, ["student"]);
  if ("error" in auth) return auth.error;
  return NextResponse.json({ publicKey: getStudyPushKeys()?.publicKey ?? null });
}

export async function POST(req: NextRequest) {
  const auth = await authenticateRequest(req, ["student"]);
  if ("error" in auth) return auth.error;
  const parsed = Body.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ error: "Invalid reminder request. Use Chrome or the Kavitha NEET Android app." }, { status: 400 });
  if (!getStudyPushKeys()) return NextResponse.json({ error: "Push registration is unavailable." }, { status: 503 });
  const db = getAdminDb();
  const ref = db.collection("studentReminders").doc(auth.user.uid);
  const data = parsed.data;
  const date = getISTParts().dateKey;
  const matched = await db.runTransaction(async (tx) => {
    const existing = (await tx.get(ref)).data();
    if (data.action === "enable") {
      tx.set(ref, { enabled: true, subscription: data.subscription, lastOpenedDate: date }, { merge: true });
    } else if (existing?.enabled && existing.subscription?.endpoint === data.subscription.endpoint) {
      if (existing.lastOpenedDate !== date) tx.update(ref, { lastOpenedDate: date });
    } else return false;
    return true;
  });
  return NextResponse.json({ ok: true, matched });
}
