import type { CurrentUser } from "./session";

/** Shown in place of every player's name to anyone who isn't a signed-in member. */
export const HIDDEN_NAME = "Hidden";

/**
 * Names, player ids (some are built from a name, e.g. "auto-isaac"), match
 * reports and profiles are members-only. Requires finished onboarding, not just
 * a session: OnboardingGate is client-side, so a half-signed-up account could
 * otherwise read pages directly. Check this on the server, before rendering:
 * hiding with CSS or in a client component would still send the name.
 */
export function canSeeNames(user: CurrentUser | null): user is CurrentUser {
  return user !== null && user.approved && user.onboardingCompleted;
}
