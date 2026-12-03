import { throwError } from "@/discord/error";
import type { Database } from "better-sqlite3";
import { refreshIfFinished } from "./finish";
import { openDatabase } from "./main";
import type { DBStage, DBTournament } from "./model";
import { competitionRanks } from "./results";
import { type Tournament } from "./tournaments";

/*
 * A speedrun is a tournament with one `speedrun` stage per map, created by an admin (it is created
 * as 'started', so nobody can register). `team_size` > 1 for team speedruns (e.g. Peak). Each stage
 * has one match whose slots are the teams that have a time for that map. The final ranking uses the
 * sum of a team's map times; every team must have a time on every map before the speedrun can end.
 */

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

export async function createSpeedrun(
  name: string,
  role_id: string,
  team_size = 1,
  map_count = 1,
): Promise<number> {
  const conn = await openDatabase();
  return conn.transaction(() => {
    if (!Number.isSafeInteger(map_count) || map_count < 1) {
      userError("Un speedrun doit comporter au moins une carte.");
    }
    const tournament_id = conn
      .prepare(
        "INSERT INTO tournaments(name, role_id, team_size, state) VALUES(?, ?, ?, 'started')",
      )
      .run(name.trim().toLowerCase(), role_id, team_size).lastInsertRowid as number;
    for (let map = 1; map <= map_count; map++) {
      const stage_id = conn
        .prepare(
          "INSERT INTO stages(tournament_id, position, name, type, state) VALUES(?, ?, ?, 'speedrun', 'running')",
        )
        .run(tournament_id, map - 1, `Carte ${map}`).lastInsertRowid as number;
      conn
        .prepare("INSERT INTO matches(stage_id, round, bracket) VALUES(?, 0, 'main')")
        .run(stage_id);
    }
    return tournament_id;
  })();
}

function userError(message: string): never {
  throwError({ type: "invalid_data", source: "user", message });
}

function getSpeedrunParts(conn: Database, tournament_id: number, map_number = 1) {
  const stages = conn
    .prepare<number, DBStage>(
      "SELECT * FROM stages WHERE tournament_id = ? AND type = 'speedrun' ORDER BY position",
    )
    .all(tournament_id);
  if (!Number.isInteger(map_number) || map_number < 1 || map_number > stages.length) {
    userError(`Ce speedrun comporte ${stages.length} carte(s). Choisis une carte valide.`);
  }
  const stage = stages[map_number - 1];
  const match = stage
    ? conn
        .prepare<number, { id: number }>("SELECT id FROM matches WHERE stage_id = ?")
        .get(stage.id)
    : undefined;
  if (!stage || !match) userError("Ce n'est pas un speedrun.");
  return { stage, match_id: match.id };
}

export async function getSpeedrunMapCount(tournament_id: number): Promise<number> {
  const result = (await openDatabase())
    .prepare<number, { count: number }>(
      "SELECT COUNT(*) AS count FROM stages WHERE tournament_id = ? AND type = 'speedrun'",
    )
    .get(tournament_id);
  if (!result || result.count === 0) userError("Ce n'est pas un speedrun.");
  return result.count;
}

export type SpeedrunMember = { participant_id: number; username: string; discord_id: string };

export type SpeedrunEntry = {
  team_id: number;
  /** username for solo speedruns, team name otherwise */
  label: string;
  members: SpeedrunMember[];
  /** Sum of recorded map times, in seconds. */
  time: number;
  map_times: (number | null)[];
  maps_completed: number;
  map_count: number;
  /** 1-based, ties share a placement; null until every map has a time. */
  placement: number | null;
};

