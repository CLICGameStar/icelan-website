import { throwError } from "@/discord/error";
import { openDatabase } from "./main";
import {
  DBTournament,
  type BracketType,
  type DBMatch,
  type DBMatchSlot,
  type DBStage,
  type StageState,
  type StageType,
  type TournamentState,
} from "./model";

export type NewTournament = {
  name: string;
  role_id: string;
  team_size: number;
  starts_at?: string;
  ends_at?: string;
};
export type Tournament = DBTournament;

export type NewStage = {
  tournament_id: number;
  position: number;
  name: string;
  type: StageType;
  settings?: string;
};
export type Stage = DBStage;

export type ManualStage = {
  stage_id: number;
  match_id: number;
  ranking: number[];
  points: number[];
};

export type NewMatch = {
  stage_id: number;
  round: number;
  bracket: BracketType;
};
export type Match = DBMatch;

export type NewMatchSlot = {
  match_id: number;
  slot: number;
  is_bye: boolean;
};
export type MatchSlot = {
  team_id: number | null;
  placement: number | null;
  score: number | null;
} & NewMatchSlot;
function dbToMatchSlot(ms: DBMatchSlot): MatchSlot {
  return {
    ...ms,
    is_bye: ms.is_bye === 1,
  };
}

export async function getTournament(id: number): Promise<Tournament> {
  const conn = await openDatabase();

  const dbTournament = conn
    .prepare<number, DBTournament>("SELECT * FROM tournaments WHERE id = ?")
    .get(id);

  if (!dbTournament) {
    throwError({ type: "not_found", message: "DB Tournament not found." });
  }

  return dbTournament;
}

export async function getCompetitions(): Promise<Tournament[]> {
  const conn = await openDatabase();

  const dbTournaments = conn
    .prepare<[], DBTournament>("SELECT * FROM tournaments")
    .all();

  return dbTournaments;
}

export async function getTournaments(): Promise<Tournament[]> {
  return (await openDatabase())
    .prepare<[], DBTournament>(
      `SELECT tr.*
      FROM tournaments tr
      WHERE NOT EXISTS(
        SELECT 1 FROM stages s
        WHERE s.tournament_id = tr.id AND s.type = 'speedrun'
    )`,
    )
    .all();
}

export async function getTournamentFromName(
  tournamentName: string,
): Promise<Tournament | null> {
  const conn = await openDatabase();

  const dbTournament = conn
    .prepare<string, DBTournament>("SELECT * FROM tournaments WHERE name = ?")
    .get(tournamentName.toLowerCase().trim());

  return dbTournament ?? null;
}

export async function getTournamentsFromParticipantId(
  participant_id: number,
): Promise<Tournament[]> {
  return (await openDatabase())
    .prepare<number, DBTournament>(
      `
      SELECT tr.*
      FROM tournaments tr
      JOIN enrollments e ON e.tournament_id = tr.id
      WHERE e.participant_id = ?
      `,
    )
    .all(participant_id);
}

export async function setTournamentState(id: number, state: TournamentState) {
  (await openDatabase())
    .prepare<
      [string, number],
      []
    >("UPDATE tournaments SET state = ? WHERE id = ?")
    .run(state, id);
}

export async function insertTournament(t: NewTournament): Promise<number> {
  return (await openDatabase())
    .prepare(
      "INSERT INTO tournaments(name, role_id, team_size, state, starts_at, ends_at) VALUES(?, ?, ?, 'opened', ?, ?)",
    )
    .run(
      t.name.trim().toLowerCase(),
      t.role_id,
      t.team_size,
      t.starts_at,
      t.ends_at,
    ).lastInsertRowid as number;
}

export async function insertStage(s: NewStage): Promise<number> {
  return (await openDatabase())
    .prepare(
      `
    INSERT INTO stages(tournament_id, position, name, type, state, settings)
    VALUES(?, ?, ?, ?, ?, ?)`,
    )
    .run(
      s.tournament_id,
      s.position,
      s.name,
      s.type,
      (s.position === 0 ? "running" : "pending") as StageState,
      s.settings ?? JSON.stringify({}),
    ).lastInsertRowid as number;
}

export async function getStage(id: number): Promise<Stage> {
  const stage = (await openDatabase())
    .prepare<number, DBStage>(
      `
    SELECT *
    FROM stages
    WHERE id = ?`,
    )
    .get(id);

  if (!stage) {
    throwError({ type: "not_found", message: "DB Stage not found." });
  }

  return stage;
}

