import { throwError } from "@/discord/error";
import type { Database } from "better-sqlite3";
import { buildElimination } from "./brackets";
import { refreshIfFinished } from "./finish";
import { openDatabase } from "./main";
import type {
  DBMatch,
  DBMatchAdvancement,
  DBMatchSlot,
  DBStage,
  DBStageAdvancement,
} from "./model";
import { getStandingsSync } from "./rankings";
import { getTeamLabels } from "./teams";

/** Formats whose matches are two teams facing each other (winner / loser, no draw). */
const DUEL_TYPES = ["single_elim", "double_elim", "round_robin"];

function userError(message: string): never {
  throwError({ type: "invalid_data", source: "user", message });
}

type MatchContext = DBMatch & { tournament_id: number; type: string; stage_state: string };

function getMatchContext(conn: Database, match_id: number): MatchContext {
  const match = conn
    .prepare<number, MatchContext>(
      `SELECT m.*, s.tournament_id, s.type, s.state AS stage_state
       FROM matches m JOIN stages s ON s.id = m.stage_id WHERE m.id = ?`,
    )
    .get(match_id);
  if (!match) throwError({ type: "not_found", message: `Match #${match_id} introuvable.` });
  if (!DUEL_TYPES.includes(match.type)) {
    userError("Ce match ne fait pas partie d'un bracket ou d'un round robin.");
  }
  return match;
}

const getSlots = (conn: Database, match_id: number) =>
  conn
    .prepare<number, DBMatchSlot>("SELECT * FROM match_slots WHERE match_id = ? ORDER BY slot")
    .all(match_id);

const isDecided = (slots: DBMatchSlot[]) => slots.some((s) => s.placement !== null);

function getAdvancement(conn: Database, match_id: number, placement: number) {
  return conn
    .prepare<[number, number], DBMatchAdvancement>(
      "SELECT * FROM match_advancements WHERE from_match_id = ? AND placement = ?",
    )
    .get(match_id, placement);
}

/**
 * A team arrived in a slot. If the other slot can never get a team (bye), the team goes through
 * automatically, and so on down the bracket.
 */
function settle(conn: Database, match_id: number) {
  const slots = getSlots(conn, match_id);
  if (isDecided(slots)) return;
  const bye = slots.filter((s) => s.is_bye === 1);
  const withTeam = slots.filter((s) => s.team_id !== null);
  if (bye.length !== 1 || withTeam.length !== 1) return;

  const set = conn.prepare(
    "UPDATE match_slots SET placement = ? WHERE match_id = ? AND slot = ?",
  );
  set.run(1, match_id, withTeam[0].slot);
  set.run(2, match_id, bye[0].slot);
  const adv = getAdvancement(conn, match_id, 1);
  if (adv) {
    conn
      .prepare("UPDATE match_slots SET team_id = ? WHERE match_id = ? AND slot = ?")
      .run(withTeam[0].team_id, adv.to_match_id, adv.to_slot);
    settle(conn, adv.to_match_id);
  }
}

/** A match really played (two teams, a winner), as opposed to one passed through by a bye. */
const isPlayed = (slots: DBMatchSlot[]) =>
  isDecided(slots) && slots.every((s) => s.is_bye === 0);

/** Throws if correcting this match would require undoing a match that was already played. */
function assertUnlocked(conn: Database, match_id: number) {
  for (const placement of [1, 2]) {
    const adv = getAdvancement(conn, match_id, placement);
    if (!adv) continue;
    const slots = getSlots(conn, adv.to_match_id);
    if (isPlayed(slots)) {
      userError(
        `Le match suivant (#${adv.to_match_id}) a déjà un résultat, impossible de modifier celui-ci.`,
      );
    }
    if (isDecided(slots)) assertUnlocked(conn, adv.to_match_id);
  }
}

/** Takes a team out of a downstream slot (and out of the matches it was passed through). */
function removeTeamFromSlot(conn: Database, match_id: number, slot: number) {
  conn
    .prepare("UPDATE match_slots SET team_id = NULL WHERE match_id = ? AND slot = ?")
    .run(match_id, slot);
  if (isDecided(getSlots(conn, match_id))) {
    conn
      .prepare("UPDATE match_slots SET placement = NULL, score = NULL WHERE match_id = ?")
      .run(match_id);
    const adv = getAdvancement(conn, match_id, 1);
    if (adv) removeTeamFromSlot(conn, adv.to_match_id, adv.to_slot);
  }
}

