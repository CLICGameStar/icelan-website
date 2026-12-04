import { throwError } from "@/discord/error";
import sqlite3, { type Database } from "better-sqlite3";
import { randomUUID } from "node:crypto";
import { existsSync, unlinkSync, writeFileSync } from "node:fs";
import { mkdir, readFile } from "node:fs/promises";
import { basename, dirname, extname, join, resolve } from "node:path";

async function readMigration(): Promise<string> {
  return await readFile("database/migration.sql", "utf-8");
}
async function readSeed(): Promise<string> {
  return await readFile("database/seed.sql", "utf-8");
}

var conn: Database | null = null;

function gridCoordinateFromLinearPosition(position: number): number {
  return (Math.floor((position - 1) / 5) + 1) * 10 + ((position - 1) % 5) + 1;
}

function isGridCoordinate(position: number): boolean {
  return (
    Number.isInteger(position) &&
    Math.floor(position / 10) >= 1 &&
    Math.floor(position / 10) <= 5 &&
    position % 10 >= 1 &&
    position % 10 <= 5
  );
}

function getSeedDisabledPath(databasePath: string): string | null {
  return databasePath === ":memory:"
    ? null
    : `${resolve(databasePath)}.seed-disabled`;
}

export function migrateBingoTables(database: Database) {
  const tables = new Set(
    database
      .prepare<[], { name: string }>(
        "SELECT name FROM sqlite_master WHERE type = 'table' AND name IN ('challenge', 'bingos')",
      )
      .all()
      .map((row) => row.name),
  );
  if (!tables.has("challenge")) return;

  const challengeColumns = database.pragma("table_info(challenge)") as {
    name: string;
    type: string;
    pk: number;
  }[];
  const challengeId = challengeColumns.find((column) => column.name === "challenge_id");
  const hasPosition = challengeColumns.some((column) => column.name === "position");
  const challengeDefinition = database
    .prepare<[], { sql: string }>(
      "SELECT sql FROM sqlite_master WHERE type = 'table' AND name = 'challenge'",
    )
    .get()?.sql ?? "";
  const hasCoordinateConstraint =
    challengeDefinition.includes("position / 10 BETWEEN 1 AND 5") &&
    challengeDefinition.includes("position % 10 BETWEEN 1 AND 5");
  const bingoForeignKeys = tables.has("bingos")
    ? (database.pragma("foreign_key_list(bingos)") as { table: string }[])
    : [];
  const schemaIsCurrent =
    challengeId?.type.toUpperCase() === "INTEGER" &&
    challengeId.pk === 1 &&
    hasPosition &&
    hasCoordinateConstraint &&
    (!tables.has("bingos") || bingoForeignKeys.some((key) => key.table === "challenge"));
  if (schemaIsCurrent) return;

  const existingChallenges = database
    .prepare<
      [],
      { challenge_id: number | null; points: number; description: string; position: number }
    >(
      `SELECT challenge_id, points, description, ${
        hasPosition ? "position" : "challenge_id AS position"
      } FROM challenge`,
    )
    .all();
  const existingBingos = tables.has("bingos")
    ? database
        .prepare<[], { participant_id: number; challenge_id: number }>(
          "SELECT participant_id, challenge_id FROM bingos",
        )
        .all()
    : [];

  database.pragma("foreign_keys = OFF");
  try {
    database.transaction(() => {
      database.exec(
        `DROP TABLE IF EXISTS bingos;
         DROP TABLE challenge;
         CREATE TABLE challenge(
           challenge_id INTEGER PRIMARY KEY AUTOINCREMENT,
           position INTEGER NOT NULL UNIQUE CHECK(
             position = 0 OR (
               position / 10 BETWEEN 1 AND 5 AND position % 10 BETWEEN 1 AND 5
             )
           ),
           points INTEGER NOT NULL,
           description TEXT NOT NULL
         );
         CREATE TABLE bingos(
           participant_id INTEGER NOT NULL REFERENCES participants(id) ON DELETE CASCADE,
           challenge_id INTEGER NOT NULL REFERENCES challenge(challenge_id) ON DELETE CASCADE,
           PRIMARY KEY (participant_id, challenge_id)
         );`,
      );
      const insertChallenge = database.prepare(
         "INSERT INTO challenge(challenge_id, position, points, description) VALUES(?, ?, ?, ?)",
      );
      const usedPositions = new Set<number>();
      for (const challenge of existingChallenges) {
         if (
           challenge.challenge_id === null ||
           challenge.challenge_id < 1 ||
           challenge.challenge_id > 25
         ) {
           continue;
         }
         let position =
           hasCoordinateConstraint && isGridCoordinate(challenge.position)
             ? challenge.position
             : Number.isInteger(challenge.position) &&
                 challenge.position >= 1 &&
                 challenge.position <= 25
               ? gridCoordinateFromLinearPosition(challenge.position)
               : gridCoordinateFromLinearPosition(challenge.challenge_id);
         if (usedPositions.has(position)) {
           position =
             Array.from({ length: 25 }, (_, index) => gridCoordinateFromLinearPosition(index + 1)).find(
               (candidate) => !usedPositions.has(candidate),
             ) ?? 0;
         }
         if (position === 0) continue;
         usedPositions.add(position);
         insertChallenge.run(
           challenge.challenge_id,
           position,
           challenge.points,
           challenge.description,
         );
      }
      const insertBingo = database.prepare(
        `INSERT OR IGNORE INTO bingos(participant_id, challenge_id)
         SELECT ?, ? WHERE EXISTS (SELECT 1 FROM participants WHERE id = ?)
           AND EXISTS (SELECT 1 FROM challenge WHERE challenge_id = ?)`,
      );
      for (const bingo of existingBingos) {
        if (bingo.challenge_id < 1 || bingo.challenge_id > 25) continue;
        insertBingo.run(
          bingo.participant_id,
          bingo.challenge_id,
          bingo.participant_id,
          bingo.challenge_id,
        );
      }
    })();
  } finally {
    database.pragma("foreign_keys = ON");
  }
}

