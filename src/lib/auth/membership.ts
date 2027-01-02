import type { createServiceRoleClient } from "../supabase/client";
import type { PlayerIdentity } from "../stats-engine/types";

/**
 * Who counts as a real member. Anyone can create a login, so a new account
 * only gets in if its verified email is on the league's list (allowed_emails),
 * already belongs to a known player, or an admin approves it.
 *
 * No separate flag: an unmatched signup is a "provisional" row that hasn't
 * onboarded, and completeOnboarding() refuses to run until it's approved
 * (status "regular"). So anyone who has already onboarded is a member, which
 * also covers everyone who joined before approval existed.
 */
export function isApprovedAccount(status: PlayerIdentity["status"], onboardingCompletedAt: string | null): boolean {
  return status !== "provisional" || onboardingCompletedAt !== null;
}

export function normalizeEmail(email: string): string {
  return email.trim().toLowerCase();
}

/** Pulls every address out of pasted text, whatever separates them ("Ari Fox <ari@example.com>, ..."). */
export function parseEmails(text: string): string[] {
  const found = text.match(/[A-Z0-9._%+'-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)*\.[A-Z]{2,}/gi) ?? [];
  return Array.from(new Set(found.map(normalizeEmail)));
}

/** Fails closed: if the list can't be read, the signup waits for an admin instead of getting in. */
export async function isEmailAllowed(
  client: ReturnType<typeof createServiceRoleClient>,
  email: string,
): Promise<boolean> {
  const { data, error } = await client
    .from("allowed_emails")
    .select("email")
    .eq("email", normalizeEmail(email))
    .maybeSingle();
  return !error && data !== null;
}