export async function getSpeedrunResults(tournament_id: number): Promise<SpeedrunEntry[]> {
  const conn = await openDatabase();
  const stages = conn
    .prepare<number, DBStage>(
      "SELECT * FROM stages WHERE tournament_id = ? AND type = 'speedrun' ORDER BY position",
    )
    .all(tournament_id);
  if (stages.length === 0) userError("Ce n'est pas un speedrun.");
  const team_size = conn
    .prepare<number, { team_size: number }>("SELECT team_size FROM tournaments WHERE id = ?")
    .get(tournament_id)!.team_size;

  const timesByTeam = new Map<
    number,
    { name: string; time: number; map_times: (number | null)[]; maps_completed: number }
  >();
  const getSlots = conn.prepare<number, { team_id: number; name: string; time: number }>(
    `SELECT ms.team_id AS team_id, t.name AS name, ms.score AS time
     FROM match_slots ms JOIN teams t ON t.id = ms.team_id
     WHERE ms.match_id = ? AND ms.score IS NOT NULL
     ORDER BY ms.score ASC, ms.slot ASC`,
  );
  for (const [mapIndex, stage] of stages.entries()) {
    const match = conn
      .prepare<number, { id: number }>("SELECT id FROM matches WHERE stage_id = ?")
      .get(stage.id);
    if (!match) userError("Ce speedrun ne comporte pas de match pour chaque carte.");
    for (const slot of getSlots.all(match.id)) {
      const existing = timesByTeam.get(slot.team_id);
      if (existing) {
        existing.time += slot.time;
        existing.map_times[mapIndex] = slot.time;
        existing.maps_completed++;
      } else {
        const map_times = Array<number | null>(stages.length).fill(null);
        map_times[mapIndex] = slot.time;
        timesByTeam.set(slot.team_id, {
          name: slot.name,
          time: slot.time,
          map_times,
          maps_completed: 1,
        });
      }
    }
  }
  const slots = [...timesByTeam].map(([team_id, result]) => ({
    team_id,
    ...result,
  }));
  slots.sort((a, b) => b.maps_completed - a.maps_completed || a.time - b.time);
  const members = conn.prepare<number, SpeedrunMember>(
    `SELECT p.id AS participant_id, p.username AS username, p.discord_id AS discord_id
     FROM enrollments e JOIN participants p ON p.id = e.participant_id
     WHERE e.team_id = ? ORDER BY p.username`,
  );
  const complete = slots.filter((slot) => slot.maps_completed === stages.length);
  const ranks = competitionRanks(complete, (a, b) => a.time === b.time);
  const placementByTeam = new Map(complete.map((slot, i) => [slot.team_id, ranks[i] + 1]));

  return slots.map((s) => {
    const m = members.all(s.team_id);
    return {
      team_id: s.team_id,
      label: team_size === 1 ? (m[0]?.username ?? s.name) : s.name,
      members: m,
      time: s.time,
      map_times: s.map_times,
      maps_completed: s.maps_completed,
      map_count: stages.length,
      placement: placementByTeam.get(s.team_id) ?? null,
    };
  });
}

/** Keeps `match_slots.placement` in sync with the times (1-based, ties share a placement). */
function recomputePlacements(conn: Database, match_id: number) {
  const rows = conn
    .prepare<number, { team_id: number; score: number }>(
      `SELECT team_id, score FROM match_slots
       WHERE match_id = ? AND score IS NOT NULL ORDER BY score ASC, slot ASC`,
    )
    .all(match_id);
  const ranks = competitionRanks(rows, (a, b) => a.score === b.score);
  const set = conn.prepare(
    "UPDATE match_slots SET placement = ? WHERE match_id = ? AND team_id = ?",
  );
  rows.forEach((r, i) => set.run(ranks[i] + 1, match_id, r.team_id));
}

export type SetTimeResult =
  | { status: "set"; previous: number | null; time: number; team_id: number }
  | { status: "not_better"; previous: number; time: number; team_id: number };

/**
 * Records a team's time (`participant_ids` = all its members, `team_size` of them). Only the best time
 * is kept: a slower time is refused unless `replace` is true (to correct a mistake). The team is
 * created the first time. If the tournament is already over, the final ranking is recomputed.
 */
