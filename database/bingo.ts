import { throwError } from "@/discord/error";
import type { Database } from "better-sqlite3";
import { openDatabase } from "./main";

const BINGO_WIDTH = 5;
const BINGO_SIZE = BINGO_WIDTH * BINGO_WIDTH;
const DEFAULT_LINE_BONUS = 5;

export type BingoChallenge = {
  challenge_id: number;
  position: number;
  points: number;
  description: string;
};

export type BingoParticipant = {
  id: number;
  username: string;
  discord_id: string;
};

export type BingoCard = {
  participant: BingoParticipant;
  challenges: (BingoChallenge & { completed: boolean })[];
  completed_lines: number;
  line_bonus: number;
  points: number;
};

export type BingoAdminParticipant = {
  id: number;
  username: string;
  completed_challenge_ids: number[];
  completed_lines: number;
  points: number;
};

export type BingoAdminOverview = {
  challenges: BingoChallenge[];
  participants: BingoAdminParticipant[];
  line_bonus: number;
};

function completedLineCount(completedIds: Iterable<number>): number {
  const completed = new Set(completedIds);
  let count = 0;
  for (let line = 1; line <= BINGO_WIDTH; line++) {
    if (Array.from({ length: BINGO_WIDTH }, (_, col) => line * 10 + col + 1).every((id) => completed.has(id))) {
      count++;
    }
    if (Array.from({ length: BINGO_WIDTH }, (_, row) => (row + 1) * 10 + line).every((id) => completed.has(id))) {
      count++;
    }
  }
  return count;
}

function getLineBonusSync(conn: Database): number {
  return (
    conn
      .prepare<[], { value: number }>(
        "SELECT value FROM bingo_settings WHERE setting = 'line_bonus'",
      )
      .get()?.value ?? DEFAULT_LINE_BONUS
  );
}

function validateChallenge(points: number, description: string) {
  if (!Number.isInteger(points) || points < 0 || !description.trim()) {
    throwError({
      type: "invalid_data",
      source: "user",
      message: "Le défi doit avoir une description et un nombre entier de points positif ou nul.",
    });
  }
}

export async function getBingoChallenges(): Promise<BingoChallenge[]> {
  return (await openDatabase())
    .prepare<[], BingoChallenge>(
      "SELECT challenge_id, position, points, description FROM challenge WHERE position / 10 BETWEEN 1 AND 5 AND position % 10 BETWEEN 1 AND 5 ORDER BY position",
    )
    .all();
}

export async function getBingoAdminOverview(): Promise<BingoAdminOverview> {
  const conn = await openDatabase();
  const challenges = conn
    .prepare<[], BingoChallenge>(
      "SELECT challenge_id, position, points, description FROM challenge WHERE position / 10 BETWEEN 1 AND 5 AND position % 10 BETWEEN 1 AND 5 ORDER BY position",
    )
    .all();
  const participantRows = conn
    .prepare<[], { id: number; username: string }>(
      "SELECT id, username FROM participants ORDER BY username COLLATE NOCASE, id",
    )
    .all();
  const completedByParticipant = new Map<number, number[]>();
  for (const row of conn
    .prepare<[], { participant_id: number; challenge_id: number }>(
      "SELECT participant_id, challenge_id FROM bingos WHERE challenge_id BETWEEN 1 AND 25",
    )
    .all()) {
    const completed = completedByParticipant.get(row.participant_id) ?? [];
    completed.push(row.challenge_id);
    completedByParticipant.set(row.participant_id, completed);
  }

  const pointsByChallenge = new Map(challenges.map((challenge) => [challenge.challenge_id, challenge.points]));
  const positionByChallenge = new Map(challenges.map((challenge) => [challenge.challenge_id, challenge.position]));
  const line_bonus = getLineBonusSync(conn);
  const participants = participantRows.map((participant) => {
    const completed_challenge_ids = completedByParticipant.get(participant.id) ?? [];
    const completed_lines = completedLineCount(
      completed_challenge_ids.map((id) => positionByChallenge.get(id) ?? 0),
    );
    const points =
      completed_challenge_ids.reduce(
        (sum, challenge_id) => sum + (pointsByChallenge.get(challenge_id) ?? 0),
        0,
      ) +
      completed_lines * line_bonus;
    return { ...participant, completed_challenge_ids, completed_lines, points };
  });

  return { challenges, participants, line_bonus };
}