type Settings = {
  reports?: Record<string, Record<string, ScoreReport>>;
  mode?: string;
  pool_count?: number;
  qualifiers_per_pool?: number;
  days?: number;
};
type ScoreReport = { scores: Record<string, number>; by: number };

function readSettings(conn: Database, stage_id: number): Settings {
  const row = conn
    .prepare<number, { settings: string }>("SELECT settings FROM stages WHERE id = ?")
    .get(stage_id);
  try {
    return JSON.parse(row?.settings ?? "{}") as Settings;
  } catch {
    return {};
  }
}

function writeSettings(conn: Database, stage_id: number, settings: Settings) {
  conn
    .prepare("UPDATE stages SET settings = ? WHERE id = ?")
    .run(JSON.stringify(settings), stage_id);
}

export type MatchReport = {
  match_id: number;
  tournament_id: number;
  winner_team_id: number;
  loser_team_id: number;
  /** Matches that now have their two teams (can be played). */
  ready_match_ids: number[];
  /** Every match of the stage has a result: time for `/end_tournament`. */
  stage_complete: boolean;
  /** Pool + final: the pool just ended and the final bracket was generated. */
  pool_finished: boolean;
};

function stageComplete(conn: Database, stage: DBStage): boolean {
  if (stage.type === "round_robin") {
    return (
      conn
        .prepare<number, { c: number }>(
          `SELECT COUNT(*) AS c FROM matches m WHERE m.stage_id = ?
             AND NOT EXISTS (SELECT 1 FROM match_slots s WHERE s.match_id = m.id AND s.placement IS NOT NULL)`,
        )
        .get(stage.id)!.c === 0
    );
  }
  const finalMatch = conn
    .prepare<number, { id: number }>(
      `SELECT m.id FROM matches m
       WHERE m.stage_id = ? AND m.bracket IN ('main', 'winners', 'grand_final')
         AND NOT EXISTS (SELECT 1 FROM match_advancements a WHERE a.from_match_id = m.id AND a.placement = 1)`,
    )
    .all(stage.id);
  // The last match of the stage: the final, or the grand final.
  const last = stage.type === "double_elim"
    ? conn
        .prepare<number, { id: number }>(
          "SELECT id FROM matches WHERE stage_id = ? AND bracket = 'grand_final'",
        )
        .get(stage.id)
    : finalMatch[0];
  if (!last || !isDecided(getSlots(conn, last.id))) return false;
  const thirdPlace = conn
    .prepare<number, { id: number }>(
      "SELECT id FROM matches WHERE stage_id = ? AND bracket = 'third_place'",
    )
    .get(stage.id);
  return !thirdPlace || isDecided(getSlots(conn, thirdPlace.id));
}

/** End of the pool: stores the pool ranking and builds the final bracket with the best teams. */
function finishPool(conn: Database, pool: DBStage, advancement: DBStageAdvancement) {
  let settings: { pool_count?: number; qualifiers_per_pool?: number } = {};
  try {
    settings = JSON.parse(pool.settings);
  } catch {
    settings = {};
  }
  const poolCount = settings.pool_count ?? 1;
  const qualifiersPerPool =
    settings.qualifiers_per_pool ?? advancement.rank_to - advancement.rank_from + 1;
  const qualifiers = Array.from({ length: poolCount }, (_, index) =>
    getStandingsSync(conn, pool.id, poolCount > 1 ? index + 1 : 0)
      .filter((standing) => standing.rank < qualifiersPerPool)
      .map((standing) => standing.team_id),
  ).flat();
  if (qualifiers.length < 2) {
    userError("Il faut au moins deux équipes qualifiées pour la phase finale.");
  }
  conn.prepare("UPDATE stages SET state = 'finished' WHERE id = ?").run(pool.id);
  buildElimination(conn, advancement.to_stage_id, "single", qualifiers);
  conn.prepare("UPDATE stages SET state = 'running' WHERE id = ?").run(advancement.to_stage_id);
}

/**
 * Records the winner of a match and moves winner (and loser, in a double elimination) on.
 * Can be called again to correct a result, as long as no later match has been played.
 */