export async function setSpeedrunTime(
  tournament_id: number,
  participant_ids: number[],
  time: number,
  replace = false,
  map_number?: number,
  team_name?: string,
): Promise<SetTimeResult> {
  const conn = await openDatabase();
  return conn.transaction((): SetTimeResult => {
    const mapCountResult = conn
      .prepare<number, { count: number }>(
        "SELECT COUNT(*) AS count FROM stages WHERE tournament_id = ? AND type = 'speedrun'",
      )
      .get(tournament_id);
    if (!mapCountResult || mapCountResult.count === 0) userError("Ce n'est pas un speedrun.");
    const mapCount = mapCountResult.count;
    if (mapCount > 1 && map_number === undefined) {
      userError("Indique la carte pour ce speedrun.");
    }
    const { match_id } = getSpeedrunParts(conn, tournament_id, map_number ?? 1);
    const ids = [...new Set(participant_ids)];
    const { team_size } = conn
      .prepare<number, { team_size: number }>("SELECT team_size FROM tournaments WHERE id = ?")
      .get(tournament_id)!;
    if (ids.length !== team_size) {
      userError(
        team_size === 1
          ? "Ce speedrun est individuel : donne un seul participant."
          : `Ce speedrun se fait par équipes de ${team_size} : donne exactement ${team_size} participant·e·s différent·e·s.`,
      );
    }
    if (team_name !== undefined) {
      team_name = team_name.trim();
      if (team_size === 1 || team_name.length === 0 || team_name.length > 100) {
        userError("Le nom d'équipe doit contenir entre 1 et 100 caractères.");
      }
    }

    // Existing team(s) of these participants.
    const memberships = ids.map(
      (pid) =>
        conn
          .prepare<[number, number], { team_id: number; username: string }>(
            `SELECT e.team_id AS team_id, p.username AS username
             FROM enrollments e JOIN participants p ON p.id = e.participant_id
             WHERE e.tournament_id = ? AND e.participant_id = ?`,
          )
          .get(tournament_id, pid) ?? { team_id: null as number | null, username: "" },
    );
    const teamIds = new Set(memberships.map((m) => m.team_id));

    let team_id: number;
    if (teamIds.size === 1 && !teamIds.has(null)) {
      team_id = [...teamIds][0] as number;
      const size = conn
        .prepare<number, { c: number }>("SELECT COUNT(*) AS c FROM enrollments WHERE team_id = ?")
        .get(team_id)!.c;
      if (size !== ids.length) {
        userError("Cette équipe existe déjà avec d'autres membres. Retire-la d'abord (`/remove_speedrun_time`).");
      }
    } else if (teamIds.size === 1 && teamIds.has(null)) {
      const usernames = ids.map(
        (pid) =>
          conn
            .prepare<number, { username: string }>("SELECT username FROM participants WHERE id = ?")
            .get(pid)!.username,
      );
      const name =
        team_size === 1
          ? `${ids[0]}_${tournament_id}`
          : team_name ?? usernames.join(" + ");
      if (
        conn
          .prepare<[number, string], { id: number }>(
            "SELECT id FROM teams WHERE tournament_id = ? AND name = ?",
          )
          .get(tournament_id, name)
      ) {
        userError("Une équipe de ce speedrun porte déjà ce nom.");
      }
      team_id = conn
        .prepare(
          "INSERT INTO teams(name, creator, tournament_id, confirmed) VALUES(?, ?, ?, 1)",
        )
        .run(name, ids[0], tournament_id).lastInsertRowid as number;
      const enroll = conn.prepare(
        "INSERT INTO enrollments(participant_id, team_id, tournament_id) VALUES(?, ?, ?)",
      );
      for (const pid of ids) enroll.run(pid, team_id, tournament_id);
    } else {
      const taken = memberships.find((m) => m.team_id !== null);
      userError(
        `${taken?.username ?? "Un·e participant·e"} est déjà dans une autre équipe de ce speedrun. ` +
          "Retire cette équipe d'abord (`/remove_speedrun_time`).",
      );
    }

    const slot = conn
      .prepare<[number, number], { slot: number; score: number | null }>(
        "SELECT slot, score FROM match_slots WHERE match_id = ? AND team_id = ?",
      )
      .get(match_id, team_id);

    let previous: number | null = null;
    if (slot) {
      previous = slot.score;
      if (previous !== null && time >= previous && !replace) {
        return { status: "not_better", previous, time, team_id };
      }
      conn
        .prepare("UPDATE match_slots SET score = ? WHERE match_id = ? AND slot = ?")
        .run(time, match_id, slot.slot);
    } else {
      const next = conn
        .prepare<number, { n: number }>(
          "SELECT COALESCE(MAX(slot) + 1, 0) AS n FROM match_slots WHERE match_id = ?",
        )
        .get(match_id)!.n;
      conn
        .prepare(
          "INSERT INTO match_slots(match_id, slot, team_id, is_bye, score) VALUES(?, ?, ?, 0, ?)",
        )
        .run(match_id, next, team_id, time);
    }

    recomputePlacements(conn, match_id);
    refreshIfFinished(conn, tournament_id);
    return { status: "set", previous, time, team_id };
  })();
}

/**
 * Removes the team of this participant from a speedrun (wrong entry). Returns the members of the
 * removed team, or null if the participant has no time.
 */
export async function removeSpeedrunTime(
  tournament_id: number,
  participant_id: number,
): Promise<SpeedrunMember[] | null> {
  const conn = await openDatabase();
  return conn.transaction(() => {
    const matches = conn
      .prepare<number, { id: number }>(
        `SELECT m.id FROM matches m JOIN stages s ON s.id = m.stage_id
         WHERE s.tournament_id = ? AND s.type = 'speedrun'`,
      )
      .all(tournament_id);
    const team = conn
      .prepare<[number, number], { id: number }>(
        `SELECT t.id FROM teams t JOIN enrollments e ON e.team_id = t.id
         WHERE t.tournament_id = ? AND e.participant_id = ?`,
      )
      .get(tournament_id, participant_id);
    if (!team) return null;

    const members = conn
      .prepare<number, SpeedrunMember>(
        `SELECT p.id AS participant_id, p.username AS username, p.discord_id AS discord_id
         FROM enrollments e JOIN participants p ON p.id = e.participant_id WHERE e.team_id = ?`,
      )
      .all(team.id);
    const deleteSlots = conn.prepare("DELETE FROM match_slots WHERE match_id = ? AND team_id = ?");
    for (const match of matches) deleteSlots.run(match.id, team.id);
    conn.prepare("DELETE FROM stage_rankings WHERE team_id = ?").run(team.id);
    conn.prepare("DELETE FROM teams WHERE id = ?").run(team.id);

    for (const match of matches) recomputePlacements(conn, match.id);
    refreshIfFinished(conn, tournament_id);
    return members;
  })();
}