export async function openDatabase(): Promise<Database> {
  if (conn === null) {
    const databasePath =
      process.env.DATABASE_FILE ||
      throwError({ type: "missing_env", env: "DATABASE_FILE" });
    const seedDisabledPath = getSeedDisabledPath(databasePath);
    if (
      seedDisabledPath &&
      !existsSync(databasePath) &&
      existsSync(seedDisabledPath)
    ) {
      unlinkSync(seedDisabledPath);
    }
    conn = new sqlite3(
      databasePath,
      { fileMustExist: false },
    );

    console.log("Migrating...");
    migrateBingoTables(conn);
    conn.exec(await readMigration());
    migrateBingoTables(conn);
    const matchColumns = conn.pragma("table_info(matches)") as { name: string }[];
    if (!matchColumns.some((column) => column.name === "group_id")) {
      conn.exec("ALTER TABLE matches ADD COLUMN group_id INTEGER NOT NULL DEFAULT 0");
    }
    console.log("Migration done!");

    if (
      process.env["NODE_ENV"] === "development" &&
      (!seedDisabledPath || !existsSync(seedDisabledPath))
    ) {
      console.log("Seeding...");
      conn.exec(await readSeed());
      console.log("Seeding done!");
    }

    const finishedTeamCounts = conn
      .prepare<[], { team_count: number }>(
        `SELECT COUNT(*) AS team_count FROM teams
         WHERE rank IS NOT NULL GROUP BY tournament_id HAVING COUNT(*) >= 2`,
      )
      .all();
    const { ensureRankingPointsSync } = await import("./points");
    conn.transaction(() => {
      for (const { team_count } of finishedTeamCounts) {
        ensureRankingPointsSync(conn!, team_count);
      }
    })();

    conn.pragma("foreign_keys = ON");
    const violations = conn.pragma("foreign_key_check");
    console.log("[DATABASE]: Violations\n" + JSON.stringify(violations));
  }

  return conn;
}

export async function rawSqlQuery(query: string): Promise<unknown> {
  const conn = await openDatabase();
  if (query.startsWith("SELECT")) {
    return conn.prepare(query).all();
  } else {
    return conn.prepare(query).run();
  }
}

export async function archiveAndClearDatabase(): Promise<string> {
  const configuredPath = process.env.DATABASE_FILE;
  if (!configuredPath || configuredPath === ":memory:") {
    throw new Error("Cannot archive a database without a persistent DATABASE_FILE.");
  }

  const conn = await openDatabase();
  const migration = await readMigration();
  const databasePath = resolve(configuredPath);
  const seedDisabledPath = getSeedDisabledPath(configuredPath);
  if (!seedDisabledPath) {
    throw new Error("Cannot disable development seeding for an in-memory database.");
  }
  const archiveDirectory = join(dirname(databasePath), "database-archives");
  await mkdir(archiveDirectory, { recursive: true });

  const timestamp = new Date().toISOString().replace(/[:.]/g, "-");
  const databaseName = basename(databasePath, extname(databasePath)) || "icelan";
  const archivePath = join(
    archiveDirectory,
    `${databaseName}-${timestamp}-${randomUUID()}.db`,
  );
  conn.exec(`VACUUM INTO '${archivePath.replaceAll("'", "''")}'`);

  const tables = conn
    .prepare<[], { name: string }>(
      "SELECT name FROM sqlite_master WHERE type = 'table' ORDER BY name",
    )
    .all()
    .filter((table) => !table.name.startsWith("sqlite_"));
  const hasSequence = conn
    .prepare<[], { present: number }>(
      "SELECT 1 AS present FROM sqlite_master WHERE type = 'table' AND name = 'sqlite_sequence'",
    )
    .get();

  const markerAlreadyExists = existsSync(seedDisabledPath);
  let markerCreated = false;
  let clearCommitted = false;
  try {
    if (!markerAlreadyExists) {
      writeFileSync(seedDisabledPath, `${new Date().toISOString()}\n`, {
        flag: "wx",
      });
      markerCreated = true;
    }
    conn.pragma("foreign_keys = OFF");
    try {
      conn.transaction(() => {
        for (const { name } of tables) {
          conn.exec(`DELETE FROM "${name.replaceAll('"', '""')}"`);
        }
        if (hasSequence) conn.exec("DELETE FROM sqlite_sequence");
        conn.exec(migration);
        const violations = conn.pragma("foreign_key_check");
        if (Array.isArray(violations) && violations.length > 0) {
          throw new Error(
            `Database reset left ${violations.length} foreign-key violation(s).`,
          );
        }
      })();
      clearCommitted = true;
    } finally {
      conn.pragma("foreign_keys = ON");
    }
  } catch (error) {
    if (markerCreated && !clearCommitted) {
      try {
        unlinkSync(seedDisabledPath);
      } catch (cleanupError) {
        throw new AggregateError(
          [error, cleanupError],
          "Database reset failed and the development seed marker could not be removed.",
        );
      }
    }
    throw error;
  }

  return archivePath;
}