export function recordMatchResultSync(
  conn: Database,
  match_id: number,
  winner_team_id: number,
  scores?: { winner: number; loser: number },
): MatchReport {
  const match = getMatchContext(conn, match_id);
  if (match.stage_state === "pending") userError("Cette phase n'a pas encore commencé.");

  const stage = conn.prepare<number, DBStage>("SELECT * FROM stages WHERE id = ?").get(match.stage_id)!;
  const poolAdvancement = conn
    .prepare<number, DBStageAdvancement>("SELECT * FROM stage_advancements WHERE from_stage_id = ?")
    .get(stage.id);
  if (poolAdvancement && stage.state === "finished") {
    userError("La phase de poule est terminée, ses résultats ne peuvent plus être modifiés.");
  }

  const slots = getSlots(conn, match_id);
  if (slots.some((s) => s.is_bye === 1)) userError("Ce match est un bye, il est déjà résolu.");
  if (slots.some((s) => s.team_id === null)) userError("Ce match n'a pas encore ses deux équipes.");
  const winner = slots.find((s) => s.team_id === winner_team_id);
  const loser = slots.find((s) => s.team_id !== winner_team_id);
  if (!winner || !loser) userError("Cette équipe ne joue pas dans ce match.");

  const adv1 = getAdvancement(conn, match_id, 1);
  const adv2 = getAdvancement(conn, match_id, 2);

  // Correction of an existing result: undo what it did downstream first.
  if (isDecided(slots)) {
    assertUnlocked(conn, match_id);
    for (const adv of [adv1, adv2]) if (adv) removeTeamFromSlot(conn, adv.to_match_id, adv.to_slot);
  }

  const setResult = conn.prepare(
    "UPDATE match_slots SET placement = ?, score = ? WHERE match_id = ? AND slot = ?",
  );
  setResult.run(1, scores?.winner ?? null, match_id, winner.slot);
  setResult.run(2, scores?.loser ?? null, match_id, loser.slot);

  const ready = new Set<number>();
  const place = (adv: DBMatchAdvancement | undefined, team_id: number) => {
    if (!adv) return;
    conn
      .prepare("UPDATE match_slots SET team_id = ? WHERE match_id = ? AND slot = ?")
      .run(team_id, adv.to_match_id, adv.to_slot);
    settle(conn, adv.to_match_id);
  };
  place(adv1, winner_team_id);
  place(adv2, loser.team_id!);
  for (const adv of [adv1, adv2]) {
    if (!adv) continue;
    const next = getSlots(conn, adv.to_match_id);
    if (!isDecided(next) && next.every((s) => s.team_id !== null)) ready.add(adv.to_match_id);
  }

  // Pending score reports for this match are obsolete now.
  const settings = readSettings(conn, stage.id);
  if (settings.reports?.[match_id]) {
    delete settings.reports[match_id];
    writeSettings(conn, stage.id, settings);
  }

  const complete = stageComplete(conn, stage);
  let pool_finished = false;
  if (poolAdvancement && stage.state === "running" && complete) {
    finishPool(conn, stage, poolAdvancement);
    pool_finished = true;
  }

  refreshIfFinished(conn, match.tournament_id);

  return {
    match_id,
    tournament_id: match.tournament_id,
    winner_team_id,
    loser_team_id: loser.team_id!,
    ready_match_ids: [...ready],
    stage_complete: poolAdvancement ? false : complete,
    pool_finished,
  };
}

export async function reportMatchResult(
  match_id: number,
  winner_team_id: number,
  scores?: { winner: number; loser: number },
): Promise<MatchReport> {
  const conn = await openDatabase();
  return conn.transaction(() => recordMatchResultSync(conn, match_id, winner_team_id, scores))();
}

export type MatchSummary = {
  id: number;
  tournament_id: number;
  slots: { team_id: number | null; label: string | null }[];
};

export async function getMatchSummary(match_id: number): Promise<MatchSummary | null> {
  const conn = await openDatabase();
  const m = conn
    .prepare<number, { tournament_id: number }>(
      "SELECT s.tournament_id FROM matches m JOIN stages s ON s.id = m.stage_id WHERE m.id = ?",
    )
    .get(match_id);
  if (!m) return null;
  const labels = await getTeamLabels(m.tournament_id);
  return {
    id: match_id,
    tournament_id: m.tournament_id,
    slots: getSlots(conn, match_id).map((s) => ({
      team_id: s.team_id,
      label: s.team_id === null ? null : (labels.get(s.team_id) ?? null),
    })),
  };
}

