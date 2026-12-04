import { throwError } from "@/discord/error";
import type { Database } from "better-sqlite3";
import { getStandingsSync, type Standing } from "./rankings";
import { openDatabase } from "./main";

export type RoundRobinOptions = {
  group_id?: number;
  days?: number;
};

/** Circle-method schedule. Cropped schedules use the first balanced, non-repeating matchdays. */
export function buildRoundRobin(
  conn: Database,
  stage_id: number,
  teams: number[],
  options: RoundRobinOptions = {},
) {
  if (teams.length < 2) {
    throwError({
      type: "invalid_data",
      source: "user",
      message: "Il faut au moins 2 équipes confirmées pour un round robin.",
    });
  }
  const insertMatch = conn.prepare(
    "INSERT INTO matches(stage_id, round, group_id, bracket) VALUES(?, ?, ?, 'main')",
  );
  const insertSlot = conn.prepare(
    "INSERT INTO match_slots(match_id, slot, team_id, is_bye, placement) VALUES(?, ?, ?, ?, ?)",
  );

  const arr: (number | null)[] = [...teams];
  if (arr.length % 2 === 1) arr.push(null);
  const m = arr.length;
  const maxDays = m - 1;
  const days = options.days ?? maxDays;
  if (!Number.isInteger(days) || days < 1 || days > maxDays) {
    throwError({
      type: "invalid_data",
      source: "user",
      message: `Le nombre de journées doit être compris entre 1 et ${maxDays}.`,
    });
  }

  let matches = 0;
  for (let round = 0; round < days; round++) {
    for (let i = 0; i < m / 2; i++) {
      const a = arr[i];
      const b = arr[m - 1 - i];
      const id = insertMatch.run(stage_id, round, options.group_id ?? 0)
        .lastInsertRowid as number;
      insertSlot.run(id, 0, a, a === null ? 1 : 0, a === null ? 2 : b === null ? 1 : null);
      insertSlot.run(id, 1, b, b === null ? 1 : 0, b === null ? 2 : a === null ? 1 : null);
      matches++;
    }
    arr.splice(1, 0, arr.pop()!);
  }
  return { matches, days };
}

/** Standings of a round robin stage or one of its pools. */
export async function getStandings(
  stage_id: number,
  group_id?: number,
): Promise<Standing[]> {
  return getStandingsSync(await openDatabase(), stage_id, group_id);
}
