import { NextRequest, NextResponse } from "next/server";
import { createHash } from "node:crypto";
import { getAdminAuth, getAdminDb, isFirebaseAdminConfigured } from "@/lib/firebase/admin";
import { provisionUserWorkspace } from "@/lib/firebase/provision-user";
import type { UserProfile, UserRole } from "@/types/domain";

function getAllowedLoginEmails() {
  return (process.env.ALLOWED_LOGIN_EMAILS ?? "").split(",").map((email) => email.trim().toLowerCase()).filter(Boolean);
}

export function isEmailAuthorized(email?: string | null): boolean {
  const normalized = (email || "").trim().toLowerCase();
  return Boolean(normalized) && getAllowedLoginEmails().includes(normalized);
}

export interface AuthenticatedUser {
  uid: string;
  email: string;
  role: UserRole;
  linkedStudentId?: string;
  profile: UserProfile;
}

export function firestoreUnavailableResponse(error: unknown): NextResponse | null {
  if (typeof error !== "object" || error === null || !("code" in error)) return null;
  if (![4, 8, 14, "deadline-exceeded", "resource-exhausted", "unavailable"].includes(error.code as number | string)) {
    return null;
  }
  const quota = error.code === 8 || error.code === "resource-exhausted";
  return NextResponse.json({
    error: quota ? "The study database has reached a usage limit. Please try again later."
      : "The study database is temporarily unavailable. Please try again shortly.",
    code: quota ? "FIRESTORE_QUOTA_EXCEEDED" : "FIRESTORE_UNAVAILABLE",
  }, { status: 503 });
}

const rateBuckets = new Map<string, { count: number; resetAt: number }>();

export function checkRateLimit(key: string, maxRequests = 60, windowMs = 60_000): boolean {
  const now = Date.now();
  const entry = rateBuckets.get(key);
  if (!entry || now > entry.resetAt) {
    rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
    return true;
  }
  if (entry.count >= maxRequests) {
    return false;
  }
  entry.count += 1;
  return true;
}

const sharedRateLimits: Readonly<Record<string, number>> = {
  "/api/teacher": 12,
  "/api/teacher/live-session": 4,
  "/api/exams/omr/upload": 4,
  "/api/exams/prepare": 6,
  "/api/quizzes": 16,
};

export async function authenticateRequest(
  req: NextRequest,
  allowedRoles?: UserRole[]
): Promise<{ user: AuthenticatedUser } | { error: NextResponse }> {
  if (!isFirebaseAdminConfigured()) {
    return {
      error: NextResponse.json(
        {
          error: "Firebase Admin credentials are not configured on the server.",
          code: "FIREBASE_ADMIN_UNCONFIGURED",
        },
        { status: 503 }
      ),
    };
  }

  const authHeader = req.headers.get("authorization");
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : null;
  if (!token) {
    return {
      error: NextResponse.json({ error: "Missing Authorization Bearer token." }, { status: 401 }),
    };
  }

  try {
    const decoded = await getAdminAuth().verifyIdToken(token, true);
    if (!isEmailAuthorized(decoded.email)) {
      return {
        error: NextResponse.json(
          { error: "Access denied: this workspace is restricted to the authorized account only." },
          { status: 403 }
        ),
      };
    }

    const db = getAdminDb();
    let userSnap = await db.collection("users").doc(decoded.uid).get();

    // Auto-provision the authorized primary student on first verified Firebase Auth sign-in
    if (
      !userSnap.exists &&
      (decoded.email || "").trim().toLowerCase() === getAllowedLoginEmails()[0]
    ) {
      await provisionUserWorkspace({
        uid: decoded.uid,
        email: decoded.email!,
        displayName: "Kavitha",
        role: "student",
        setCustomClaims: true,
      });
      userSnap = await db.collection("users").doc(decoded.uid).get();
    }

    if (!userSnap.exists) {
      return {
        error: NextResponse.json(
          { error: "User profile not provisioned. Complete onboarding or admin bootstrap." },
          { status: 403 }
        ),
      };
    }

    const userData = userSnap.data() as UserProfile;

    const authoritativeRole = userData.role;
    if (allowedRoles && !allowedRoles.includes(authoritativeRole)) {
      return {
        error: NextResponse.json(
          { error: `Access denied for role '${authoritativeRole}'.` },
          { status: 403 }
        ),
      };
    }

    if (!checkRateLimit(`${decoded.uid}:${req.nextUrl.pathname}`)) {
      return {
        error: NextResponse.json({ error: "Too many requests. Please slow down." }, { status: 429 }),
      };
    }

    const maximum = sharedRateLimits[req.nextUrl.pathname];
    if (process.env.K_SERVICE && req.method !== "GET" && maximum) {
      const id = createHash("sha256").update(`${decoded.uid}:${req.nextUrl.pathname}`).digest("hex");
      const counter = db.collection("apiRateLimits").doc(id);
      const window = Math.floor(Date.now() / 60_000);
      const allowed = await db.runTransaction(async (tx) => {
        const previous = (await tx.get(counter)).data();
        const count = previous?.window === window ? Number(previous.count ?? 0) : 0;
        if (count >= maximum) return false;
        tx.set(counter, { window, count: count + 1 });
        return true;
      });
      if (!allowed) return { error: NextResponse.json({ error: "Too many requests. Try again in a minute." }, { status: 429 }) };
    }

    return {
      user: {
        uid: decoded.uid,
        email: decoded.email ?? userData.email ?? "",
        role: authoritativeRole,
        linkedStudentId: userData.linkedStudentId,
        profile: userData,
      },
    };
  } catch (err) {
    const unavailable = firestoreUnavailableResponse(err);
    if (unavailable) return { error: unavailable };
    const message = err instanceof Error ? err.message : "Authentication verification failed.";
    return {
      error: NextResponse.json({ error: message }, { status: 401 }),
    };
  }
}

export async function resolveAuthorizedStudentId(
  authUser: AuthenticatedUser,
  requestedStudentId?: string | null
): Promise<string | null> {
  if (authUser.role === "student") {
    if (requestedStudentId && requestedStudentId !== authUser.uid) {
      return null;
    }
    return authUser.uid;
  }

  // Guardian: verify link in guardianLinks collection
  const targetStudentId = requestedStudentId || authUser.linkedStudentId;
  if (!targetStudentId) return null;

  const linkSnap = await getAdminDb()
    .collection("guardianLinks")
    .doc(`${authUser.uid}_${targetStudentId}`)
    .get();

  return linkSnap.exists ? targetStudentId : null;
}
