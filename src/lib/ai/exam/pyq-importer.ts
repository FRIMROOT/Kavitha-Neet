import crypto from "crypto";
import { getAdminDb } from "@/lib/firebase/admin";

const PERMITTED_PYQ_HOSTS = new Set([
  "nta.ac.in",
  "www.nta.ac.in",
  "neet.nta.nic.in",
  "cdnbbsr.s3waas.gov.in",
  "ncert.nic.in",
  "www.ncert.nic.in",
]);

export interface SourceDiscoveryReport {
  checkedHosts: string[];
  discoveredCount: number;
  importedCount: number;
  skippedReason?: string;
}

export function isPermittedSourceUrl(rawUrl: string): boolean {
  try {
    const parsed = new URL(rawUrl);
    return parsed.protocol === "https:" && PERMITTED_PYQ_HOSTS.has(parsed.hostname.toLowerCase());
  } catch {
    return false;
  }
}

/**
 * Checks robots.txt politely on permitted official domains before attempting discovery.
 * Never bypasses authentication, CAPTCHAs, or disallowed paths.
 */
async function checkRobotsAllowed(origin: string, path: string): Promise<boolean> {
  try {
    const res = await fetch(`${origin}/robots.txt`, {
      signal: AbortSignal.timeout(5000),
      headers: { "User-Agent": "NEETSprintAI-EducationalIndexer/1.0" },
    });
    if (!res.ok) return true;
    const text = await res.text();
    const lines = text.split(/\r?\n/);
    let inWildcard = false;
    for (const line of lines) {
      const clean = line.split("#")[0].trim();
      if (/^User-agent:\s*\*/i.test(clean)) {
        inWildcard = true;
      } else if (/^User-agent:/i.test(clean)) {
        inWildcard = false;
      } else if (inWildcard && /^Disallow:\s*(.+)$/i.test(clean)) {
        const rule = clean.replace(/^Disallow:\s*/i, "").trim();
        if (rule === "/" || (rule && path.startsWith(rule))) {
          return false;
        }
      }
    }
    return true;
  } catch {
    return false;
  }
}

export async function runAutomatedPyqDiscovery(): Promise<SourceDiscoveryReport> {
  const db = getAdminDb();
  const checkedHosts: string[] = [];
  let discoveredCount = 0;

  const candidateOrigins = [
    { origin: "https://neet.nta.nic.in", archivePath: "/archive/" },
    { origin: "https://nta.ac.in", archivePath: "/Downloads" },
  ];

  for (const item of candidateOrigins) {
    if (!isPermittedSourceUrl(item.origin)) continue;
    checkedHosts.push(item.origin);

    const allowed = await checkRobotsAllowed(item.origin, item.archivePath);
    if (!allowed) continue;

    try {
      const res = await fetch(`${item.origin}${item.archivePath}`, {
        signal: AbortSignal.timeout(8000),
        headers: { "User-Agent": "NEETSprintAI-EducationalIndexer/1.0" },
      });
      if (!res.ok) continue;

      const html = await res.text();
      const pdfMatches = Array.from(html.matchAll(/href=["']([^"']*NEET[^"']*\.pdf)["']/gi)).slice(
        0,
        5
      );

      for (const m of pdfMatches) {
        const resolvedUrl = new URL(m[1], item.origin).toString();
        if (!isPermittedSourceUrl(resolvedUrl)) continue;
        const docId = crypto.createHash("sha256").update(resolvedUrl).digest("hex").slice(0, 20);
        const existing = await db.collection("sourceDocuments").doc(docId).get();
        if (!existing.exists) {
          discoveredCount += 1;
          await db.collection("sourceDocuments").doc(docId).set({
            id: docId,
            sourceUrl: resolvedUrl,
            host: new URL(resolvedUrl).hostname,
            status: "discovered_pending_extraction",
            discoveredAt: new Date().toISOString(),
          });
        }
      }
    } catch {
      // Gracefully continue using existing validated bank & AI original questions
    }
  }

  return {
    checkedHosts,
    discoveredCount,
    importedCount: 0,
    skippedReason:
      discoveredCount === 0
        ? "Official archives unreachable or no new public PDFs found; falling back to validated question bank and NCERT-aligned original generation."
        : undefined,
  };
}
