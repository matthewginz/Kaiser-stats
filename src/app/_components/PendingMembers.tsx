"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { approveMember, removeMember } from "@/lib/auth/actions";
import type { MemberRow } from "@/lib/auth/members-data";

/** Signups whose email wasn't on the league's list. They see nothing until approved here. */
export function PendingMembers({ members }: { members: MemberRow[] }) {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function run(action: () => Promise<{ ok: true } | { ok: false; error: string }>) {
    setError(null);
    startTransition(async () => {
      try {
        const result = await action();
        if (!result.ok) return setError(result.error);
        router.refresh();
      } catch {
        setError("Something went wrong — please try again.");
      }
    });
  }

  return (
    <section className="card">
      <h2>Waiting for approval ({members.length})</h2>
      <p className="note">The name is whatever they typed, so go by the email if you&apos;re not sure.</p>
      {error && <p className="note login-form-error">{error}</p>}
      <div className="table-scroll">
        <table>
          <thead>
            <tr>
              <th>Name</th>
              <th>Email</th>
              <th className="num"></th>
              <th className="num"></th>
            </tr>
          </thead>
          <tbody>
            {members.map((m) => (
              <tr key={m.canonicalId}>
                <td>{m.displayName === m.email ? "Not given" : m.displayName}</td>
                <td>{m.email}</td>
                <td className="num">
                  <button
                    type="button"
                    className="checkin-edit-save"
                    disabled={isPending}
                    onClick={() => run(() => approveMember(m.canonicalId))}
                  >
                    Approve
                  </button>
                </td>
                <td className="num">
                  <button
                    type="button"
                    className="checkin-edit-remove"
                    disabled={isPending}
                    onClick={() => run(() => removeMember(m.canonicalId))}
                  >
                    Decline
                  </button>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </section>
  );
}
