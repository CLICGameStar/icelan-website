import { throwError } from "@/discord/error";
import type { Database } from "better-sqlite3";
import { competitionRanks, type FinalRank } from "./results";

/*
 * Final ranking of each stage type, computed from the match data. Every function throws a
 * user-facing error when the stage is not complete yet.
 */

function incomplete(message: string): never {
  throwError({ type: "invalid_data", source: "user", message });
}

export type Standing = {
  team_id: number;
  played: number;
  wins: number;
  losses: number;
  score_for: number;
  score_against: number;
  diff: number;
  /** 0-based, ties share a rank */
  rank: number;
};

/** Round robin table: wins, then score difference, then score scored. */
export function getStandingsSync(
  conn: Database,
  stage_id: number,
  group_id?: number,
): Standing[] {
  const rows = group_id === undefined
    ? conn
        .prepare<
          number,
          { match_id: number; team_id: number | null; placement: number | null; score: number | null }
        >(
          `SELECT ms.match_id, ms.team_id, ms.placement, ms.score
           FROM match_slots ms JOIN matches m ON m.id = ms.match_id
           WHERE m.stage_id = ? ORDER BY ms.match_id, ms.slot`,
        )
        .all(stage_id)
    : conn
        .prepare<
          [number, number],
          { match_id: number; team_id: number | null; placement: number | null; score: number | null }
        >(
          `SELECT ms.match_id, ms.team_id, ms.placement, ms.score
           FROM match_slots ms JOIN matches m ON m.id = ms.match_id
           WHERE m.stage_id = ? AND m.group_id = ? ORDER BY ms.match_id, ms.slot`,
        )
        .all(stage_id, group_id);

  const stats = new Map<number, Standing>();
  const get = (team_id: number) => {
    let s = stats.get(team_id);
    if (!s) {
      s = { team_id, played: 0, wins: 0, losses: 0, score_for: 0, score_against: 0, diff: 0, rank: 0 };
      stats.set(team_id, s);
    }
    return s;
  };

  const byMatch = new Map<number, typeof rows>();
  for (const r of rows) {
    if (r.team_id !== null) get(r.team_id);
    byMatch.set(r.match_id, [...(byMatch.get(r.match_id) ?? []), r]);
  }
  for (const slots of byMatch.values()) {
    if (slots.length !== 2 || slots.some((s) => s.team_id === null)) continue;
    if (!slots.some((s) => s.placement === 1)) continue;
    for (const [me, other] of [[slots[0], slots[1]], [slots[1], slots[0]]]) {
      const s = get(me.team_id!);
      s.played++;
      if (me.placement === 1) s.wins++;
      else s.losses++;
      s.score_for += me.score ?? 0;
      s.score_against += other.score ?? 0;
    }
  }

  const sorted = [...stats.values()].map((s) => ({ ...s, diff: s.score_for - s.score_against }));
  sorted.sort(
    (a, b) => b.wins - a.wins || b.diff - a.diff || b.score_for - a.score_for || a.team_id - b.team_id,
  );
  const ranks = competitionRanks(
    sorted,
    (a, b) => a.wins === b.wins && a.diff === b.diff && a.score_for === b.score_for,
  );
  return sorted.map((s, i) => ({ ...s, rank: ranks[i] }));
}

export function roundRobinRanksSync(conn: Database, stage_id: number): FinalRank[] {
  const remaining = conn
    .prepare<number, { c: number }>(
      `SELECT COUNT(*) AS c FROM matches m
       WHERE m.stage_id = ?
         AND NOT EXISTS (SELECT 1 FROM match_slots s WHERE s.match_id = m.id AND s.placement IS NOT NULL)`,
    )
    .get(stage_id)!.c;
  if (remaining > 0) incomplete(`Il reste ${remaining} match(s) à jouer.`);
  return getStandingsSync(conn, stage_id).map((s) => ({ team_id: s.team_id, rank: s.rank }));
}

