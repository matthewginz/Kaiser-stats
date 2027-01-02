import Link from "next/link";
import { notFound } from "next/navigation";
import { canSeeNames } from "@/lib/auth/privacy";
import { getCurrentUser } from "@/lib/auth/session";
import { formatMatchDateLabel } from "@/lib/format";
import { LEAGUE_CAPACITY_BY_LEAGUE, LEAGUE_MINIMUM } from "@/lib/matchday/constants";
import { getScheduledGameById } from "@/lib/matchday/data";
import {
  computeMatchdayStatusTier,
  getRegistrationStatus,
  getRegistrationWindowUtc,
} from "@/lib/matchday/registration-window";
import { listPlayers } from "@/lib/stats-engine/data";
import { rosterDisplayName } from "@/lib/stats-engine/identity";
import { BackLink } from "../../_components/BackLink";
import { CapacityRing } from "../../_components/CapacityRing";
import { CheckedInNamesToggle } from "../../_components/CheckedInNamesToggle";
import { RegistrationStatusBar } from "../../_components/RegistrationStatusBar";
import { ScheduledGameStatusLine } from "../../_components/ScheduledGameStatusLine";
import { SelfCheckInButton } from "../../_components/SelfCheckInButton";

// Real Supabase-backed data, and getRegistrationStatus depends on the real
// wall-clock "now" — this page must never be cached or prerendered at build
// time.
export const dynamic = "force-dynamic";

export default async function CheckInPortalPage({
  params,
}: {
  params: Promise<{ gameId: string }>;
}) {
  const { gameId } = await params;
  const [game, user, players] = await Promise.all([getScheduledGameById(gameId), getCurrentUser(), listPlayers()]);
  if (!game) notFound();

  const now = new Date();
  const capacity = LEAGUE_CAPACITY_BY_LEAGUE[game.league];
  const checkedInCount = game.checkedInCanonicalIds.length;
  const tier = computeMatchdayStatusTier(
    now,
    game.date,
    game.league,
    checkedInCount,
    capacity,
    game.cutoffOverrideUtc,
  );
  const registrationStatus = getRegistrationStatus(now, game.date, game.league, game.cutoffOverrideUtc);
  const playerById = new Map(players.map((p) => [p.canonicalId, p]));
  const checkedInNames = game.checkedInCanonicalIds.map((id) => {
    const player = playerById.get(id);
    return player ? rosterDisplayName(player) : id;
  });

  return (
    <main>
      <BackLink fallbackHref="/matchday" />
      <header className="player-header">
        <h1 className="screen-header">{formatMatchDateLabel(game.date)}</h1>
        <ScheduledGameStatusLine tier={tier} kickoffLabel={game.kickoffLabel} venue={game.venue} />
        {user?.isAdmin && (
          <Link href={`/matchday/${gameId}/edit`} className="edit-game-button">
            Edit Game
          </Link>
        )}
      </header>

      {game.cancelled ? (
        <div className="game-cancelled-banner">This game has been cancelled.</div>
      ) : (
        <>
          <CheckedInNamesToggle
            className="checkedin-toggle checkedin-toggle-capacity"
            triggerLabel={<CapacityRing checkedIn={checkedInCount} capacity={capacity} minimum={LEAGUE_MINIMUM} />}
            triggerAriaLabel={`${checkedInCount} of ${capacity} checked in — click to see who`}
            names={canSeeNames(user) ? checkedInNames : null}
          />
          <RegistrationStatusBar
            tier={tier}
            {...getRegistrationWindowUtc(game.date, game.league, game.cutoffOverrideUtc)}
          />
          {user && (
            <SelfCheckInButton
              gameId={gameId}
              isCheckedIn={game.checkedInCanonicalIds.includes(user.canonicalId)}
              registrationOpen={registrationStatus === "open"}
            />
          )}
          {user?.isAdmin && (
            <Link href={`/matchday/${gameId}/draft`} className="start-draft-button">
              Start Draft
            </Link>
          )}
        </>
      )}
    </main>
  );
}
