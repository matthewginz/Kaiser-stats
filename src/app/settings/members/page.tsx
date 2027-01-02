import { requireAdmin } from "@/lib/auth/session";
import { listAllowedEmails, listMembers } from "@/lib/auth/members-data";
import { BackLink } from "../../_components/BackLink";
import { AllowedEmailsForm } from "../../_components/AllowedEmailsForm";
import { MembersTable } from "../../_components/MembersTable";
import { PendingMembers } from "../../_components/PendingMembers";

// Real Supabase-backed data — must never be cached or prerendered at build time.
export const dynamic = "force-dynamic";

export default async function MembersPage() {
  const admin = await requireAdmin("/settings");
  const [members, allowedEmails] = await Promise.all([listMembers(), listAllowedEmails()]);
  const pending = members.filter((m) => m.isPending);

  return (
    <main>
      <BackLink fallbackHref="/settings" />
      <header className="screen-header-row">
        <h1 className="screen-header">Members</h1>
      </header>
      {pending.length > 0 && <PendingMembers members={pending} />}
      <p className="note">
        Everyone who has actually logged in. Roster name is what shows in game reports and
        the live draft — display name is that person&apos;s own private login preference.
      </p>

      <MembersTable members={members.filter((m) => !m.isPending)} currentCanonicalId={admin.canonicalId} />

      <AllowedEmailsForm emails={allowedEmails} />
    </main>
  );
}
