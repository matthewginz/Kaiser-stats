"use client";

import { useState } from "react";

/**
 * A click target (the count badge on the list, or the capacity ring/count on
 * the check-in portal) that reveals who's checked in so far — display names
 * only, no admin metadata (see getGameCheckinDetails's doc comment for why
 * that function stays admin-gated). Names are members-only, see canSeeNames.
 */
export function CheckedInNamesToggle({
  className,
  triggerLabel,
  triggerAriaLabel,
  names,
}: {
  className?: string;
  triggerLabel: React.ReactNode;
  triggerAriaLabel: string;
  /** Null for a signed-out visitor: this is a client component, so passing real names would ship them. */
  names: string[] | null;
}) {
  const [open, setOpen] = useState(false);

  return (
    <div className={className}>
      <button
        type="button"
        className="checkedin-toggle-trigger"
        onClick={() => setOpen((o) => !o)}
        aria-expanded={open}
        aria-label={triggerAriaLabel}
      >
        {triggerLabel}
      </button>
      {open &&
        (names === null ? (
          <p className="checkedin-names-empty">
            <a href="/login">Log in</a> to see who&apos;s checked in.
          </p>
        ) : names.length === 0 ? (
          <p className="checkedin-names-empty">No one has checked in yet.</p>
        ) : (
          <ul className="checkedin-names-list">
            {names.map((name) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        ))}
    </div>
  );
}
