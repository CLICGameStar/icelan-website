import { throwError } from "@/discord/error";
import type { Database } from "better-sqlite3";
import { openDatabase } from "./main";
import type { DBStage } from "./model";
import { refreshIfFinished } from "./finish";
import { competitionRanks } from "./results";
import { getTeamLabels } from "./teams";

/** Free for all: every team in a lobby plays each configured match. */
export function buildFfa(
  conn: Database,
  stage_id: number,
  teams: number[],
  group_id = 0,
  match_count = 1,
) {
  if (teams.length < 2) {
    throwError({
      type: "invalid_data",
      source: "user",
      message: "Il faut au moins 2 équipes confirmées pour un free for all.",
    });
  }
  if (!Number.isInteger(match_count) || match_count < 1 || match_count > 100) {
    throwError({
      type: "invalid_data",
      source: "user",
      message: "Le nombre de matchs FFA doit être compris entre 1 et 100.",
    });
  }
  const insertMatch = conn.prepare(
    "INSERT INTO matches(stage_id, round, group_id, bracket) VALUES(?, ?, ?, 'main')",
  );
  const insertSlot = conn.prepare(
    "INSERT INTO match_slots(match_id, slot, team_id, is_bye) VALUES(?, ?, ?, 0)",
  );
  for (let round = 0; round < match_count; round++) {
    const match_id = insertMatch.run(stage_id, round, group_id).lastInsertRowid as number;
    teams.forEach((team_id, slot) => insertSlot.run(match_id, slot, team_id));
  }
}

export type FfaEntry = {
  team_id: number;
  label: string;
  score: number | null;
  match_scores: (number | null)[];
  group_id: number;
  rounds_played: number;
  rounds_total: number;
  /** 1-based, ties share a placement; null until every score in the stage is known */
  placement: number | null;
};

function getFfaStages(conn: Database, tournament_id: number) {
  return conn
    .prepare<number, DBStage>(
      "SELECT * FROM stages WHERE tournament_id = ? AND type = 'free_for_all' ORDER BY position",
    )
    .all(tournament_id);
}

function ffaEntriesForStage(
  conn: Database,
  stage: DBStage,
  labels: Map<number, string>,
): FfaEntry[] {
  const configuredMatchCount = readFfaSettings(stage.settings).match_count;
  const rows = conn
    .prepare<number, { team_id: number; score: number | null; group_id: number; round: number }>(
      `SELECT ms.team_id, ms.score, m.group_id, m.round
       FROM match_slots ms JOIN matches m ON m.id = ms.match_id
       WHERE m.stage_id = ? AND ms.team_id IS NOT NULL
       ORDER BY m.group_id, m.round, ms.slot`,
    )
    .all(stage.id);
  const roundCounts = new Map<number, number>();
  const teamScores = new Map<string, {
    team_id: number;
    group_id: number;
    total: number;
    rounds_played: number;
    scores_by_round: Map<number, number | null>;
  }>();
  for (const row of rows) {
    roundCounts.set(row.group_id, Math.max(roundCounts.get(row.group_id) ?? 0, row.round + 1));
    const key = `${row.group_id}:${row.team_id}`;
    const entry = teamScores.get(key) ?? {
      team_id: row.team_id,
      group_id: row.group_id,
      total: 0,
      rounds_played: 0,
      scores_by_round: new Map<number, number | null>(),
    };
    if (row.score !== null) {
      entry.total += row.score;
      entry.rounds_played++;
    }
    entry.scores_by_round.set(row.round, row.score);
    teamScores.set(key, entry);
  }
  const entries = [...teamScores.values()].map((entry) => {
    const rounds_total = configuredMatchCount ?? roundCounts.get(entry.group_id) ?? 0;
    return {
      team_id: entry.team_id,
      label: labels.get(entry.team_id) ?? `#${entry.team_id}`,
      score: entry.rounds_played > 0 ? entry.total : null,
      match_scores: Array.from(
        { length: rounds_total },
        (_, round) => entry.scores_by_round.get(round) ?? null,
      ),
      group_id: entry.group_id,
      rounds_played: entry.rounds_played,
      rounds_total,
      placement: null as number | null,
    };
  });
  const complete = entries.length > 0 && entries.every((entry) => entry.rounds_played === entry.rounds_total);
  if (complete) {
    const sorted = [...entries].sort((a, b) => (b.score ?? 0) - (a.score ?? 0));
    const ranks = competitionRanks(sorted, (a, b) => a.score === b.score);
    sorted.forEach((entry, index) => {
      entries.find((candidate) => candidate.team_id === entry.team_id)!.placement = ranks[index] + 1;
    });
  }
  return entries.sort(
    (a, b) =>
      a.group_id - b.group_id ||
      (a.score === null ? 1 : b.score === null ? -1 : b.score - a.score),
  );
}

