import { throwError } from "@/discord/error";
import type { Database } from "better-sqlite3";
import { buildElimination, drawTeams } from "./brackets";
import { buildFfa } from "./ffa";
import { openDatabase } from "./main";
import { buildManualStage } from "./manual";
import type { DBTournament, StageType } from "./model";
import { buildRoundRobin } from "./roundrobin";

export type StartFormat =
  | "manual"
  | "single_elimination"
  | "double_elimination"
  | "round_robin"
  | "free_for_all"
  | "pool_and_final";

const FORMATS: StartFormat[] = [
  "manual",
  "single_elimination",
  "double_elimination",
  "round_robin",
  "free_for_all",
  "pool_and_final",
];

export function isStartFormat(format: string): format is StartFormat {
  return (FORMATS as string[]).includes(format);
}

export const DEFAULT_SINGLE_POOL_QUALIFIERS = 4;
export const DEFAULT_GROUP_QUALIFIERS = 2;

function splitIntoGroups(teams: number[], group_count: number): number[][] {
  const groups = Array.from({ length: group_count }, () => [] as number[]);
  teams.forEach((team, index) => groups[index % group_count].push(team));
  return groups;
}

function setStageSettings(conn: Database, stage_id: number, settings: object) {
  conn.prepare("UPDATE stages SET settings = ? WHERE id = ?").run(JSON.stringify(settings), stage_id);
}

/**
 * Creates the tournament's stage(s) with their matches from the confirmed teams and marks the
 * tournament as started, in one transaction: either everything is created or nothing is.
 * `pool_and_final` = round-robin pools, then a single-elimination final between the best
 * `qualifiers_per_pool` teams from each pool (generated automatically when the pools finish).
 */
