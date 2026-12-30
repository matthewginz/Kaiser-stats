import { readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { auditGames, parseKnownMismatchIds } from "../audit";
import type { GameRecord } from "../types";

const game = (gameId: string, over: Partial<GameRecord> = {}): GameRecord => ({
  gameId,
  date: gameId.slice(0, 10),
  league: "sunday",
  homeRoster: [],
  awayRoster: [],
  homeTeamLabel: "Orange",
  awayTeamLabel: "Blue",
  homeScore: 1,
  awayScore: 0,
  goals: [{ scorerCanonicalId: "p1", assistCanonicalId: null, team: "home" }],
  mvpCanonicalId: null,
  notableMentions: [],
  source: "test",
  ...over,
});

describe("auditGames", () => {
  it("reports held games, new mismatches and duplicate dates, and skips known or goal-less games", () => {
    const audit = auditGames(
      [
        game("2026-01-01-sunday"),
        game("2026-01-04-sunday", { status: "pending_review", homeScore: 2, reviewReason: "short" }),
        game("2026-01-11-sunday", { homeScore: 3 }),
        game("2026-01-18-sunday", { homeScore: 3 }),
        game("2023-01-01-sunday", { homeScore: 5, goals: [] }),
        game("2026-01-01-other"),
      ],
      [],
      new Set(["2026-01-18-sunday"]),
      "2026-01-14",
    );
    expect(audit.held).toEqual([{ gameId: "2026-01-04-sunday", date: "2026-01-04", daysHeld: 10, reason: "short" }]);
    expect(audit.newMismatches.map((m) => m.gameId)).toEqual(["2026-01-11-sunday"]);
    expect(audit.duplicateDates.map((d) => d.date)).toEqual(["2026-01-01"]);
  });

  it("spots player entries that aren't people, but not real names with notes", () => {
    const players = ["14 people", "7 am", "First half belonged to them, a lot of good passing", "Oleg new (Stas)", "Bo", "a@b.com"].map(
      (displayName, i) => ({ canonicalId: `p${i}`, displayName, status: "provisional" as const }),
    );
    expect(auditGames([], players, new Set(), "2026-01-14").junkPlayers).toHaveLength(3);
  });

  it("reads every id from the real known-mismatch doc", () => {
    expect(parseKnownMismatchIds(readFileSync("docs/known-score-mismatches.md", "utf-8")).size).toBe(13);
  });
});
