import { isPlausiblePlayerName } from "./identity";
import type { GameRecord, PlayerIdentity } from "./types";

export interface AuditReport {
  held: { gameId: string; date: string; daysHeld: number; reason: string }[];
  /** Published games whose goals don't add up to the score, minus the documented ones. */
  newMismatches: { gameId: string; score: string; goalScore: string }[];
  duplicateDates: { date: string; gameIds: string[] }[];
  /** Entries in the player list that aren't names ("14 people", "7 am"). */
  junkPlayers: string[];
}

/** The game ids listed in docs/known-score-mismatches.md's table. */
export function parseKnownMismatchIds(markdown: string): Set<string> {
  return new Set([...markdown.matchAll(/^\|\s*((?:[a-z]+-)?\d{4}-\d{2}-\d{2}-[a-z]+)\s*\|/gm)].map((m) => m[1] as string));
}

/**
 * The weekly health check, as one tested function instead of a script the
 * scheduled task rewrites every run (one rewrite read only the first 1000
 * goals and reported false mismatches). `games` must include held games.
 */
export function auditGames(
  games: GameRecord[],
  players: Pick<PlayerIdentity, "canonicalId" | "displayName" | "status">[],
  knownMismatchIds: Set<string>,
  todayIso: string,
): AuditReport {
  const goalCount = (g: GameRecord, team: "home" | "away") => g.goals.filter((goal) => goal.team === team).length;
  const byDate = new Map<string, string[]>();
  for (const g of games) byDate.set(g.date, [...(byDate.get(g.date) ?? []), g.gameId]);

  return {
    held: games
      .filter((g) => g.status === "pending_review")
      .map((g) => ({
        gameId: g.gameId,
        date: g.date,
        daysHeld: Math.round((Date.parse(todayIso) - Date.parse(g.date)) / 86_400_000),
        reason: g.reviewReason ?? "No reason was recorded.",
      })),
    newMismatches: games
      .filter(
        (g) =>
          g.status !== "pending_review" &&
          g.homeScore !== null &&
          g.awayScore !== null &&
          // Older seasons have scores but no goal-by-goal data at all.
          g.goals.length > 0 &&
          !knownMismatchIds.has(g.gameId) &&
          (goalCount(g, "home") !== g.homeScore || goalCount(g, "away") !== g.awayScore),
      )
      .map((g) => ({
        gameId: g.gameId,
        score: `${g.homeScore}:${g.awayScore}`,
        goalScore: `${goalCount(g, "home")}:${goalCount(g, "away")}`,
      })),
    duplicateDates: [...byDate].filter(([, ids]) => ids.length > 1).map(([date, gameIds]) => ({ date, gameIds })),
    // Real names can carry notes like "Oleg new (Stas)", so only the unmistakable: starts with a digit, or far too long.
    junkPlayers: players
      .filter((p) => !isPlausiblePlayerName(p.displayName) && (/^\d/.test(p.displayName.trim()) || p.displayName.length > 40))
      .filter((p) => !p.displayName.includes("@"))
      .map((p) => `${p.canonicalId}: ${p.displayName.slice(0, 60)}`),
  };
}
