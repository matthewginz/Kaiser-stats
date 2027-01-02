import { notFound, redirect } from "next/navigation";
import { canSeeNames } from "@/lib/auth/privacy";
import { getCurrentUser } from "@/lib/auth/session";
import { aggregateStandings, filterSeasonStandingRowsByYear } from "@/lib/stats-engine/aggregate";
import { listGameRecords, listPlayers, listSeasonStandingRows, listSeasonStatsCutoffs } from "@/lib/stats-engine/data";
import { mergePlayerSeasonStats, rollupGameRecords, selectStatsEligibleGames } from "@/lib/stats-engine/game-records";
import { formatPlusMinus, formatWDL } from "@/lib/format";
import { rosterDisplayName } from "@/lib/stats-engine/identity";
import { getPlayerGameLog, reconcileSpreadsheetYear } from "@/lib/stats-engine/player-game-log";
import { getPlayerDossier } from "@/lib/player-dossiers";
import { BackLink } from "../../_components/BackLink";
import { PlayerMatchRow } from "../../_components/PlayerMatchRow";
import { ScrollRestoration } from "../../_components/ScrollRestoration";
import { TabSelect } from "../../_components/TabSelect";

// Same real seasons as the Table/Past Matches pages' YEARS lists — "all" is
// an extra option (not a real year) showing this player's entire history,
// which will keep growing as more historical reports get backfilled (500ish
// games expected eventually, not just the current handful).
const ALL_YEARS_ID = "all";
const YEARS = ["2026", "2025", "2024", "2023", "2022", ALL_YEARS_ID];
const DEFAULT_YEAR = "2026";

function isYear(value: string | undefined): value is string {
  return value !== undefined && YEARS.includes(value);
}

