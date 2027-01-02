import { redirect } from "next/navigation";
import { getCurrentUser } from "@/lib/auth/session";
import { LogOutButton } from "../_components/LogOutButton";
import { OnboardingForm } from "../_components/OnboardingForm";
import { PendingNameForm } from "../_components/PendingNameForm";

export default async function OnboardingPage({
  searchParams,
}: {
  searchParams: Promise<{ newSignup?: string }>;
}) {
  const user = await getCurrentUser();
  if (!user) redirect("/login");
  if (user.onboardingCompleted) redirect("/");

  if (!user.approved) {
    return (
      <main>
        <header className="screen-header-row">
          <h1 className="screen-header">Waiting for approval</h1>
        </header>
        <p className="note">
          {user.email} isn&apos;t on the league&apos;s email list, so an admin needs to let you in. Add your
          name so they know who you are, then check back here later.
        </p>
        <div className="card">
          <PendingNameForm initialName={user.displayName === user.email.toLowerCase() ? "" : user.displayName} />
        </div>
        <div className="card">
          <LogOutButton />
        </div>
      </main>
    );
  }

  const { newSignup } = await searchParams;

  return (
    <main>
      <header className="screen-header-row">
        <h1 className="screen-header">Welcome</h1>
      </header>

      <p className="note">
        Before you get started, set your display name and your roster name — both are
        required.
      </p>

      <div className="card">
        <OnboardingForm
          initialName={user.displayName}
          email={user.email}
          skipPassword={newSignup === "1"}
        />
      </div>
    </main>
  );
}
