// Read-only health check of the live database: held games, score mismatches,
// duplicate dates, open name questions, junk players, and every game saved in
// the last 45 days (to compare against the recap emails). Writes nothing.
//
// Usage: npm run audit-games
// Exits 1 when something needs a person.

import { config } from "dotenv";
config({ path: ".env.local" });
import { readFileSync } from "node:fs";
import { auditGames, parseKnownMismatchIds } from "../src/lib/stats-engine/audit";
import { listGameRecords, listPlayers } from "../src/lib/stats-engine/data";
import { createServiceRoleClient } from "../src/lib/supabase/client";

const RECENT_DAYS = 45;

function section(title: string, lines: string[]) {
  console.log(`\n${title}: ${lines.length === 0 ? "none" : lines.length}`);
  for (const line of lines) console.log(`- ${line}`);
}

async function main() {
  const todayIso = new Date().toISOString().slice(0, 10);
  const since = new Date(Date.now() - RECENT_DAYS * 86_400_000).toISOString();
  const [games, players, names] = await Promise.all([
    listGameRecords({ includePending: true }),
    listPlayers(),
    createServiceRoleClient()
      .from("unresolved_names_log")
      .select("raw_name, source, created_at")
      .is("resolved_at", null)
      .gte("created_at", since)
      .order("created_at", { ascending: false }),
  ]);
  if (names.error) throw new Error(`Could not read unresolved names: ${names.error.message}`);

  const known = parseKnownMismatchIds(readFileSync("docs/known-score-mismatches.md", "utf-8"));
  const audit = auditGames(games, players, known, todayIso);

  section("HELD FOR REVIEW", audit.held.map((h) => `${h.gameId} (${h.daysHeld} days): ${h.reason}`));
  section("NEW SCORE MISMATCHES", audit.newMismatches.map((m) => `${m.gameId}: score ${m.score}, goals ${m.goalScore}`));
  section("TWO GAMES ON ONE DATE", audit.duplicateDates.map((d) => `${d.date}: ${d.gameIds.join(", ")}`));
  section(`UNRESOLVED NAMES, last ${RECENT_DAYS} days`, (names.data ?? []).map((n) => `"${n.raw_name}" from ${n.source}`));
  section("JUNK PLAYER ENTRIES", audit.junkPlayers);
  section(
    `GAMES SAVED, last ${RECENT_DAYS} days`,
    games
      .filter((g) => g.date >= since.slice(0, 10))
      .sort((a, b) => b.date.localeCompare(a.date))
      .map((g) => `${g.date} ${g.gameId} ${g.homeScore ?? "?"}:${g.awayScore ?? "?"} ${g.status ?? "published"}`),
  );

  if (audit.held.length + audit.newMismatches.length + audit.duplicateDates.length > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