export default async function PlayerDetailPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ year?: string }>;
}) {
  // Before any lookup, so a visitor can't even test which player ids exist.
  if (!canSeeNames(await getCurrentUser())) redirect("/login");

  const { id } = await params;
  const { year: rawYear } = await searchParams;
  const year = isYear(rawYear) ? rawYear : DEFAULT_YEAR;

  const [players, allRows, games, cutoffs] = await Promise.all([
    listPlayers(),
    listSeasonStandingRows(),
    listGameRecords(),
    listSeasonStatsCutoffs(),
  ]);

  const player = players.find((p) => p.canonicalId === id);
  if (!player) notFound();

  const rows = filterSeasonStandingRowsByYear(allRows, year);
  const { players: spreadsheetTotals } = aggregateStandings(rows, players, "merged");
  const eligibleGames = selectStatsEligibleGames(games, cutoffs, year);
  const reportTotals = rollupGameRecords(eligibleGames, players);
  const totals = mergePlayerSeasonStats(spreadsheetTotals, reportTotals);
  const stats = totals.find((p) => p.canonicalId === id);
  const summary = stats
    ? `${formatWDL(stats.wins, stats.ties, stats.losses)} · ${formatPlusMinus(stats.plusMinus)} · ${stats.goals} GOALS`
    : "0-0-0 · 0 · 0 GOALS";

  const dossier = getPlayerDossier(id);

  const fullLog = getPlayerGameLog(id, games);
  const log = year === ALL_YEARS_ID ? fullLog : fullLog.filter((entry) => entry.date.startsWith(year));

  // The totals above come from aggregateStandings/mergePlayerSeasonStats: for
  // any year with no season_stats_cutoff row, that merge is 100% spreadsheet
  // (see selectStatsEligibleGames's doc comment) — the per-game log below is
  // unconditional on cutoffs, so for those years it's a genuinely separate
  // view of the same season, not a subset that should sum to the totals above.
  const yearsShown = year === ALL_YEARS_ID ? YEARS.filter((y) => y !== ALL_YEARS_ID).map(Number) : [Number(year)];
  const hasSpreadsheetOnlyYear = yearsShown.some((y) => !cutoffs.has(y));

  // For a single spreadsheet-only season, spell out why the game list below
  // won't sum to the header's goal total: some of that player's games that
  // year were never reported per-scorer (no report at all, or a report that
  // gave only the score). Only meaningful for one concrete year — "All Years"
  // mixes cutoff and non-cutoff seasons, so it keeps the generic note.
  const singleSpreadsheetYear =
    year !== ALL_YEARS_ID && hasSpreadsheetOnlyYear && stats !== undefined && log.length > 0;
  const reconciliation = singleSpreadsheetYear ? reconcileSpreadsheetYear(stats.goals, log) : null;

  return (
    <main>
      <ScrollRestoration />
      <BackLink fallbackHref="/" />
      <header className="player-header">
        <h1 className="screen-header screen-header-name-case">{rosterDisplayName(player)}</h1>
        <p className="player-summary-line">{summary}</p>
      </header>

      {dossier && (
        <a
          className="dossier-card"
          href={dossier.url}
          target="_blank"
          rel="noopener noreferrer"
        >
          <span className="dossier-card-icon" aria-hidden>
            ⚽
          </span>
          <span className="dossier-card-body">
            <span className="dossier-card-kicker">Scouting dossier</span>
            <span className="dossier-card-blurb">{dossier.blurb}</span>
            <span className="dossier-card-meta">
              Full write-up on claude.ai · data snapshot {dossier.snapshot}
              <span className="dossier-card-arrow" aria-hidden>
                {" "}
                ↗
              </span>
            </span>
          </span>
        </a>
      )}

      <div className="tab-select-row">
        <TabSelect
          value={year}
          ariaLabel="Year"
          options={YEARS.map((y) => ({
            id: y,
            label: y === ALL_YEARS_ID ? "All Years" : y,
            href: `/players/${id}?year=${y}`,
          }))}
        />
      </div>

      {reconciliation && (
        <p className="note">
          <strong>
            {year}: {reconciliation.officialGoals} {reconciliation.officialGoals === 1 ? "goal" : "goals"}
          </strong>{" "}
          from the official {year} season spreadsheet.{" "}
          {reconciliation.trackedGoals} of {reconciliation.trackedGoals === 1 ? "it is" : "them are"}{" "}
          individually tracked in the {reconciliation.reportedGames} reported{" "}
          {reconciliation.reportedGames === 1 ? "game" : "games"} below
          {reconciliation.unaccountedGoals > 0 && (
            <>
              ; the other {reconciliation.unaccountedGoals}{" "}
              {reconciliation.noReportGames > 0 ? (
                <>
                  came in {reconciliation.noReportGames}{" "}
                  {reconciliation.noReportGames === 1 ? "game" : "games"} with no report
                </>
              ) : (
                <>weren&rsquo;t broken down to a scorer in that game&rsquo;s report</>
              )}
            </>
          )}
          . The games below aren&rsquo;t added on top of the spreadsheet total.
        </p>
      )}

      {hasSpreadsheetOnlyYear && log.length > 0 && !reconciliation && (
        <p className="note">
          * The totals above come from the official season spreadsheet for any year without
          live per-game tracking yet. The games below are individually tracked from email
          reports and are shown for reference — they aren&rsquo;t added into the totals above,
          since the spreadsheet already covers those seasons in full.
        </p>
      )}

      {log.length === 0 ? (
        <div className="empty-state">
          {year === ALL_YEARS_ID ? "No games logged yet." : `No games logged yet for ${year}.`}
        </div>
      ) : (
        <div className="player-match-row-list">
          {log.map((entry) => (
            <a
              key={entry.gameId}
              id={`game-${entry.gameId}`}
              href={`/matches/${entry.gameId}`}
              className="match-card-link"
            >
              <PlayerMatchRow entry={entry} />
            </a>
          ))}
        </div>
      )}
    </main>
  );
}
