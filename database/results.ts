import type { Database } from "better-sqlite3";

/**
 * Conventions used by the stage code:
 *  - `rank` columns (`teams.rank`, `stage_rankings.rank`) are 0-based: 0 = first place.
 *    This matches `ranking_points.rank` and the `participant_points` view, which joins on it directly.
 *    Tied teams share the same rank (competition ranking: 0, 1, 1, 3, ...).
 *  - `placement` (`match_slots.placement`, `match_advancements.placement`) is 1-based: 1 = winner of the match.
 */
export type FinalRank = { team_id: number; rank: number };

export function writeStageRankingSync(
  conn: Database,
  stage_id: number,
  ranks: FinalRank[],
) {
  conn.prepare("DELETE FROM stage_rankings WHERE stage_id = ?").run(stage_id);
  const insert = conn.prepare(
    "INSERT INTO stage_rankings(stage_id, team_id, rank) VALUES(?, ?, ?)",
  );
  for (const r of ranks) insert.run(stage_id, r.team_id, r.rank);
}

/** Sets `teams.rank` (this is what gives the points, through the `participant_points` view). */
export function writeTeamRanksSync(
  conn: Database,
  tournament_id: number,
  ranks: FinalRank[],
) {
  conn.prepare("UPDATE teams SET rank = NULL WHERE tournament_id = ?").run(tournament_id);
  const update = conn.prepare(
    "UPDATE teams SET rank = ? WHERE id = ? AND tournament_id = ?",
  );
  for (const r of ranks) update.run(r.rank, r.team_id, tournament_id);
}

/** Whether a points scale exists for tournaments with this number of teams. */
export async function hasRankingPoints(number_of_teams: number): Promise<boolean> {
  return number_of_teams >= 2;
}

/** Competition ranking (0, 1, 1, 3...) from items already sorted best-first. */
export function competitionRanks<T>(
  sorted: T[],
  sameAsPrevious: (a: T, b: T) => boolean,
): number[] {
  const ranks: number[] = [];
  sorted.forEach((item, i) => {
    ranks.push(i > 0 && sameAsPrevious(sorted[i - 1], item) ? ranks[i - 1] : i);
  });
  return ranks;
}