export async function startTournament(
  tournament_id: number,
  format: StartFormat,
  options: {
    pool_count?: number;
    qualifiers_per_pool?: number;
    days?: number;
    lobbies?: number;
    matches?: number;
  } = {},
): Promise<{ stage_ids: number[]; team_count: number }> {
  const conn = await openDatabase();
  return conn.transaction(() => {
    const tournament = conn
      .prepare<number, DBTournament>("SELECT * FROM tournaments WHERE id = ?")
      .get(tournament_id);
    if (!tournament) {
      throwError({ type: "not_found", message: "DB Tournament not found." });
    }
    if (tournament.state !== "opened") {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "Le tournoi a déjà été lancé!",
      });
    }

    const addStage = (position: number, name: string, type: StageType, running: boolean) =>
      conn
        .prepare(
          "INSERT INTO stages(tournament_id, position, name, type, state) VALUES(?, ?, ?, ?, ?)",
        )
        .run(tournament_id, position, name, type, running ? "running" : "pending")
        .lastInsertRowid as number;

    const stage_ids: number[] = [];
    let team_count: number;
    switch (format) {
      case "manual": {
        const id = addStage(0, "Classement manuel", "manual", true);
        stage_ids.push(id);
        team_count = buildManualStage(conn, id);
        break;
      }
      case "single_elimination":
      case "double_elimination": {
        const id = addStage(
          0,
          "Bracket",
          format === "single_elimination" ? "single_elim" : "double_elim",
          true,
        );
        stage_ids.push(id);
        const teams = drawTeams(conn, id);
        buildElimination(conn, id, format === "single_elimination" ? "single" : "double", teams);
        team_count = teams.length;
        break;
      }
      case "round_robin": {
        const id = addStage(0, "Round robin", "round_robin", true);
        stage_ids.push(id);
        const teams = drawTeams(conn, id);
        const schedule = buildRoundRobin(conn, id, teams, { days: options.days });
        setStageSettings(conn, id, { days: schedule.days });
        team_count = teams.length;
        break;
      }
      case "free_for_all": {
        const stage = addStage(0, "Free for all", "free_for_all", true);
        const teams = drawTeams(conn, stage);
        const lobby_count = options.lobbies ?? 1;
        if (!Number.isInteger(lobby_count) || lobby_count < 1 || lobby_count > Math.floor(teams.length / 2)) {
          throwError({
            type: "invalid_data",
            source: "user",
            message: `Le nombre de lobbies doit être compris entre 1 et ${Math.floor(teams.length / 2)}.`,
          });
        }
        const match_count = options.matches ?? 1;
        if (!Number.isInteger(match_count) || match_count < 1 || match_count > 100) {
          throwError({
            type: "invalid_data",
            source: "user",
            message: "Le nombre de matchs FFA doit être compris entre 1 et 100.",
          });
        }
        stage_ids.push(stage);
        setStageSettings(conn, stage, { lobby_count, match_count });
        if (lobby_count === 1) {
          buildFfa(conn, stage, teams, 0, match_count);
        } else {
          const groups = splitIntoGroups(teams, lobby_count);
          groups.forEach((group, index) =>
            buildFfa(conn, stage, group, index + 1, match_count),
          );
        }
        team_count = teams.length;
        break;
      }
      case "pool_and_final": {
        const pool = addStage(0, "Poule", "round_robin", true);
        const final = addStage(1, "Phase finale", "single_elim", false);
        stage_ids.push(pool, final);
        const teams = drawTeams(conn, pool);
        if (teams.length < 3) {
          throwError({
            type: "invalid_data",
            source: "user",
            message: "Il faut au moins 3 équipes confirmées pour une poule + finale.",
          });
        }
        const pool_count = options.pool_count ?? 1;
        if (!Number.isInteger(pool_count) || pool_count < 1 || pool_count > Math.floor(teams.length / 2)) {
          throwError({
            type: "invalid_data",
            source: "user",
            message: `Le nombre de poules doit être compris entre 1 et ${Math.floor(teams.length / 2)}.`,
          });
        }
        const groups = splitIntoGroups(teams, pool_count);
        const defaultQualifiersPerPool =
          pool_count > 1
            ? DEFAULT_GROUP_QUALIFIERS
            : DEFAULT_SINGLE_POOL_QUALIFIERS;
        const smallestPool = Math.min(...groups.map((group) => group.length));
        const requestedQualifiers = options.qualifiers_per_pool;
        const qualifiers_per_pool =
          requestedQualifiers ??
          Math.min(defaultQualifiersPerPool, smallestPool);
        if (
          !Number.isInteger(qualifiers_per_pool) ||
          qualifiers_per_pool < 1 ||
          qualifiers_per_pool > smallestPool ||
          qualifiers_per_pool * pool_count < 2
        ) {
          throwError({
            type: "invalid_data",
            source: "user",
            message: "Chaque poule doit qualifier au moins une équipe, et la finale doit en avoir au moins deux.",
          });
        }
        const maxDays = Math.min(
          ...groups.map((group) =>
            group.length % 2 === 0 ? group.length - 1 : group.length,
          ),
        );
        const days = options.days ?? undefined;
        if (days !== undefined && (!Number.isInteger(days) || days < 1 || days > maxDays)) {
          throwError({
            type: "invalid_data",
            source: "user",
            message: `Le nombre de journées doit être compris entre 1 et ${maxDays}.`,
          });
        }
        groups.forEach((group, index) =>
          buildRoundRobin(conn, pool, group, { group_id: pool_count > 1 ? index + 1 : 0, days }),
        );
        setStageSettings(conn, pool, {
          mode: "pool_and_final",
          pool_count,
          qualifiers_per_pool,
          days,
        });
        conn
          .prepare(
            "INSERT INTO stage_advancements(from_stage_id, to_stage_id, rank_from, rank_to) VALUES(?, ?, 0, ?)",
          )
          .run(pool, final, qualifiers_per_pool * pool_count - 1);
        team_count = teams.length;
        break;
      }
    }

    conn.prepare("UPDATE tournaments SET state = 'started' WHERE id = ?").run(tournament_id);
    return { stage_ids, team_count };
  })();
}
