import { requireAdmin } from "@/lib/auth/session";
import { formatMatchDateLabel, formatScoreLine } from "@/lib/format";
import { listGameRecords } from "@/lib/stats-engine/data";
import { BackLink } from "../../_components/BackLink";
import { DeleteMatchButton } from "../../_components/DeleteMatchButton";

export const dynamic = "force-dynamic";

/** Every game hidden from the public site because its goals didn't add up to its score. Without this list a held game is only reachable by typing its URL. */
export default async function HeldMatchesPage() {
  await requireAdmin("/matches");
  const held = (await listGameRecords({ includePending: true }))
    .filter((g) => g.status === "pending_review")
    .sort((a, b) => b.date.localeCompare(a.date));

  return (
    <main>
      <BackLink fallbackHref="/matches" />
      <header className="screen-header-row">
        <h1 className="screen-header">Held for review</h1>
      </header>
      <p className="note">
        These games are hidden from the site. If a goal is missing, copy the report, delete the game (×), then{" "}
        <a href="/matches/import">import it again</a>. Only use Approve as is when the rosters and goals are already
        right, since it can&rsquo;t add a missing goal.
      </p>

      {held.length === 0 && <div className="empty-state">Nothing is waiting for review.</div>}
      {held.map((game) => (
        <section key={game.gameId} className="card">
          <h2>
            {formatMatchDateLabel(game.date)} · {formatScoreLine(game.homeScore, game.awayScore)}{" "}
            <DeleteMatchButton gameId={game.gameId} date={game.date} />
          </h2>
          <p className="report-import-warning">{game.reviewReason ?? "No reason was recorded."}</p>
          <details>
            <summary>Report text</summary>
            <p style={{ whiteSpace: "pre-wrap" }}>{game.description ?? "No report text was saved."}</p>
          </details>
          <p>
            <a href={`/matches/${game.gameId}/edit`}>Approve as is</a>
          </p>
        </section>
      ))}
    </main>
  );
}
