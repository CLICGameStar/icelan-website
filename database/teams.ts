import { throwError } from "@/discord/error";
import { openDatabase } from "./main";
import type { DBEnrollment, DBParticipant, DBTeam } from "./model";
import { dbToParticipant, type Participant } from "./participants";

export type NewTeam = {
  name: string;
  creator: number;
  tournament_id: number;
};

export type Team = NewTeam & {
  id: number;
  rank: number | null;
  confirmed: boolean;
};

export type Enrollment = DBEnrollment;

export function dbToTeam(dbt: DBTeam): Team {
  return { ...dbt, confirmed: dbt.confirmed == 1 };
}

export async function createTeam(t: NewTeam): Promise<number> {
  const conn = await openDatabase();

  const insert = conn.transaction((t: NewTeam) => {
    const { lastInsertRowid } = conn
      .prepare(
        "INSERT INTO teams(name, creator, tournament_id, confirmed) VALUES(?, ?, ?, 0)",
      )
      .run(t.name, t.creator, t.tournament_id);

    conn
      .prepare(
        `INSERT INTO enrollments (participant_id, team_id, tournament_id) VALUES(?, ?, ?)`,
      )
      .run(t.creator, lastInsertRowid, t.tournament_id);

    return Number(lastInsertRowid);
  });

  return insert(t);
}

export async function deleteTeam(id: number) {
  const conn = await openDatabase();
  conn.prepare("DELETE FROM teams WHERE id = ?").run(id);
}

export async function insertEnrollment(e: Enrollment): Promise<number> {
  const conn = await openDatabase();
  const st = conn.prepare(
    "INSERT INTO enrollments(participant_id, team_id, tournament_id) VALUES(?, ?, ?)",
  );
  return st.run(e.participant_id, e.team_id, e.tournament_id)
    .lastInsertRowid as number;
}

export async function getTeam(id: number): Promise<Team> {
  const conn = await openDatabase();
  const st = conn.prepare<number, DBTeam>(`
    SELECT *
    FROM teams
    WHERE id = ?`);

  const team = st.get(id);
  if (!team) {
    throwError({ type: "not_found", message: "DB Team not found" });
  }
  return dbToTeam(team);
}

export async function getTeams(): Promise<Team[]> {
  const conn = await openDatabase();
  const st = conn.prepare<[], DBTeam>("SELECT * FROM teams");
  const teams = st.all();
  return teams.map(dbToTeam);
}

export async function getTeamsFromTournamentId(
  tournament_id: number,
): Promise<Team[]> {
  const conn = await openDatabase();
  return conn
    .prepare<number, DBTeam>(
      `
      SELECT *
      FROM teams
      WHERE tournament_id = ?`,
    )
    .all(tournament_id)
    .map(dbToTeam);
}

export async function getTeamsFromParticpantId(
  participant_id: number,
): Promise<Team[]> {
  const conn = await openDatabase();
  return conn
    .prepare<number, DBTeam>(
      `SELECT t.*
       FROM teams t
       JOIN enrollments e ON e.team_id = t.id
       WHERE e.participant_id = ?`,
    )
    .all(participant_id)
    .map(dbToTeam);
}

export async function getTeamFromNameAndTournamentName(
  team_name: string,
  tournament_name: string,
): Promise<Team | null> {
  const conn = await openDatabase();
  const team = conn
    .prepare<[string, string], DBTeam>(
      `
      SELECT t.*
      FROM teams t
      JOIN tournaments tr ON tr.id = t.tournament_id
      WHERE t.name = ?
       AND tr.name = ?`,
    )
    .get(team_name.trim(), tournament_name.trim().toLowerCase());
  return team ? dbToTeam(team) : null;
}

export async function getTeamFromTournamentNameAndCreator(
  tournament_name: string,
  creator_id: number,
): Promise<Team | null> {
  const conn = await openDatabase();
  const team = conn
    .prepare<[number, string], DBTeam>(
      `
      SELECT t.*
      FROM teams t
      JOIN tournaments tr ON tr.id = t.tournament_id
      WHERE t.creator = ?
       AND tr.name = ?`,
    )
    .get(creator_id, tournament_name.trim().toLowerCase());
  return team ? dbToTeam(team) : null;
}

export async function getTeamMembers(team_id: number): Promise<Participant[]> {
  const conn = await openDatabase();

  return conn
    .prepare<number, DBParticipant>(
      `SELECT p.*
      FROM participants p
      JOIN enrollments e ON e.participant_id = p.id
      WHERE e.team_id = ?`,
    )
    .all(team_id)
    .map(dbToParticipant);
}