/** Cumulative FFA scores, ranked globally once every team has a score for every match. */
export async function getFfaScores(
  tournament_id: number,
  stage_id?: number,
): Promise<FfaEntry[]> {
  const conn = await openDatabase();
  const stages = getFfaStages(conn, tournament_id);
  if (stages.length === 0) {
    throwError({
      type: "invalid_data",
      source: "user",
      message: "Ce tournoi n'est pas un free for all (ou n'a pas commencé).",
    });
  }
  const selected = stage_id === undefined ? stages : stages.filter((stage) => stage.id === stage_id);
  if (selected.length === 0) {
    throwError({ type: "not_found", message: "Phase FFA introuvable." });
  }
  const labels = await getTeamLabels(tournament_id);
  return selected.flatMap((stage) => ffaEntriesForStage(conn, stage, labels));
}

function readFfaSettings(settings: string) {
  try {
    return JSON.parse(settings) as {
      lobby_count?: number;
      match_count?: number;
    };
  } catch {
    return {};
  }
}

/**
 * Sets or corrects scores in one FFA match. Multi-lobby tournaments use 1-based lobby numbers;
 * a single-lobby tournament accepts the default lobby 0 or lobby 1.
 */
export async function setFfaScores(
  tournament_id: number,
  entries: { team_id: number; score: number }[],
  lobby_id = 0,
  match_number = 1,
) {
  const conn = await openDatabase();
  return conn.transaction(() => {
    const stages = getFfaStages(conn, tournament_id);
    if (stages.length === 0) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "Ce tournoi n'est pas un free for all (ou n'a pas commencé).",
      });
    }
    if (stages.length !== 1) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "Ce tournoi FFA utilise un ancien format à plusieurs phases; il faut le recréer.",
      });
    }
    const stage = stages[0];
    if (stage.state === "pending") {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "Cette phase FFA n'a pas encore commencé.",
      });
    }
    const settings = readFfaSettings(stage.settings);
    const lobbyCount = settings.lobby_count ?? 1;
    const matchCount = settings.match_count ?? 1;
    if (!Number.isInteger(match_number) || match_number < 1 || match_number > matchCount) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: `Choisis un match entre 1 et ${matchCount}.`,
      });
    }
    let group_id: number;
    if (lobbyCount > 1) {
      if (!Number.isInteger(lobby_id) || lobby_id < 1 || lobby_id > lobbyCount) {
        throwError({
          type: "invalid_data",
          source: "user",
          message: `Choisis un lobby entre 1 et ${lobbyCount}.`,
        });
      }
      group_id = lobby_id;
    } else {
      if (lobby_id !== 0 && lobby_id !== 1) {
        throwError({
          type: "invalid_data",
          source: "user",
          message: "Ce tournoi n'a qu'un seul lobby FFA.",
        });
      }
      group_id = 0;
    }
    if (entries.some((entry) => !Number.isFinite(entry.score))) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "Les scores doivent être des nombres finis.",
      });
    }

    const set = conn.prepare(
      `UPDATE match_slots SET score = ?
       WHERE team_id = ? AND match_id = (
         SELECT id FROM matches WHERE stage_id = ? AND group_id = ? AND round = ?
       )`,
    );
    for (const entry of entries) {
      if (set.run(entry.score, entry.team_id, stage.id, group_id, match_number - 1).changes === 0) {
        throwError({
          type: "invalid_data",
          source: "user",
          message: "Une des équipes ne participe pas à ce lobby.",
        });
      }
    }

    refreshIfFinished(conn, tournament_id);
  })();
}
