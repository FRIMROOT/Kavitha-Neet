import { NextRequest, NextResponse } from "next/server";
import { isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { provisionUserWorkspace } from "@/lib/firebase/provision-user";
import { timingSafeSecretMatch } from "@/lib/security/sanitize";
import { BootstrapUserSchema } from "@/schemas/api-schemas";

/**
 * Protected admin endpoint for provisioning student/guardian accounts,
 * setting Firebase custom role claims, linking guardian->student,
 * and seeding official NEET syllabus & achievement definitions.
 */
export async function POST(req: NextRequest) {
  const secret = process.env.BOOTSTRAP_ADMIN_SECRET;
  const provided = req.headers.get("x-bootstrap-secret");

  if (!timingSafeSecretMatch(provided, secret)) {
    return NextResponse.json({ error: "Unauthorized bootstrap request." }, { status: 401 });
  }

  if (!isFirebaseAdminConfigured()) {
    return NextResponse.json({ error: "Firebase Admin not configured." }, { status: 503 });
  }

  const body = await req.json().catch(() => null);
  const parsed = BootstrapUserSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid payload", issues: parsed.error.issues }, { status: 400 });
  }

  const { uid, email, displayName, role, linkedStudentId } = parsed.data;
  await provisionUserWorkspace({
    uid,
    email,
    displayName,
    role,
    linkedStudentId,
    setCustomClaims: true,
  });

  return NextResponse.json({ ok: true, uid, role });
}