export type ReportableMatch = { id: number; opponent_team_id: number; opponent: string };

/** Matches of this team that can be played right now (both teams known, no result, stage running). */
export async function getReportableMatches(
  tournament_id: number,
  team_id: number,
): Promise<ReportableMatch[]> {
  const conn = await openDatabase();
  const labels = await getTeamLabels(tournament_id);
  return conn
    .prepare<[number, number], { id: number; opponent: number }>(
      `SELECT m.id AS id,
              (SELECT x.team_id FROM match_slots x WHERE x.match_id = m.id AND x.team_id <> a.team_id) AS opponent
       FROM matches m
         JOIN stages s ON s.id = m.stage_id
         JOIN match_slots a ON a.match_id = m.id AND a.team_id = ?
       WHERE s.tournament_id = ? AND s.type IN ('single_elim', 'double_elim', 'round_robin')
         AND s.state = 'running'
         AND NOT EXISTS (
           SELECT 1 FROM match_slots x
           WHERE x.match_id = m.id AND (x.placement IS NOT NULL OR x.team_id IS NULL)
         )
       ORDER BY m.id`,
    )
    .all(team_id, tournament_id)
    .map((r) => ({
      id: r.id,
      opponent_team_id: r.opponent,
      opponent: labels.get(r.opponent) ?? `#${r.opponent}`,
    }));
}

export type ScoreReportOutcome =
  | { status: "waiting"; match_id: number; opponent_team_id: number }
  | { status: "confirmed"; match_id: number; report: MatchReport }
  | {
      status: "conflict";
      match_id: number;
      tournament_id: number;
      reports: { team_id: number; label: string; mine: number; theirs: number }[];
    };

/**
 * A player reports the score of a match. The result is recorded only when both teams reported the
 * same score; otherwise it waits for the other team, or flags a conflict for the admins.
 */
export async function submitScoreReport(
  match_id: number,
  team_id: number,
  participant_id: number,
  mine: number,
  theirs: number,
): Promise<ScoreReportOutcome> {
  const conn = await openDatabase();
  const labels = await getTeamLabels(getMatchContext(conn, match_id).tournament_id);

  return conn.transaction((): ScoreReportOutcome => {
    const match = getMatchContext(conn, match_id);
    if (match.stage_state !== "running") userError("Ce match n'est pas en cours.");
    const slots = getSlots(conn, match_id);
    if (isDecided(slots)) userError("Ce match a déjà un résultat.");
    if (slots.some((s) => s.team_id === null || s.is_bye === 1)) {
      userError("Ce match n'est pas encore prêt (il manque une équipe).");
    }
    const me = slots.find((s) => s.team_id === team_id);
    const opponent = slots.find((s) => s.team_id !== team_id);
    if (!me || !opponent) userError("Ton équipe ne joue pas dans ce match.");
    if (mine === theirs) {
      userError("Les égalités ne sont pas possibles : il faut un vainqueur (match en une manche).");
    }
    const opponent_team_id = opponent.team_id!;

    const settings = readSettings(conn, match.stage_id);
    settings.reports ??= {};
    const reports = (settings.reports[match_id] ??= {});
    reports[team_id] = {
      scores: { [team_id]: mine, [opponent_team_id]: theirs },
      by: participant_id,
    };

    const other = reports[opponent_team_id];
    if (!other) {
      writeSettings(conn, match.stage_id, settings);
      return { status: "waiting", match_id, opponent_team_id };
    }

    if (other.scores[team_id] === mine && other.scores[opponent_team_id] === theirs) {
      const winner_team_id = mine > theirs ? team_id : opponent_team_id;
      const report = recordMatchResultSync(conn, match_id, winner_team_id, {
        winner: Math.max(mine, theirs),
        loser: Math.min(mine, theirs),
      });
      return { status: "confirmed", match_id, report };
    }

    writeSettings(conn, match.stage_id, settings);
    return {
      status: "conflict",
      match_id,
      tournament_id: match.tournament_id,
      reports: [team_id, opponent_team_id].map((id) => ({
        team_id: id,
        label: labels.get(id) ?? `#${id}`,
        mine: reports[id].scores[id],
        theirs: reports[id].scores[id === team_id ? opponent_team_id : team_id],
      })),
    };
  })();
}
