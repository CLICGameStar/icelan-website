import { openDatabase } from "./main";
import type { DBTournament } from "./model";
import { type Tournament } from "./tournaments";

export async function getSpeedruns(): Promise<Tournament[]> {
  return (await openDatabase())
    .prepare<[], DBTournament>(
      `SELECT tr.*
      FROM tournaments tr
      WHERE EXISTS(
        SELECT 1 FROM stages s
        WHERE s.tournament_id = tr.id AND s.type = 'speedrun'
    )`,
    )
    .all();
}