export async function getManualStageFromTournamentId(
  tournament_id: number,
): Promise<ManualStage> {
  const conn = await openDatabase();
  const stage = conn
    .prepare<number, DBStage>(
      `SELECT *
      FROM stages
      WHERE tournament_id = ?`,
    )
    .get(tournament_id);

  if (!stage) {
    throwError({ type: "not_found", message: "DB Stage not found." });
  }
  if (stage.type !== "manual") {
    throwError({
      type: "invalid_data",
      source: "database",
      message: "Tournament not of manual type.",
    });
  }
  const match = conn
    .prepare<number, DBMatch>(
      `SELECT *
    FROM matches
    WHERE stage_id = ?`,
    )
    .get(stage.id);
  if (!match) {
    throwError({ type: "not_found", message: "DBMatch not found." });
  }

  return {
    stage_id: stage.id,
    match_id: match.id,
    ranking: await getMatchTeamIdsByPlacement(match.id),
    points: JSON.parse(stage.settings, (k, v) => k === "points"),
  };
}

export async function setManualStagePoints(stage_id: number, points: number[]) {
  (await openDatabase())
    .prepare(
      `UPDATE stages
      SET settings = ?
      WHERE id = ?`,
    )
    .run(JSON.stringify(points), stage_id);
}

export async function getStagesFromTournamentId(
  tournament_id: number,
): Promise<Stage[]> {
  return (await openDatabase())
    .prepare<number, DBStage>(
      `
    SELECT *
    FROM stages
    WHERE tournament_id = ?
    ORDER BY position ASC`,
    )
    .all(tournament_id);
}

export async function createMatch(
  m: NewMatch,
  slot_amount: number,
): Promise<number> {
  const match_id = await insertMatch(m);
  for (let i = 0; i < slot_amount; i++) {
    await insertMatchSlot({
      match_id: match_id,
      slot: i,
      is_bye: false,
    });
  }
  return match_id;
}

export async function insertMatch(m: NewMatch): Promise<number> {
  return (await openDatabase())
    .prepare(
      `INSERT INTO matches(stage_id, round, bracket)
      VALUES(?, ?, ?)`,
    )
    .run(m.stage_id, m.round, m.bracket).lastInsertRowid as number;
}

export async function getMatchesFromStageId(
  stage_id: number,
): Promise<Match[]> {
  return (await openDatabase())
    .prepare<number, DBMatch>(
      `
    SELECT *
    FROM matches
    WHERE stage_id = ?`,
    )
    .all(stage_id);
}

export async function insertMatchSlot(ms: NewMatchSlot): Promise<number> {
  return (await openDatabase())
    .prepare(
      `INSERT INTO match_slots(match_id, slot, is_bye)
      VALUES(?, ?, ?)`,
    )
    .run(ms.match_id, ms.slot, ms.is_bye ? 1 : 0).lastInsertRowid as number;
}

export async function getMatchSlots(match_id: number): Promise<MatchSlot[]> {
  return (await openDatabase())
    .prepare<number, DBMatchSlot>(
      `SELECT *
      FROM match_slots
      WHERE match_id = ?
      ORDER BY placement IS NULL, placement, slot`,
    )
    .all(match_id)
    .map(dbToMatchSlot);
}

export async function getMatchTeamIdsByPlacement(
  match_id: number,
): Promise<number[]> {
  return (await openDatabase())
    .prepare<number, { team_id: number }>(
      `SELECT team_id
      FROM match_slots
      WHERE match_id = ? AND team_id IS NOT NULL
      ORDER BY placement IS NULL, placement, slot`,
    )
    .all(match_id)
    .map((row) => row.team_id);
}

export async function setMatchSlotTeam(id: number, team_id: number | null) {
  if (team_id === null) {
    (await openDatabase())
      .prepare<number, null>(
        `UPDATE match_slots
        SET is_bye = 1
        WHERE id = ?`,
      )
      .run(id);
  } else {
    (await openDatabase())
      .prepare<[number, number], null>(
        `UPDATE match_slots
    SET team_id = ?
    WHERE id = ?`,
      )
      .run(team_id, id);
  }
}

export async function deleteTournament(id: number): Promise<number> {
  return (await openDatabase())
    .prepare("DELETE FROM tournaments WHERE id = ?")
    .run(id).lastInsertRowid as number;
}
