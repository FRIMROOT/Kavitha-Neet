import { NextRequest, NextResponse } from "next/server";
import { authenticateRequest } from "@/lib/firebase/auth-guard";
import { getAdminDb } from "@/lib/firebase/admin";
import { readQuestionInventory } from "@/lib/questions/question-inventory";
import type { ConceptMasteryLevel } from "@/lib/scoring/concept-mastery";

export async function GET(req: NextRequest) {
  const auth = await authenticateRequest(req, ["student"]);
  if ("error" in auth) return auth.error;

  const db = getAdminDb();
  const [mastery, inventory, concepts] = await Promise.all([
    db.collection("masteryStats").where("studentId", "==", auth.user.uid).get(),
    readQuestionInventory(db),
    db.collection("conceptMastery").where("studentId", "==", auth.user.uid).select("topicId", "level", "attempted", "correct").get(),
  ]);
  return NextResponse.json({
    mastery: mastery.docs.map((d) => d.data()),
    chapterCounts: inventory.chapterCounts,
    topicCounts: inventory.topicCounts,
    conceptMastery: concepts.docs.map((doc) => doc.data() as ConceptMasteryLevel),
  });
}
