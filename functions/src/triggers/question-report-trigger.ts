import * as admin from "firebase-admin";
import { onDocumentCreated } from "firebase-functions/v2/firestore";

export const onQuestionReported = onDocumentCreated(
  "questionReports/{reportId}",
  async (event) => {
    const data = event.data?.data() as { questionId?: string; reason?: string } | undefined;
    if (!data?.questionId) return;

    const db = admin.firestore();
    const now = new Date().toISOString();
    await db.collection("questions").doc(data.questionId).set(
      {
        validationStatus: "quarantined",
        updatedAt: now,
      },
      { merge: true }
    );
  }
);
