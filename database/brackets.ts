import { throwError } from "@/discord/error";
import type { Database } from "better-sqlite3";
import { openDatabase } from "./main";
import type {
  BracketType,
  DBMatch,
  DBMatchAdvancement,
  DBMatchSlot,
  DBStage,
  StageType,
} from "./model";
import { getTeamLabels } from "./teams";

/*
 * Single and double elimination, stored with the existing tables:
 *  - one `matches` row per match (`bracket` = main | winners | losers | grand_final, `round` counted
 *    from 0 inside each bracket),
 *  - two `match_slots` per match (slot 0 / 1),
 *  - `match_advancements`: where the winner (placement 1) and the loser (placement 2) of a match go.
 * Byes: a slot that can never receive a team gets `is_bye = 1`; when a match has a single possible
 * team, that team advances by itself.
 */

function shuffle<T>(items: T[]): T[] {
  const a = [...items];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Standard seeding positions: size 8 -> [1,8,4,5,2,7,3,6] (1v8, 4v5, 2v7, 3v6). */
export function seedOrder(size: number): number[] {
  let order = [1, 2];
  while (order.length < size) {
    const sum = order.length * 2 + 1;
    order = order.flatMap((s) => [s, sum - s]);
  }
  return order;
}

type Node = {
  key: string;
  bracket: BracketType;
  round: number;
  teams: (number | null)[];
  srcs: ({ key: string; placement: 1 | 2 } | null)[];
  outs: { [placement: number]: { key: string; slot: number } };
  alive: boolean[];
  winnerSlot: number | null;
};

function buildGraph(kind: "single" | "double", size: number, withThirdPlace = false) {
  const k = Math.log2(size);
  const nodes: Node[] = [];
  const byKey = new Map<string, Node>();
  const add = (key: string, bracket: BracketType, round: number) => {
    const n: Node = {
      key,
      bracket,
      round,
      teams: [null, null],
      srcs: [null, null],
      outs: {},
      alive: [false, false],
      winnerSlot: null,
    };
    nodes.push(n);
    byKey.set(key, n);
  };
  const link = (from: string, placement: 1 | 2, to: string, slot: number) => {
    byKey.get(from)!.outs[placement] = { key: to, slot };
    byKey.get(to)!.srcs[slot] = { key: from, placement };
  };

  const wb = kind === "single" ? "main" : "winners";
  for (let r = 0; r < k; r++) {
    for (let i = 0; i < size / 2 ** (r + 1); i++) add(`W${r}-${i}`, wb, r);
  }

  if (kind === "double") {
    const lbRounds = 2 * (k - 1);
    for (let j = 0; j < lbRounds; j++) {
      for (let i = 0; i < size / 2 ** (Math.floor(j / 2) + 2); i++) add(`L${j}-${i}`, "losers", j);
    }
    add("G", "grand_final", 0);
  }
  if (withThirdPlace) add("T", "third_place", 0);

  // Winners bracket
  for (let r = 0; r < k; r++) {
    for (let i = 0; i < size / 2 ** (r + 1); i++) {
      if (r < k - 1) link(`W${r}-${i}`, 1, `W${r + 1}-${Math.floor(i / 2)}`, i % 2);
      else if (kind === "double") link(`W${r}-${i}`, 1, "G", 0);

      if (withThirdPlace && r === k - 2) {
        link(`W${r}-${i}`, 2, "T", i);
      }

      if (kind === "double") {
        if (r === 0) link(`W0-${i}`, 2, `L0-${Math.floor(i / 2)}`, i % 2);
        else link(`W${r}-${i}`, 2, `L${2 * r - 1}-${i}`, 1);
      }
    }
  }
  // Losers bracket: odd rounds receive the losers of the winners bracket in slot 1.
  if (kind === "double") {
    const last = 2 * (k - 1) - 1;
    for (let j = 0; j <= last; j++) {
      for (let i = 0; i < size / 2 ** (Math.floor(j / 2) + 2); i++) {
        if (j === last) link(`L${j}-${i}`, 1, "G", 1);
        else if (j % 2 === 1) link(`L${j}-${i}`, 1, `L${j + 1}-${Math.floor(i / 2)}`, i % 2);
        else link(`L${j}-${i}`, 1, `L${j + 1}-${i}`, 0);
      }
    }
  }
  return { nodes, byKey };
}

/**
 * Builds the matches of an elimination stage. `teams` are seeds, best first (shuffle them beforehand
 * for a random draw): seed 1 meets the lowest seed, byes go to the best seeds.
 */
export function buildElimination(
  conn: Database,
  stage_id: number,
  kind: "single" | "double",
  teams: number[],
) {
  const minTeams = kind === "single" ? 2 : 3;
  if (teams.length < minTeams) {
    throwError({
      type: "invalid_data",
      source: "user",
      message: `Il faut au moins ${minTeams} équipes confirmées pour ce format.`,
    });
  }
  let size = 2;
  while (size < teams.length) size *= 2;

  const { nodes, byKey } = buildGraph(kind, size, kind === "single" && teams.length >= 4);

  // First round: standard seeding.
  const order = seedOrder(size);
  nodes
    .filter((n) => n.round === 0 && n.key.startsWith("W"))
    .forEach((n, i) => {
      n.teams = [teams[order[2 * i] - 1] ?? null, teams[order[2 * i + 1] - 1] ?? null];
    });

  // Topological order: feeders first.
  const topo: Node[] = [];
  const seen = new Set<string>();
  const visit = (n: Node) => {
    if (seen.has(n.key)) return;
    seen.add(n.key);
    n.srcs.forEach((s) => s && visit(byKey.get(s.key)!));
    topo.push(n);
  };
  nodes.forEach(visit);

  // Which slots can ever receive a team, and automatic wins for lone teams.
  const aliveCount = (n: Node) => n.alive.filter(Boolean).length;
  for (const n of topo) {
    for (const s of [0, 1]) {
      const src = n.srcs[s];
      const producer = src ? byKey.get(src.key)! : null;
      n.alive[s] =
        n.teams[s] !== null ||
        (producer !== null &&
          (src!.placement === 1 ? aliveCount(producer) >= 1 : aliveCount(producer) === 2));
    }
    if (aliveCount(n) === 1) {
      const s = n.alive[0] ? 0 : 1;
      if (n.teams[s] !== null) {
        n.winnerSlot = s;
        const out = n.outs[1];
        if (out) byKey.get(out.key)!.teams[out.slot] = n.teams[s];
      }
    }
  }

  // Write.
  const insertMatch = conn.prepare("INSERT INTO matches(stage_id, round, bracket) VALUES(?, ?, ?)");
  const ids = new Map<string, number>();
  for (const n of nodes) {
    ids.set(n.key, insertMatch.run(stage_id, n.round, n.bracket).lastInsertRowid as number);
  }
  const insertSlot = conn.prepare(
    "INSERT INTO match_slots(match_id, slot, team_id, is_bye, placement) VALUES(?, ?, ?, ?, ?)",
  );
  for (const n of nodes) {
    for (const s of [0, 1]) {
      insertSlot.run(
        ids.get(n.key),
        s,
        n.teams[s],
        n.alive[s] ? 0 : 1,
        n.winnerSlot === null ? null : s === n.winnerSlot ? 1 : 2,
      );
    }
  }
  const insertAdvancement = conn.prepare(
    "INSERT INTO match_advancements(from_match_id, placement, to_match_id, to_slot) VALUES(?, ?, ?, ?)",
  );
  for (const n of nodes) {
    for (const [placement, out] of Object.entries(n.outs)) {
      insertAdvancement.run(ids.get(n.key), Number(placement), ids.get(out.key), out.slot);
    }
  }
  return { size, team_count: teams.length };
}

/** Confirmed teams of the stage's tournament, in random order. */
export function drawTeams(conn: Database, stage_id: number): number[] {
  const stage = conn
    .prepare<number, DBStage>("SELECT * FROM stages WHERE id = ?")
    .get(stage_id);
  if (!stage) throwError({ type: "not_found", message: "DB Stage not found." });
  return shuffle(
    conn
      .prepare<number, { id: number }>(
        "SELECT id FROM teams WHERE tournament_id = ? AND confirmed = 1",
      )
      .all(stage.tournament_id)
      .map((t) => t.id),
  );
}

export type BracketSlot = {
  slot: number;
  team_id: number | null;
  label: string | null;
  is_bye: boolean;
  placement: number | null;
  score: number | null;
};

export type BracketMatch = {
  id: number;
  round: number;
  slots: BracketSlot[];
  next_match_id: number | null;
  /** A winner has been set. */
  decided: boolean;
  /** Both teams are known and no winner yet: the match can be played now. */
  playable: boolean;
  /** At least one slot can never get a team (bye). */
  has_bye: boolean;
};

export type BracketSection = {
  bracket: BracketType;
  group_id: number;
  rounds: BracketMatch[][];
};

export type Bracket = {
  stage_id: number;
  tournament_id: number;
  type: StageType;
  group_count: number;
  sections: BracketSection[];
};

const BRACKET_ORDER: BracketType[] = ["main", "winners", "losers", "grand_final", "third_place"];

/** All the matches of a match-based stage (elimination or round robin), grouped by bracket and round. */
export async function getBracket(stage_id: number): Promise<Bracket> {
  const conn = await openDatabase();
  const stage = conn
    .prepare<number, DBStage>("SELECT * FROM stages WHERE id = ?")
    .get(stage_id);
  if (!stage) throwError({ type: "not_found", message: "DB Stage not found." });

  const labels = await getTeamLabels(stage.tournament_id);
  const matches = conn
    .prepare<number, DBMatch>(
      "SELECT * FROM matches WHERE stage_id = ? ORDER BY group_id, round, id",
    )
    .all(stage_id);
  const slots = conn
    .prepare<number, DBMatchSlot>(
      `SELECT ms.* FROM match_slots ms JOIN matches m ON m.id = ms.match_id
       WHERE m.stage_id = ? ORDER BY ms.match_id, ms.slot`,
    )
    .all(stage_id);
  const advancements = conn
    .prepare<number, DBMatchAdvancement>(
      `SELECT a.* FROM match_advancements a JOIN matches m ON m.id = a.from_match_id
       WHERE m.stage_id = ? AND a.placement = 1`,
    )
    .all(stage_id);

  const sections = new Map<string, BracketSection>();
  for (const m of matches) {
    const ms: BracketSlot[] = slots
      .filter((s) => s.match_id === m.id)
      .map((s) => ({
        slot: s.slot,
        team_id: s.team_id,
        label: s.team_id === null ? null : (labels.get(s.team_id) ?? null),
        is_bye: s.is_bye === 1,
        placement: s.placement,
        score: s.score,
      }));
    const decided = ms.some((s) => s.placement === 1);
    const key = `${m.bracket}:${m.group_id}`;
    const section = sections.get(key) ?? {
      bracket: m.bracket,
      group_id: m.group_id,
      rounds: [],
    };
    const rounds = section.rounds;
    (rounds[m.round] ??= []).push({
      id: m.id,
      round: m.round,
      slots: ms,
      next_match_id: advancements.find((a) => a.from_match_id === m.id)?.to_match_id ?? null,
      decided,
      playable: !decided && ms.every((s) => s.team_id !== null),
      has_bye: ms.some((s) => s.is_bye),
    });
    sections.set(key, section);
  }

  let settings: { pool_count?: number; lobby_count?: number } = {};
  try {
    settings = JSON.parse(stage.settings);
  } catch {
    settings = {};
  }
  return {
    stage_id,
    tournament_id: stage.tournament_id,
    type: stage.type,
    group_count: settings.pool_count ?? settings.lobby_count ?? 1,
    sections: [...sections.values()]
      .sort((a, b) => BRACKET_ORDER.indexOf(a.bracket) - BRACKET_ORDER.indexOf(b.bracket) || a.group_id - b.group_id)
      .map((section) => ({ ...section, rounds: section.rounds.filter(Boolean) })),
  };
}
