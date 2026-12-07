import * as admin from "firebase-admin";

if (!admin.apps.length) {
  admin.initializeApp();
}

export { onQuestionReported } from "./triggers/question-report-trigger";
