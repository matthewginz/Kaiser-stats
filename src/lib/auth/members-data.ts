import { createServiceRoleClient } from "../supabase/client";
import type { Position } from "../stats-engine/positions";
import { isApprovedAccount } from "./membership";

export interface MemberRow {
  canonicalId: string;
  displayName: string;
  email: string;
  isAdmin: boolean;
  isRemoved: boolean;
  /** Signed up, waiting for an admin (see membership.ts). */
  isPending: boolean;
  rosterName: string | null;
  positions: Position[];
}

/**
 * Everyone who has actually logged in (auth_user_id set — see
 * linkPlayerAfterLogin in actions.ts), not every player row: most rows are
 * backfilled from spreadsheets/reports and never had a real account. Plain
 * server-only data function, not a Server Action — this is read-only and
 * only ever called from the Settings > Members Server Component page, no
 * reason to expose it as a client-callable endpoint.
 */
export async function listMembers(): Promise<MemberRow[]> {
  const client = createServiceRoleClient();
  const { data } = await client
    .from("players")
    .select("canonical_id, display_name, known_emails, is_admin, status, roster_name, positions, onboarding_completed_at")
    .not("auth_user_id", "is", null)
    .order("display_name", { ascending: true });

  return (data ?? []).map((row) => ({
    canonicalId: row.canonical_id,
    displayName: row.display_name,
    email: row.known_emails?.[0] ?? "",
    isAdmin: row.is_admin,
    isRemoved: row.status === "deferred",
    isPending: !isApprovedAccount(row.status, row.onboarding_completed_at),
    rosterName: row.roster_name,
    positions: (row.positions ?? []) as Position[],
  }));
}

/** The auto-approve list, or null if it can't be read (e.g. the migration hasn't been run yet). */
export async function listAllowedEmails(): Promise<string[] | null> {
  const { data, error } = await createServiceRoleClient()
    .from("allowed_emails")
    .select("email")
    .order("email", { ascending: true });
  return error ? null : (data ?? []).map((row) => row.email);
}