export async function deleteEnrollment(
  participant_id: number,
  team_id: number,
) {
  const conn = await openDatabase();
  const st = conn.prepare(`
    DELETE FROM enrollments
    WHERE participant_id = ?
     AND team_id = ?`);
  return st.run(participant_id, team_id);
}

export async function confirmTeam(id: number) {
  (await openDatabase())
    .prepare(
      `UPDATE teams
      SET confirmed = 1
      WHERE id = ?`,
    )
    .run(id);
}

export async function getUnconfirmedTeamsFromTournamentId(
  tournament_id: number,
): Promise<Team[]> {
  return (await openDatabase())
    .prepare<number, DBTeam>(
      `SELECT *
      FROM teams
      WHERE tournament_id = ?
        AND confirmed = 0`,
    )
    .all(tournament_id)
    .map(dbToTeam);
}

export async function isConfirmed(id: number): Promise<boolean> {
  return (
    (await openDatabase())
      .prepare<number, number>("SELECT confirmed FROM teams WHERE id = ?")
      .get(id) === 1
  );
}

export async function getTeamCreatorId(id: number): Promise<number> {
  const creator_id = (await openDatabase())
    .prepare<number, number>(
      `SELECT creator
      FROM teams
      WHERE id = ?`,
    )
    .get(id);
  if (!creator_id) {
    throwError({ type: "not_found", message: "DB Team not found." });
  }
  return creator_id;
}

export async function getTeamFromName(team_name: string): Promise<Team | null> {
  const team = (await openDatabase())
    .prepare<[string], DBTeam>(
      `
      SELECT *
      FROM teams
      WHERE name = ?`,
    )
    .get(team_name.trim());
  return team ? dbToTeam(team) : null;
}

/**
 * Display label of each team of a tournament: the participant's username for
 * solo tournaments (the team itself is just "<participant>_<tournament>"), the team name otherwise.
 */
export async function getTeamLabels(
  tournament_id: number,
): Promise<Map<number, string>> {
  const rows = (await openDatabase())
    .prepare<number, { id: number; label: string }>(
      `SELECT t.id AS id,
         CASE WHEN tr.team_size = 1
           THEN COALESCE(
             (SELECT p.username FROM enrollments e
                JOIN participants p ON p.id = e.participant_id
              WHERE e.team_id = t.id LIMIT 1),
             t.name)
           ELSE t.name
         END AS label
       FROM teams t
         JOIN tournaments tr ON tr.id = t.tournament_id
       WHERE t.tournament_id = ?`,
    )
    .all(tournament_id);
  return new Map(rows.map((r) => [r.id, r.label]));
}

/**
 * Finds a team of a tournament from what an admin typed: a Discord mention (`<@id>`, resolves to the team
 * of that participant), a team name, or a participant's username (solo tournaments).
 */
export async function findTeamInTournament(
  tournament_id: number,
  query: string,
): Promise<Team | null> {
  const conn = await openDatabase();
  const q = query.trim();

  const mention = q.match(/^<@!?(\d+)>$/);
  if (mention) {
    const t = conn
      .prepare<[number, string], DBTeam>(
        `SELECT t.* FROM teams t
           JOIN enrollments e ON e.team_id = t.id
           JOIN participants p ON p.id = e.participant_id
         WHERE t.tournament_id = ? AND p.discord_id = ?`,
      )
      .get(tournament_id, mention[1]);
    return t ? dbToTeam(t) : null;
  }

  const byName = conn
    .prepare<[number, string], DBTeam>(
      "SELECT * FROM teams WHERE tournament_id = ? AND LOWER(name) = LOWER(?)",
    )
    .get(tournament_id, q);
  if (byName) return dbToTeam(byName);

  const byUsername = conn
    .prepare<[number, string], DBTeam>(
      `SELECT t.* FROM teams t
         JOIN enrollments e ON e.team_id = t.id
         JOIN participants p ON p.id = e.participant_id
       WHERE t.tournament_id = ? AND LOWER(p.username) = LOWER(?)`,
    )
    .get(tournament_id, q);
  return byUsername ? dbToTeam(byUsername) : null;
}

export async function getConfirmedTeamsFromTournamentId(
  tournament_id: number,
): Promise<Team[]> {
  return (await openDatabase())
    .prepare<number, DBTeam>(
      "SELECT * FROM teams WHERE tournament_id = ? AND confirmed = 1",
    )
    .all(tournament_id)
    .map(dbToTeam);
}
