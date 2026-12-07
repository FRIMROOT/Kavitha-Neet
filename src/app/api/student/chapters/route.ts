import { NextRequest, NextResponse } from "next/server";
import { OFFICIAL_TOPICS } from "@/config/syllabus-2026";
import { authenticateRequest } from "@/lib/firebase/auth-guard";
import { getAdminDb } from "@/lib/firebase/admin";
import type { ConceptMasteryLevel } from "@/lib/scoring/concept-mastery";

const INVENTORY_TTL_MS = 5 * 60_000;
let inventoryRead: { expiresAt: number; result: ReturnType<typeof readChapterInventory> } | undefined;

async function readChapterInventory() {
  const inventory = await getAdminDb().collection("questions").where("validationStatus", "==", "auto_accepted")
    .select("chapterId", "topicId").get();
  const chapterCounts: Record<string, number> = Object.create(null);
  const topicCounts: Record<string, number> = Object.create(null);
  const topicChapters = new Map(OFFICIAL_TOPICS.map((topic) => [topic.id, topic.chapterId]));
  for (const doc of inventory.docs) {
    const { chapterId, topicId } = doc.data() as { chapterId?: string; topicId?: string };
    if (!chapterId) continue;
    chapterCounts[chapterId] = (chapterCounts[chapterId] ?? 0) + 1;
    if (topicId && topicChapters.get(topicId) === chapterId) {
      topicCounts[topicId] = (topicCounts[topicId] ?? 0) + 1;
    }
  }
  return { chapterCounts, topicCounts };
}

function chapterInventory() {
  const now = Date.now();
  if (inventoryRead && inventoryRead.expiresAt > now) return inventoryRead.result;
  const result = readChapterInventory().catch((error: unknown) => {
    if (inventoryRead?.result === result) inventoryRead = undefined;
    throw error;
  });
  inventoryRead = { expiresAt: now + INVENTORY_TTL_MS, result };
  return result;
}

export async function GET(req: NextRequest) {
  const auth = await authenticateRequest(req, ["student"]);
  if ("error" in auth) return auth.error;

  const db = getAdminDb();
  const [mastery, inventory, concepts] = await Promise.all([
    db.collection("masteryStats").where("studentId", "==", auth.user.uid).get(),
    chapterInventory(),
    db.collection("conceptMastery").where("studentId", "==", auth.user.uid).select("topicId", "level", "attempted", "correct").get(),
  ]);
  return NextResponse.json({
    mastery: mastery.docs.map((d) => d.data()),
    ...inventory,
    conceptMastery: concepts.docs.map((doc) => doc.data() as ConceptMasteryLevel),
  });
}
