// Bulk historical backfill: parses every .txt report file in a directory
// through the exact same parser + identity-resolution + Supabase write path
// as the admin web UI (src/lib/report-parser/), instead of pasting each one
// into /matches/import by hand. Safe to re-run — a file whose game already
// exists (same date/league game_id) is skipped, not duplicated.
//
// Usage: npm run backfill-reports -- [directory]
// Defaults to private/sample-reports/ if no directory is given. Each file's
// game_id/source is derived from its filename (e.g. 2026-07-05-sunday.txt),
// same convention as scripts/parse-report.ts. Supports an optional
// "First pick: <name>" annotation line, same as that script.

import { config } from "dotenv";
config({ path: ".env.local" });
import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { deriveLeagueFromDate } from "../src/lib/matchday/registration-window";
import {
  extractFirstPickAnnotation,
  parseConsistentReport,
  parseReportText,
  resolveExtractionToGameRecord,
} from "../src/lib/report-parser/parse-report";
import { findGameOnDate, saveResolvedGame } from "../src/lib/report-parser/save";
import { createServiceRoleClient } from "../src/lib/supabase/client";
import type { PlayerIdentity } from "../src/lib/stats-engine/types";

const FILENAME_DATE_PATTERN = /^(\d{4}-\d{2}-\d{2})/;

// No web request is waiting here, so ride out a Gemini overload for ~6 minutes.
const RETRY_DELAYS_MS = [10_000, 30_000, 60_000, 120_000, 120_000];

const DEFAULT_DIR = path.join("private", "sample-reports");

async function fetchKnownPlayers(client: ReturnType<typeof createServiceRoleClient>): Promise<PlayerIdentity[]> {
  const { data } = await client
    .from("players")
    .select("canonical_id, display_name, aliases, known_emails, leagues, status");

  return (data ?? []).map((row) => ({
    canonicalId: row.canonical_id,
    displayName: row.display_name,
    aliases: row.aliases ?? [],
    knownEmails: row.known_emails ?? [],
    leagues: row.leagues ?? [],
    status: row.status,
  }));
}

async function main() {
  const dir = process.argv[2] ?? DEFAULT_DIR;
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) throw new Error("GEMINI_API_KEY must be set in .env.local");

  const files = readdirSync(dir)
    .filter((name) => name.toLowerCase().endsWith(".txt"))
    .sort();

  if (files.length === 0) {
    console.log(`No .txt files found in ${dir}. Nothing to do.`);
    return;
  }

  const client = createServiceRoleClient();
  // Accumulated across files in this run so a name auto-tracked from an
  // earlier file in the batch is recognized as already-known by a later
  // file (correct fuzzy-match flagging, and doesn't re-log the same player
  // as "newly auto-tracked" once per file) — same pattern as
  // scripts/backfill-to-supabase.ts.
  const knownPlayers = await fetchKnownPlayers(client);

  console.log(`Found ${files.length} report file(s) in ${dir}. Loaded ${knownPlayers.length} known players.\n`);

  let saved = 0;
  let skipped = 0;
  let failed = 0;
  const needsAttention: string[] = [];
  let totalProvisioned = 0;
  let totalFlagged = 0;

  for (const file of files) {
    const filePath = path.join(dir, file);
    const gameId = path.basename(file, ".txt");
    const rawFileText = readFileSync(filePath, "utf-8");
    const { firstPickRaw, threadText } = extractFirstPickAnnotation(rawFileText);

    console.log(`--- ${file} ---`);

    // The filename always encodes the real game date (e.g. "2025-08-09-saturday.txt").
    const filenameDate = FILENAME_DATE_PATTERN.exec(gameId)?.[1];
    if (!filenameDate) {
      console.error("  FAILED: the filename must start with the game date (YYYY-MM-DD).");
      failed += 1;
      continue;
    }
    const league = deriveLeagueFromDate(filenameDate);

    // Checked before parsing: costs no Gemini call and can't write player rows.
    const existing = await findGameOnDate(client, filenameDate);
    if (existing?.gameId.startsWith("draft-") && !existing.hasScore) {
      // Only the web import knows how to fill in a live draft's score.
      needsAttention.push(`${gameId}: NOT SAVED, a live draft exists for this date. Import it at /matches/import.`);
      console.warn("  Skipped — a live draft is waiting for this report.");
      skipped += 1;
      continue;
    }
    if (existing) {
      console.log(`  Skipped — already saved as ${existing.gameId} (${existing.status}).`);
      skipped += 1;
      continue;
    }

    let extraction;
    try {
      extraction = await parseConsistentReport(() => parseReportText(apiKey, threadText, RETRY_DELAYS_MS));
    } catch (err) {
      console.error(`  FAILED to parse: ${err instanceof Error ? err.message : err}`);
      needsAttention.push(`${gameId}: NOT SAVED, the report could not be parsed.`);
      failed += 1;
      continue;
    }

    // The filename wins over the date the model read: a recap sent as a reply
    // to an older game's thread carries that game's date (2026-11-22).
    extraction = { ...extraction, date: filenameDate, league };

    const resolved = resolveExtractionToGameRecord(
      extraction,
      knownPlayers,
      { gameId, source: `email:${gameId}`, fallbackDate: filenameDate, fallbackLeague: league },
      firstPickRaw,
    );

    if (resolved.gameRecord.status === "pending_review") {
      needsAttention.push(`${gameId}: held for review. ${resolved.gameRecord.reviewReason}`);
      console.warn(`  PENDING REVIEW (hidden from public stats until an admin saves it from Edit match): ${resolved.gameRecord.reviewReason}`);
    }
    if (resolved.firstPickWarning) {
      console.warn(`  ${resolved.firstPickWarning}`);
    }
    if (resolved.pickOrderWarning) {
      console.warn(`  ${resolved.pickOrderWarning}`);
    }

    const result = await saveResolvedGame(client, {
      gameRecord: resolved.gameRecord,
      provisionedPlayers: resolved.provisionedPlayers,
      flaggedNames: resolved.flaggedNames,
      rawText: threadText,
    });

    if (!result.ok) {
      if (result.error.includes("already exists")) {
        console.log(`  Skipped — ${result.error}`);
        skipped += 1;
      } else {
        console.error(`  FAILED to save: ${result.error}`);
        needsAttention.push(`${gameId}: NOT SAVED. ${result.error}`);
        failed += 1;
      }
      continue;
    }

    knownPlayers.push(...resolved.provisionedPlayers);
    totalProvisioned += resolved.provisionedPlayers.length;
    totalFlagged += resolved.flaggedNames.length;
    saved += 1;
    console.log(
      `  Saved (${resolved.provisionedPlayers.length} new player(s) auto-tracked, ${resolved.flaggedNames.length} flagged name(s)).`,
    );
  }

  console.log(
    `\nDone. ${saved} saved, ${skipped} skipped (already existed), ${failed} failed.\n` +
      `${totalProvisioned} new players auto-tracked across this run, ${totalFlagged} flagged names logged to unresolved_names_log.`,
  );

  if (needsAttention.length > 0) {
    console.log(`\nNEEDS ATTENTION:\n${needsAttention.map((line) => `- ${line}`).join("\n")}`);
  }
  // A game that wasn't saved must not look like a successful run.
  if (failed > 0) process.exitCode = 1;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
