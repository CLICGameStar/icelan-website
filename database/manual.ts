import { throwError } from "@/discord/error";
import type { Database } from "better-sqlite3";
import { openDatabase } from "./main";
import type { DBMatch, DBStage } from "./model";
import { refreshIfFinished } from "./finish";
import { getTeamLabels } from "./teams";

/** Creates the single match of a manual stage, with one slot per confirmed team. Returns the team count. */
export function buildManualStage(conn: Database, stage_id: number): number {
  const stage = conn
    .prepare<number, DBStage>("SELECT * FROM stages WHERE id = ?")
    .get(stage_id);
  if (!stage) throwError({ type: "not_found", message: "DB Stage not found." });

  const teams = conn
    .prepare<number, { id: number }>(
      "SELECT id FROM teams WHERE tournament_id = ? AND confirmed = 1 ORDER BY id",
    )
    .all(stage.tournament_id);
  if (teams.length === 0) {
    throwError({
      type: "invalid_data",
      source: "user",
      message: "Aucune équipe confirmée dans ce tournoi.",
    });
  }

  const match_id = conn
    .prepare(
      "INSERT INTO matches(stage_id, round, bracket) VALUES(?, 0, 'main')",
    )
    .run(stage_id).lastInsertRowid as number;
  const insertSlot = conn.prepare(
    "INSERT INTO match_slots(match_id, slot, team_id, is_bye) VALUES(?, ?, ?, 0)",
  );
  teams.forEach((t, i) => insertSlot.run(match_id, i, t.id));
  return teams.length;
}

export type ManualRankingEntry = {
  team_id: number;
  label: string;
  placement: number | null;
};

export async function getManualStage(tournament_id: number) {
  const conn = await openDatabase();
  const stage = conn
    .prepare<number, DBStage>(
      "SELECT * FROM stages WHERE tournament_id = ? AND type = 'manual'",
    )
    .get(tournament_id);
  if (!stage) return null;
  const match = conn
    .prepare<number, DBMatch>("SELECT * FROM matches WHERE stage_id = ?")
    .get(stage.id);
  return match ? { stage, match } : null;
}

/** Current state of the manual ranking: every team, ordered by placement (unplaced last). */
export async function getManualRanking(
  tournament_id: number,
): Promise<ManualRankingEntry[]> {
  const manual = await getManualStage(tournament_id);
  if (!manual) {
    throwError({
      type: "invalid_data",
      source: "user",
      message: "Ce tournoi n'est pas un tournoi manuel (ou n'a pas commencé).",
    });
  }
  const conn = await openDatabase();
  const labels = await getTeamLabels(tournament_id);
  return conn
    .prepare<
      number,
      { team_id: number; placement: number | null }
    >(
      `SELECT team_id, placement FROM match_slots
       WHERE match_id = ? AND team_id IS NOT NULL
       ORDER BY placement IS NULL, placement, slot`,
    )
    .all(manual.match.id)
    .map((r) => ({ ...r, label: labels.get(r.team_id) ?? `#${r.team_id}` }));
}

/**
 * Sets the order of a manual tournament (it only becomes official with `/end_tournament`). `orderedTeamIds` must contain every team of the stage
 * exactly once, best first. Can be called again to correct the ranking.
 */
export async function setManualRanking(
  tournament_id: number,
  orderedTeamIds: number[],
) {
  const manual = await getManualStage(tournament_id);
  if (!manual) {
    throwError({
      type: "invalid_data",
      source: "user",
      message: "Ce tournoi n'est pas un tournoi manuel (ou n'a pas commencé).",
    });
  }
  const conn = await openDatabase();

  conn.transaction(() => {
    const slots = conn
      .prepare<number, { slot: number; team_id: number }>(
        "SELECT slot, team_id FROM match_slots WHERE match_id = ? AND team_id IS NOT NULL",
      )
      .all(manual.match.id);

    const expected = new Set(slots.map((s) => s.team_id));
    const given = new Set(orderedTeamIds);
    if (given.size !== orderedTeamIds.length) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "Une équipe apparaît plusieurs fois dans le classement.",
      });
    }
    if (
      expected.size !== given.size ||
      [...expected].some((id) => !given.has(id))
    ) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: `Le classement doit contenir exactement les ${expected.size} équipes du tournoi.`,
      });
    }

    const setPlacement = conn.prepare(
      "UPDATE match_slots SET placement = ? WHERE match_id = ? AND team_id = ?",
    );
    orderedTeamIds.forEach((team_id, i) =>
      setPlacement.run(i + 1, manual.match.id, team_id),
    );

    refreshIfFinished(conn, tournament_id);
  })();
}
