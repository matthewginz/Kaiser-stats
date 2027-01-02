/** Explains the hidden names to a signed-out visitor and points them at login. */
export function NamesHiddenNote({ what = "Player names are" }: { what?: string }) {
  return (
    <p className="note">
      {what} only visible to league members. <a href="/login">Log in</a> to see them.
    </p>
  );
}
