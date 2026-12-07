import type { DocumentData, Query } from "firebase-admin/firestore";

// Keep existing deployments usable while an index is missing or still building.
export async function readRecentDocuments(query: Query, dateField: string, count: number): Promise<DocumentData[]> {
  try {
    const snapshot = await query.orderBy(dateField, "desc").limit(count).get();
    return snapshot.docs.map((doc) => doc.data());
  } catch (error) {
    const detail = error as { code?: number | string; message?: string };
    if ((detail?.code !== 9 && detail?.code !== "failed-precondition") || !/index/i.test(detail.message ?? "")) throw error;
    const snapshot = await query.get();
    return snapshot.docs.map((doc) => doc.data())
      .sort((a, b) => String(b[dateField] ?? "").localeCompare(String(a[dateField] ?? "")))
      .slice(0, count);
  }
}
