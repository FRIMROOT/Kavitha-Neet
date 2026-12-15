import { createECDH, createHmac } from "node:crypto";
import { z } from "zod";

// Accept only Chrome's push service. Subscription data is supplied by an authenticated client.
export const PushSubscriptionSchema = z.object({
  endpoint: z.string().max(512).regex(/^https:\/\/fcm\.googleapis\.com\/fcm\/send\/[a-zA-Z0-9_:-]+$/),
  keys: z.object({ p256dh: z.string().regex(/^[\w-]{87}$/), auth: z.string().regex(/^[\w-]{22}$/) }),
});
export type StudySubscription = z.infer<typeof PushSubscriptionSchema>;

export function getStudyPushKeys() {
  const secret = process.env.CRON_SECRET;
  if (!secret) return null;
  const ec = createECDH("prime256v1");
  for (let i = 0; i < 8; i++) {
    const bytes = createHmac("sha256", secret).update(`kavitha-neet-web-push-v1:${i}`).digest();
    try {
      ec.setPrivateKey(bytes);
      return { publicKey: ec.getPublicKey().toString("base64url"), privateKey: bytes.toString("base64url") };
    } catch { /* Derive another candidate if the scalar is outside the curve order. */ }
  }
  throw new Error("Push credentials could not be initialized.");
}
