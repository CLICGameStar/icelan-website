import { throwError } from "@/discord/error";
import { openDatabase } from "./main";
import type { DBParticipant } from "./model";

export type NewParticipant = {
  first_name: string;
  family_name: string;
  username: string;
  discord_username: string;
  discord_id: string;
  is_staff: boolean;
  is_donator: boolean;
};

export type Participant = NewParticipant & {
  id: number;
  points: number;
};

const PARTICIPANT_COLUMNS = `p.id, p.first_name, p.family_name, p.username, p.discord_username,
                            p.discord_id, p.is_staff, p.is_donator, pp.points AS points`;

export async function insertParticipantInDatabase(p: NewParticipant) {
  const conn = await openDatabase();
  const st = conn.prepare(
    "INSERT INTO participants(first_name, family_name, username, discord_username, discord_id, is_staff, is_donator, points) VALUES(?, ?, ?, ?, ?, ?, ?, ?)",
  );
  st.run(
    p.first_name,
    p.family_name,
    p.username,
    p.discord_username,
    p.discord_id,
    p.is_staff ? 1 : 0,
    p.is_donator ? 1 : 0,
    0,
  );
}

export async function insertParticipantsInDatabase(
  participants: NewParticipant[],
) {
  const conn = await openDatabase();
  const st = conn.prepare(
    "INSERT INTO participants(first_name, family_name, username, discord_username, discord_id, is_staff, is_donator, points) VALUES(?, ?, ?, ?, ?, ?, ?, ?)",
  );
  participants.forEach((p) =>
    st.run(
      p.first_name,
      p.family_name,
      p.username,
      p.discord_username,
      p.discord_id,
      p.is_staff ? 1 : 0,
      p.is_donator ? 1 : 0,
      0,
    ),
  );
}

export function dbToParticipant(dbp: DBParticipant): Participant {
  return {
    ...dbp,
    is_staff: dbp.is_staff === 1,
    is_donator: dbp.is_donator === 1,
  };
}

export async function getParticipants(): Promise<Participant[]> {
  const conn = await openDatabase();
  const st = conn.prepare<[], DBParticipant>(
    `SELECT ${PARTICIPANT_COLUMNS}
     FROM participants p
       LEFT JOIN participant_points pp ON pp.participant_id = p.id`,
  );
  return st.all().map(dbToParticipant);
}

export async function getParticipantFromDiscordId(
  discord_id: string,
): Promise<Participant> {
  const conn = await openDatabase();
  const st = conn.prepare<string, DBParticipant>(
    `SELECT ${PARTICIPANT_COLUMNS}
     FROM participants p
       LEFT JOIN participant_points pp ON pp.participant_id = p.id
     WHERE p.discord_id = ?`,
  );
  const participant = st.get(discord_id);
  if (!participant) {
    throwError({ type: "not_found", message: "DB participant not found." });
  }
  return dbToParticipant(participant);
}

export async function getParticipantsFromTournamentId(tournament_id: number) {
  const conn = await openDatabase();
  return conn
    .prepare<number, DBParticipant>(
      `SELECT ${PARTICIPANT_COLUMNS}
      FROM participants p
      LEFT JOIN participant_points pp ON pp.participant_id = p.id
      JOIN enrollments e ON e.participant_id = p.id
      WHERE e.tournament_id = ?`,
    )
    .all(tournament_id)
    .map(dbToParticipant);
}

export async function getParticipant(id: number): Promise<Participant> {
  const conn = await openDatabase();
  const st = conn.prepare<number, DBParticipant>(
    `SELECT ${PARTICIPANT_COLUMNS}
     FROM participants p
       LEFT JOIN participant_points pp ON pp.participant_id = p.id
     WHERE p.id = ?`,
  );
  const participant = st.get(id);
  if (!participant) {
    throwError({ type: "not_found", message: "DB participant not found." });
  }
  return dbToParticipant(participant);
}

export async function dropParticipantsTable() {
  const conn = await openDatabase();
  const st = conn.prepare("DROP TABLE IF EXISTS participants");
  st.run();
}

export async function deleteParticipantFromDiscordId(discord_id: string) {
  const conn = await openDatabase();
  conn.prepare("DELETE FROM participants WHERE discord_id = ?").run(discord_id);
}

export async function toggleStaffStatus(discord_id: string) {
  const conn = await openDatabase();
  const st = conn.prepare(
    "UPDATE participants SET is_staff = NOT is_staff WHERE discord_id = ?",
  );
  st.run(discord_id);
}

export async function toggleDonatorStatus(discord_id: string) {
  const conn = await openDatabase();
  const st = conn.prepare(
    "UPDATE participants SET is_donator = NOT is_donator WHERE discord_id = ?",
  );
  st.run(discord_id);
}
