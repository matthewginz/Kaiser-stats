import { createHash, timingSafeEqual } from "node:crypto";

const digest = (value: string) => createHash("sha256").update(value).digest();

/**
 * Guards the cron routes. Fails closed when CRON_SECRET is missing: comparing
 * against `Bearer ${undefined}` would let anyone in with "Bearer undefined".
 */
export function isAuthorizedCron(authHeader: string | null, secret = process.env.CRON_SECRET): boolean {
  if (!secret || !authHeader) return false;
  return timingSafeEqual(digest(authHeader), digest(`Bearer ${secret}`));
}