export function eliminationRanksSync(conn: Database, stage_id: number): FinalRank[] {
  const type = conn
    .prepare<number, { type: string }>("SELECT type FROM stages WHERE id = ?")
    .get(stage_id)?.type;

  const rows = conn
    .prepare<
      number,
      { bracket: string; round: number; team_id: number; placement: number; has_next: number }
    >(
      `SELECT m.bracket, m.round, ms.team_id, ms.placement,
              (SELECT COUNT(*) FROM match_advancements a
               WHERE a.from_match_id = m.id AND a.placement = 1) AS has_next
       FROM match_slots ms JOIN matches m ON m.id = ms.match_id
       WHERE m.stage_id = ? AND ms.team_id IS NOT NULL AND ms.placement IS NOT NULL`,
    )
    .all(stage_id);

  const ranks: FinalRank[] = [];
  if (type === "single_elim") {
    if (!rows.some((r) => r.placement === 1 && r.has_next === 0)) {
      incomplete("La finale n'a pas encore été jouée.");
    }
    const rounds =
      conn
        .prepare<number, { r: number }>("SELECT MAX(round) AS r FROM matches WHERE stage_id = ?")
        .get(stage_id)!.r + 1;
    const thirdPlace = rows.filter((r) => r.bracket === "third_place");
    const thirdPlaceTeams = new Set(thirdPlace.map((r) => r.team_id));
    if (
      conn
        .prepare<number, { c: number }>(
          "SELECT COUNT(*) AS c FROM matches WHERE stage_id = ? AND bracket = 'third_place'",
        )
        .get(stage_id)!.c > 0 &&
      !thirdPlace.some((r) => r.placement === 1)
    ) {
      incomplete("Le match pour la 3e place n'a pas encore été joué.");
    }
    for (const r of rows) {
      if (r.bracket === "third_place") {
        ranks.push({ team_id: r.team_id, rank: r.placement === 1 ? 2 : 3 });
      } else if (r.placement === 1 && r.has_next === 0) {
        ranks.push({ team_id: r.team_id, rank: 0 });
      } else if (r.placement === 2 && !thirdPlaceTeams.has(r.team_id)) {
        // Loser of the final: 1, of a semi-final: 2, of a quarter-final: 4, ...
        ranks.push({ team_id: r.team_id, rank: 2 ** (rounds - 1 - r.round) });
      }
    }
  } else {
    const gf = rows.filter((r) => r.bracket === "grand_final");
    if (!gf.some((r) => r.placement === 1)) {
      incomplete("La grande finale n'a pas encore été jouée.");
    }
    for (const r of gf) ranks.push({ team_id: r.team_id, rank: r.placement === 1 ? 0 : 1 });

    // Everyone else is eliminated in the losers bracket: later rounds rank higher, same round ties.
    const losers = rows.filter((r) => r.bracket === "losers" && r.placement === 2);
    const rounds = [...new Set(losers.map((r) => r.round))].sort((a, b) => b - a);
    let next = 2;
    for (const round of rounds) {
      const group = losers.filter((r) => r.round === round);
      for (const r of group) ranks.push({ team_id: r.team_id, rank: next });
      next += group.length;
    }
  }

  const teamCount = conn
    .prepare<number, { c: number }>(
      `SELECT COUNT(DISTINCT ms.team_id) AS c
       FROM match_slots ms JOIN matches m ON m.id = ms.match_id
       WHERE m.stage_id = ? AND m.round = 0 AND m.bracket IN ('main', 'winners')
         AND ms.team_id IS NOT NULL`,
    )
    .get(stage_id)!.c;
  if (new Set(ranks.map((r) => r.team_id)).size !== teamCount) {
    incomplete("Le bracket n'est pas terminé.");
  }
  return ranks;
}

