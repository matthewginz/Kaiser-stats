"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import { addAllowedEmails, removeAllowedEmail } from "@/lib/auth/actions";

/** The emails that get in without an admin. Null means the list can't be read. */
export function AllowedEmailsForm({ emails }: { emails: string[] | null }) {
  const router = useRouter();
  const [text, setText] = useState("");
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleAdd(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    startTransition(async () => {
      try {
        const result = await addAllowedEmails(text);
        if (!result.ok) return setMessage(result.error);
        setText("");
        setMessage(`Added ${result.added} new. Let in ${result.approved} who were waiting.`);
        router.refresh();
      } catch {
        setMessage("Something went wrong — please try again.");
      }
    });
  }

  function handleRemove(email: string) {
    setMessage(null);
    startTransition(async () => {
      try {
        const result = await removeAllowedEmail(email);
        if (!result.ok) return setMessage(result.error);
        router.refresh();
      } catch {
        setMessage("Something went wrong — please try again.");
      }
    });
  }

  return (
    <section className="card">
      <h2>League email list{emails && ` (${emails.length})`}</h2>
      {emails === null ? (
        <p className="note login-form-error">
          The list isn&apos;t set up yet, so every new signup waits for approval. Run
          supabase/migrations/2027-01-02_allowed_emails.sql in Supabase.
        </p>
      ) : (
        <>
          <p className="note">
            Anyone who signs up with one of these gets in right away. Paste the To or Cc line of a league
            email to add everyone on it.
          </p>
          <form onSubmit={handleAdd} className="login-form">
            <label htmlFor="allowed-emails" className="login-form-label">
              Add emails
            </label>
            <textarea
              id="allowed-emails"
              rows={4}
              value={text}
              onChange={(e) => setText(e.target.value)}
              className="login-form-input"
              disabled={isPending}
            />
            <button type="submit" className="login-form-submit" disabled={isPending || !text.trim()}>
              {isPending ? "Saving…" : "Add to list"}
            </button>
          </form>
          {emails.length > 0 && (
            <details>
              <summary>Show the list</summary>
              <ul className="checkedin-names-list">
                {emails.map((email) => (
                  <li key={email}>
                    {email}{" "}
                    <button
                      type="button"
                      className="checkin-edit-remove"
                      disabled={isPending}
                      onClick={() => handleRemove(email)}
                      aria-label={`Remove ${email} from the list`}
                    >
                      Remove
                    </button>
                  </li>
                ))}
              </ul>
            </details>
          )}
        </>
      )}
      {message && <p className="note" role="status">{message}</p>}
    </section>
  );
}
