import { throwError } from "@/discord/error";
import type { Database } from "better-sqlite3";
import { openDatabase } from "./main";
import type { DBStage, DBTournament } from "./model";
import {
  eliminationRanksSync,
  ffaRanksSync,
  getStandingsSync,
  manualRanksSync,
  roundRobinRanksSync,
  speedrunRanksSync,
} from "./rankings";
import {
  writeStageRankingSync,
  writeTeamRanksSync,
  type FinalRank,
} from "./results";
import { getTeamLabels } from "./teams";
import { ensureRankingPointsSync } from "./points";

type Computed = {
  stageRanks: { stage_id: number; ranks: FinalRank[] }[];
  teamRanks: FinalRank[];
};

/** Final ranking of a tournament from its matches; throws a user-facing error if it isn't complete. */
export function computeTournamentRanking(conn: Database, tournament_id: number): Computed {
  const stages = conn
    .prepare<number, DBStage>("SELECT * FROM stages WHERE tournament_id = ? ORDER BY position")
    .all(tournament_id);
  if (stages.length === 0) {
    throwError({
      type: "invalid_data",
      source: "user",
      message: "Le tournoi n'a pas encore été lancé.",
    });
  }

  // Pool + final
  if (stages.length === 2 && stages[0].type === "round_robin" && stages[1].type === "single_elim") {
    const [pool, final] = stages;
    if (pool.state !== "finished") {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "La phase de poule n'est pas terminée.",
      });
    }
    const settings = JSON.parse(pool.settings) as {
      pool_count?: number;
      qualifiers_per_pool?: number;
    };
    const poolCount = settings.pool_count ?? 1;
    const qualifiersPerPool = settings.qualifiers_per_pool ?? 4;
    const standingsByPool = Array.from({ length: poolCount }, (_, index) =>
      getStandingsSync(conn, pool.id, poolCount > 1 ? index + 1 : 0),
    );
    const poolRanks = standingsByPool.flatMap((standings) =>
      standings.map((standing) => ({
        team_id: standing.team_id,
        rank: standing.rank,
      })),
    );
    const finalRanks = eliminationRanksSync(conn, final.id);
    const qualified = new Set(finalRanks.map((r) => r.team_id));
    const qualifiedCounts = standingsByPool.map((standings) =>
      standings.filter((standing) => standing.rank < qualifiersPerPool).length,
    );
    const eliminated = standingsByPool.flatMap((standings, poolIndex) =>
      standings
        .filter((standing) => !qualified.has(standing.team_id))
        .map((standing) => ({
          team_id: standing.team_id,
          rank: finalRanks.length + Math.max(0, standing.rank - qualifiedCounts[poolIndex]),
        })),
    );
    return {
      stageRanks: [
        { stage_id: pool.id, ranks: poolRanks },
        { stage_id: final.id, ranks: finalRanks },
      ],
      teamRanks: [...finalRanks, ...eliminated],
    };
  }

  const stage = stages[stages.length - 1];
  let ranks: FinalRank[];
  switch (stage.type) {
    case "manual":
      ranks = manualRanksSync(conn, stage.id);
      break;
    case "free_for_all":
      ranks = ffaRanksSync(conn, stage.id);
      break;
    case "single_elim":
    case "double_elim":
      ranks = eliminationRanksSync(conn, stage.id);
      break;
    case "round_robin":
      ranks = roundRobinRanksSync(conn, stage.id);
      break;
    case "speedrun":
      ranks = speedrunRanksSync(conn, stage.id);
      break;
  }
  return { stageRanks: [{ stage_id: stage.id, ranks }], teamRanks: ranks };
}

/**
 * Ends a tournament: stores the final ranking (`teams.rank`, which gives the points) and marks the
 * tournament finished. Can be run again on a finished tournament to recompute after a correction.
 */
export function endTournamentSync(conn: Database, tournament_id: number) {
  const { stageRanks, teamRanks } = computeTournamentRanking(conn, tournament_id);
  ensureRankingPointsSync(conn, teamRanks.length);
  for (const s of stageRanks) writeStageRankingSync(conn, s.stage_id, s.ranks);
  writeTeamRanksSync(conn, tournament_id, teamRanks);
  conn.prepare("UPDATE stages SET state = 'finished' WHERE tournament_id = ?").run(tournament_id);
  conn.prepare("UPDATE tournaments SET state = 'finished' WHERE id = ?").run(tournament_id);
}

/** Call after a correction: keeps the stored ranking in sync if the tournament is already over. */
export function refreshIfFinished(conn: Database, tournament_id: number) {
  const t = conn
    .prepare<number, DBTournament>("SELECT * FROM tournaments WHERE id = ?")
    .get(tournament_id);
  if (t?.state === "finished") endTournamentSync(conn, tournament_id);
}

export type FinalRankingEntry = {
  team_id: number;
  label: string;
  /** 0-based */
  rank: number;
  /** Points of this rank for every member of the team; null when no scale exists. Admin only. */
  points: number | null;
};

export async function endTournament(tournament_id: number): Promise<FinalRankingEntry[]> {
  const conn = await openDatabase();
  const t = conn
    .prepare<number, DBTournament>("SELECT * FROM tournaments WHERE id = ?")
    .get(tournament_id);
  if (!t) throwError({ type: "not_found", message: "DB Tournament not found." });
  if (t.state === "opened") {
    throwError({
      type: "invalid_data",
      source: "user",
      message: "Le tournoi n'a pas encore été lancé.",
    });
  }
  conn.transaction(() => endTournamentSync(conn, tournament_id))();
  return getFinalRanking(tournament_id);
}

/**
 * Final ranking of a finished tournament (empty otherwise). The `points` field is for admins:
 * never show it to players.
 */
export async function getFinalRanking(tournament_id: number): Promise<FinalRankingEntry[]> {
  const conn = await openDatabase();
  const t = conn
    .prepare<number, DBTournament>("SELECT * FROM tournaments WHERE id = ?")
    .get(tournament_id);
  if (!t || t.state !== "finished") return [];

  const labels = await getTeamLabels(tournament_id);
  const rows = conn
    .prepare<number, { id: number; rank: number }>(
      "SELECT id, rank FROM teams WHERE tournament_id = ? AND rank IS NOT NULL ORDER BY rank, id",
    )
    .all(tournament_id);
  const points = conn.prepare<[number, number], { points: number }>(
    "SELECT points FROM ranking_points WHERE number_of_teams = ? AND rank = ?",
  );
  return rows.map((r) => ({
    team_id: r.id,
    label: labels.get(r.id) ?? `#${r.id}`,
    rank: r.rank,
    points: rows.length < 2 ? null : (points.get(rows.length, r.rank)?.points ?? 0),
  }));
}