export async function getBingoCard(participant_id: number): Promise<BingoCard> {
  const conn = await openDatabase();
  const participant = conn
    .prepare<number, BingoParticipant>(
      "SELECT id, username, discord_id FROM participants WHERE id = ?",
    )
    .get(participant_id);
  if (!participant) throwError({ type: "not_found", message: "Participant introuvable." });
  const challenges = conn
    .prepare<number, BingoChallenge & { completed: number }>(
      `SELECT c.challenge_id, c.position, c.points, c.description,
              EXISTS (SELECT 1 FROM bingos b
                      WHERE b.participant_id = ? AND b.challenge_id = c.challenge_id) AS completed
       FROM challenge c
       WHERE c.position / 10 BETWEEN 1 AND 5 AND c.position % 10 BETWEEN 1 AND 5
       ORDER BY c.position`,
    )
    .all(participant_id)
    .map((challenge) => ({ ...challenge, completed: challenge.completed === 1 }));
  const completedIds = challenges
    .filter((challenge) => challenge.completed)
    .map((challenge) => challenge.position);
  const completed_lines = completedLineCount(completedIds);
  const line_bonus = getLineBonusSync(conn);
  return {
    participant,
    challenges,
    completed_lines,
    line_bonus,
    points:
      challenges.reduce((sum, challenge) => sum + (challenge.completed ? challenge.points : 0), 0) +
      completed_lines * line_bonus,
  };
}

export async function findBingoParticipant(username: string): Promise<BingoParticipant | null> {
  return (await openDatabase())
    .prepare<string, BingoParticipant>(
      `SELECT id, username, discord_id FROM participants
       WHERE LOWER(username) = LOWER(?)`,
    )
    .get(username.trim()) ?? null;
}

export async function setBingoChallenge(
  participant_id: number,
  challenge_id: number,
  completed: boolean,
) {
  if (!Number.isInteger(challenge_id) || challenge_id < 1 || challenge_id > BINGO_SIZE) {
    throwError({
      type: "invalid_data",
      source: "user",
      message: "Le numéro du défi doit être compris entre 1 et 25.",
    });
  }
  const conn = await openDatabase();
  return conn.transaction(() => {
    const participant = conn
      .prepare<number, { id: number }>("SELECT id FROM participants WHERE id = ?")
      .get(participant_id);
    const challenge = conn
      .prepare<number, { challenge_id: number }>(
        "SELECT challenge_id FROM challenge WHERE challenge_id = ?",
      )
      .get(challenge_id);
    if (!participant || !challenge) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "Participant ou défi introuvable.",
      });
    }
    if (completed) {
      conn
        .prepare("INSERT OR IGNORE INTO bingos(participant_id, challenge_id) VALUES(?, ?)")
        .run(participant_id, challenge_id);
    } else {
      conn
        .prepare("DELETE FROM bingos WHERE participant_id = ? AND challenge_id = ?")
        .run(participant_id, challenge_id);
    }
  })();
}

export async function updateBingoChallenge(
  challenge_id: number,
  position: number,
  points: number,
  description: string,
) {
  if (!Number.isInteger(challenge_id) || challenge_id < 1 || challenge_id > BINGO_SIZE) {
    throwError({
      type: "invalid_data",
      source: "user",
      message: "Le numéro du défi doit être compris entre 1 et 25.",
    });
  }
  if (
    !Number.isInteger(position) ||
    Math.floor(position / 10) < 1 ||
    Math.floor(position / 10) > BINGO_WIDTH ||
    position % 10 < 1 ||
    position % 10 > BINGO_WIDTH
  ) {
    throwError({
      type: "invalid_data",
      source: "user",
      message: "La position doit contenir deux chiffres entre 1 et 5 : ligne puis colonne, par exemple 24.",
    });
  }
  validateChallenge(points, description);
  const conn = await openDatabase();
  conn.transaction(() => {
    const challenge = conn
      .prepare<number, { position: number }>("SELECT position FROM challenge WHERE challenge_id = ?")
      .get(challenge_id);
    if (!challenge) throwError({ type: "not_found", message: "Défi introuvable." });
    const occupant = conn
      .prepare<[number, number], { challenge_id: number }>(
        "SELECT challenge_id FROM challenge WHERE position = ? AND challenge_id <> ?",
      )
      .get(position, challenge_id);
    if (occupant) {
      conn.prepare("UPDATE challenge SET position = 0 WHERE challenge_id = ?").run(occupant.challenge_id);
    }
    conn
      .prepare("UPDATE challenge SET position = ?, points = ?, description = ? WHERE challenge_id = ?")
      .run(position, points, description.trim(), challenge_id);
    if (occupant) {
      conn.prepare("UPDATE challenge SET position = ? WHERE challenge_id = ?")
        .run(challenge.position, occupant.challenge_id);
    }
  })();
}

export async function setBingoLineBonus(value: number) {
  if (!Number.isInteger(value) || value < 0) {
    throwError({
      type: "invalid_data",
      source: "user",
      message: "Le bonus doit être un nombre entier positif ou nul.",
    });
  }
  const conn = await openDatabase();
  conn
    .prepare(
      `INSERT INTO bingo_settings(setting, value) VALUES('line_bonus', ?)
       ON CONFLICT(setting) DO UPDATE SET value = excluded.value`,
    )
    .run(value);
}
