import { OAuth2Client } from "google-auth-library";
import { timingSafeSecretMatch } from "./sanitize";

const google = new OAuth2Client();

export async function authorizeMaintenance(authorization: string | null) {
  const token = authorization?.startsWith("Bearer ") ? authorization.slice(7).trim() : null;
  if (token && timingSafeSecretMatch(token, process.env.CRON_SECRET)) return true;
  const audience = process.env.CRON_OIDC_AUDIENCE;
  const serviceAccount = process.env.CRON_OIDC_SERVICE_ACCOUNT;
  if (!token || !audience || !serviceAccount || token.length > 4096 || token.split(".").length !== 3) return false;
  try {
    const ticket = await google.verifyIdToken({ idToken: token, audience });
    const payload = ticket.getPayload();
    return payload?.email_verified === true && payload.email === serviceAccount;
  } catch {
    return false;
  }
}