export function ffaRanksSync(
  conn: Database,
  stage_id: number,
  group_id?: number,
): FinalRank[] {
  const stageSettings = conn
    .prepare<number, { settings: string }>("SELECT settings FROM stages WHERE id = ?")
    .get(stage_id)?.settings;
  let expectedMatches: number | undefined;
  if (stageSettings) {
    const parsed: unknown = JSON.parse(stageSettings);
    if (parsed && typeof parsed === "object" && "match_count" in parsed) {
      const configured = parsed.match_count;
      if (typeof configured === "number" && Number.isInteger(configured) && configured > 0) {
        expectedMatches = configured;
      }
    }
  }
  const slots = group_id === undefined
    ? conn
        .prepare<number, { team_id: number; score: number | null; round: number }>(
          `SELECT ms.team_id, ms.score, m.round FROM match_slots ms JOIN matches m ON m.id = ms.match_id
           WHERE m.stage_id = ? AND ms.team_id IS NOT NULL`,
        )
        .all(stage_id)
    : conn
        .prepare<[number, number], { team_id: number; score: number | null; round: number }>(
          `SELECT ms.team_id, ms.score, m.round FROM match_slots ms JOIN matches m ON m.id = ms.match_id
           WHERE m.stage_id = ? AND m.group_id = ? AND ms.team_id IS NOT NULL`,
        )
        .all(stage_id, group_id);
  const missing = slots.filter((s) => s.score === null).length;
  if (missing > 0) incomplete(`Il manque le score de ${missing} équipe(s) (\`/set_ffa_scores\`).`);
  if (expectedMatches !== undefined) {
    const roundsByTeam = new Map<number, Set<number>>();
    for (const slot of slots) {
      const rounds = roundsByTeam.get(slot.team_id) ?? new Set<number>();
      rounds.add(slot.round);
      roundsByTeam.set(slot.team_id, rounds);
    }
    if (
      roundsByTeam.size === 0 ||
      [...roundsByTeam.values()].some(
        (rounds) =>
          rounds.size !== expectedMatches ||
          Array.from({ length: expectedMatches }, (_, round) => round).some(
            (round) => !rounds.has(round),
          ),
      )
    ) {
      incomplete("Le nombre de matchs FFA ne correspond pas à celui défini au lancement.");
    }
  }

  const totals = new Map<number, number>();
  for (const slot of slots) {
    totals.set(slot.team_id, (totals.get(slot.team_id) ?? 0) + slot.score!);
  }
  const sorted = [...totals].map(([team_id, score]) => ({ team_id, score }));
  sorted.sort((a, b) => b.score - a.score || a.team_id - b.team_id);
  const ranks = competitionRanks(sorted, (a, b) => a.score === b.score);
  return sorted.map((s, i) => ({ team_id: s.team_id, rank: ranks[i] }));
}

export function manualRanksSync(conn: Database, stage_id: number): FinalRank[] {
  const slots = conn
    .prepare<number, { team_id: number; placement: number | null }>(
      `SELECT ms.team_id, ms.placement FROM match_slots ms JOIN matches m ON m.id = ms.match_id
       WHERE m.stage_id = ? AND ms.team_id IS NOT NULL`,
    )
    .all(stage_id);
  if (slots.length === 0 || slots.some((s) => s.placement === null)) {
    incomplete("Le classement n'a pas été défini (`/set_ranking`).");
  }
  return slots.map((s) => ({ team_id: s.team_id, rank: s.placement! - 1 }));
}

export function speedrunRanksSync(conn: Database, stage_id: number): FinalRank[] {
  const tournament = conn
    .prepare<number, { tournament_id: number }>("SELECT tournament_id FROM stages WHERE id = ?")
    .get(stage_id);
  if (!tournament) incomplete("Ce speedrun n'existe pas.");
  const mapCount = conn
    .prepare<number, { count: number }>(
      "SELECT COUNT(*) AS count FROM stages WHERE tournament_id = ? AND type = 'speedrun'",
    )
    .get(tournament.tournament_id)!.count;
  const rows = conn
    .prepare<number, { team_id: number; score: number; maps_completed: number }>(
      `SELECT ms.team_id, SUM(ms.score) AS score, COUNT(DISTINCT m.stage_id) AS maps_completed
       FROM match_slots ms JOIN matches m ON m.id = ms.match_id
       JOIN stages s ON s.id = m.stage_id
       WHERE s.tournament_id = ? AND s.type = 'speedrun' AND ms.score IS NOT NULL
       GROUP BY ms.team_id ORDER BY score ASC, ms.team_id ASC`,
    )
    .all(tournament.tournament_id);
  if (rows.length === 0) incomplete("Aucun temps enregistré pour ce speedrun.");
  if (rows.some((row) => row.maps_completed !== mapCount)) {
    incomplete("Il manque des temps pour une ou plusieurs cartes de ce speedrun.");
  }
  const ranks = competitionRanks(rows, (a, b) => a.score === b.score);
  return rows.map((r, i) => ({ team_id: r.team_id, rank: ranks[i] }));
}
