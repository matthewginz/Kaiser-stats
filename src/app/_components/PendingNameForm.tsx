"use client";

import { useState, useTransition } from "react";
import { updateDisplayName } from "@/lib/auth/actions";

/** Lets someone waiting for approval tell the admin who they are. Nothing but this name is saved. */
export function PendingNameForm({ initialName }: { initialName: string }) {
  const [name, setName] = useState(initialName);
  const [message, setMessage] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    setMessage(null);
    startTransition(async () => {
      try {
        const result = await updateDisplayName(name);
        setMessage(result.ok ? "Saved. An admin will see this name with your request." : result.error);
      } catch {
        setMessage("Something went wrong — please try again.");
      }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="login-form">
      <label htmlFor="pending-name" className="login-form-label">
        Your full name
      </label>
      <input
        id="pending-name"
        type="text"
        required
        maxLength={60}
        value={name}
        onChange={(e) => setName(e.target.value)}
        className="login-form-input"
        disabled={isPending}
      />
      <button type="submit" className="login-form-submit" disabled={isPending || !name.trim()}>
        {isPending ? "Saving…" : "Save"}
      </button>
      {message && <p className="note" role="status">{message}</p>}
    </form>
  );
}
