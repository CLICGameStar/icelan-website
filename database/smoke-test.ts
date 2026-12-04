/**
 * End-to-end check of every tournament format on a throwaway in-memory DB.
 * Run from the repo root:  DATABASE_FILE=:memory: npx tsx database/smoke-test.ts
 */
import assert from "node:assert/strict";
import { getBracket } from "./brackets";
import {
  getBingoAdminOverview,
  getBingoCard,
  getBingoChallenges,
  setBingoChallenge,
  setBingoLineBonus,
  updateBingoChallenge,
} from "./bingo";
import { getFfaScores, setFfaScores } from "./ffa";
import { endTournament, getFinalRanking } from "./finish";
import { openDatabase } from "./main";
import { getReportableMatches, reportMatchResult, submitScoreReport } from "./matches";
import { getManualRanking, setManualRanking } from "./manual";
import { calculateRankingPoints, getLeaderboard, insertRankingPoints } from "./points";
import {
  getParticipant,
  getParticipantFromDiscordId,
  getParticipants,
  getParticipantsFromTournamentId,
} from "./participants";
import { getStandingsSync } from "./rankings";
import {
  createSpeedrun,
  getSpeedrunResults,
  removeSpeedrunTime,
  setSpeedrunTime,
} from "./speedrun";
import { startTournament, type StartFormat } from "./stages";
import { confirmTeam, findTeamInTournament } from "./teams";
import { register } from "./registrations";
import { insertTournament } from "./tournaments";
import { formatTime, parseTime } from "./time";
import {
  getWebsiteAdmins,
  grantWebsiteAdmin,
  isWebsiteAdmin,
  revokeWebsiteAdmin,
} from "./website-admins";

const userMessage = (re: RegExp) => (e: any) => re.test(e.message ?? "");

async function main() {
  const conn = await openDatabase();

  assert.equal(await isWebsiteAdmin("admin-discord-id"), false);
  assert.equal(await grantWebsiteAdmin("admin-discord-id", "grantor-id"), true);
  assert.equal(await isWebsiteAdmin("admin-discord-id"), true);
  assert.deepEqual(await getWebsiteAdmins(), [
    {
      discord_id: "admin-discord-id",
      username: null,
      granted_by: "grantor-id",
    },
  ]);
  assert.equal(await grantWebsiteAdmin("admin-discord-id", "grantor-id"), false);
  assert.equal(await revokeWebsiteAdmin("admin-discord-id"), true);
  assert.equal(await isWebsiteAdmin("admin-discord-id"), false);

  // --- time helpers
  assert.equal(parseTime("1:23.456"), 83.456);
  assert.equal(parseTime("83,5"), 83.5);
  assert.equal(parseTime("1:02:03"), 3723);
  assert.equal(parseTime("1:75"), null);
  assert.equal(parseTime("abc"), null);
  assert.equal(formatTime(83.456), "1:23.456");
  assert.equal(formatTime(3723), "1:02:03.000");
  assert.deepEqual(calculateRankingPoints(2), [100]);
  assert.deepEqual(calculateRankingPoints(5), [232, 139]);

  // --- participants (usernames sort alphabetically: p00 < p01 < ...)
  const pids: number[] = [];
  for (let i = 0; i < 16; i++) {
    const n = i.toString().padStart(2, "0");
    pids.push(
      conn
        .prepare(
          "INSERT INTO participants(first_name, family_name, username, discord_username, discord_id) VALUES(?,?,?,?,?)",
        )
        .run(`f${n}`, `n${n}`, `p${n}`, `du${n}`, `${1000 + i}`).lastInsertRowid as number,
    );
  }
  // Points scales for every size used below, padded with zeros (used to break).
  await insertRankingPoints(
    Array.from({ length: 15 }, (_, i) => ({
      number_of_teams: i + 1,
      points: [100, 80, 60, 40].slice(0, Math.min(4, i + 1)),
    })),
  );

  const soloTournament = async (name: string, n: number) => {
    const id = await insertTournament({ name, role_id: `role-${name}`, team_size: 1 });
    for (const pid of pids.slice(0, n)) await confirmTeam(await register(pid, id));
    return id;
  };
  const teamTournament = async (name: string, size: number, teams: number) => {
    const id = await insertTournament({ name, role_id: `role-${name}`, team_size: size });
    for (let t = 0; t < teams; t++) {
      const members = pids.slice(t * size, (t + 1) * size);
      const team = conn
        .prepare("INSERT INTO teams(name, creator, tournament_id, confirmed) VALUES(?,?,?,1)")
        .run(`team${t}`, members[0], id).lastInsertRowid as number;
      for (const m of members) {
        conn.prepare("INSERT INTO enrollments(participant_id, team_id, tournament_id) VALUES(?,?,?)").run(m, team, id);
      }
    }
    return id;
  };
  const stageIds = (tid: number) =>
    conn.prepare<number, { id: number }>("SELECT id FROM stages WHERE tournament_id=? ORDER BY position").all(tid).map((s) => s.id);
  const state = (tid: number) =>
    (conn.prepare("SELECT state FROM tournaments WHERE id=?").get(tid) as any).state as string;
  const ranksOf = (tid: number) =>
    conn.prepare<number, { rank: number | null }>("SELECT rank FROM teams WHERE tournament_id=? ORDER BY rank").all(tid).map((r) => r.rank);

  /** Plays every available match (lowest label wins) until nothing is left. */
  async function playAll(tid: number) {
    for (let guard = 0; guard < 200; guard++) {
      let played = false;
      for (const sid of stageIds(tid)) {
        const stage = conn.prepare<number, { type: string; state: string }>("SELECT type, state FROM stages WHERE id=?").get(sid)!;
        if (stage.state !== "running" || !["single_elim", "double_elim", "round_robin"].includes(stage.type)) continue;
        const match = (await getBracket(sid)).sections.flatMap((s) => s.rounds.flat()).find((m) => m.playable);
        if (!match) continue;
        const w = [...match.slots].sort((a, b) => a.label!.localeCompare(b.label!))[0];
        await reportMatchResult(match.id, w.team_id!, { winner: 2, loser: 1 });
        played = true;
        break;
      }
      if (!played) return;
    }
    throw new Error("playAll did not finish");
  }

  // === 1. manual: nothing is official until /end_tournament
  const manualId = await soloTournament("manual", 5);
  await register(pids[5], manualId); // registered but never confirmed: must be ignored
  await startTournament(manualId, "manual");
  const teams: number[] = [];
  for (const i of [3, 0, 4, 1, 2]) teams.push((await findTeamInTournament(manualId, `<@${1000 + i}>`))!.id);
  await assert.rejects(() => setManualRanking(manualId, teams.slice(0, 4)));
  await setManualRanking(manualId, teams);
  assert.deepEqual((await getManualRanking(manualId)).map((r) => r.label), ["p03", "p00", "p04", "p01", "p02"]);
  assert.equal(state(manualId), "started");
  assert.deepEqual((await getFinalRanking(manualId)), [], "ranking hidden before the end");
  assert.ok((await getLeaderboard()).every((e) => e.points === 0));

  const ended = await endTournament(manualId);
  assert.deepEqual(ended.map((e) => [e.label, e.rank, e.points]), [
    ["p03", 0, 232], ["p00", 1, 139], ["p04", 2, 0], ["p01", 3, 0], ["p02", 4, 0],
  ]);
  assert.equal(state(manualId), "finished");
  assert.deepEqual((await getLeaderboard()).slice(0, 2).map((e) => [e.username, e.points]), [["p03", 232], ["p00", 139]]);
  assert.equal((await getParticipant(pids[3])).points, 232);
  assert.equal((await getParticipantFromDiscordId("1003")).points, 232);
  assert.equal(
    (await getParticipantsFromTournamentId(manualId)).find((p) => p.id === pids[3])?.points,
    232,
  );
  assert.equal((await getParticipants()).find((p) => p.id === pids[3])?.points, 232);
  await setManualRanking(manualId, [teams[1], teams[0], ...teams.slice(2)]); // correction refreshes
  assert.equal((await getLeaderboard())[0].username, "p00");

  // === 2. speedruns: solo and teams
  const srId = await createSpeedrun("peak-solo", "role-sr1");
  const t = async (pids_: number[], time: number, replace = false) => (await setSpeedrunTime(srId, pids_.map((i) => pids[i]), time, replace)).status;
  assert.equal(await t([0], 100.5), "set");
  assert.equal(await t([1], 90), "set");
  assert.equal(await t([2], 95), "set");
  assert.equal(await t([0], 110), "not_better");
  assert.equal(await t([0], 80), "set");
  assert.equal(await t([3], 95), "set");
  await assert.rejects(() => setSpeedrunTime(srId, [pids[4], pids[5]], 50), userMessage(/individuel/));
  assert.deepEqual((await getSpeedrunResults(srId)).map((r) => [r.label, r.placement]), [["p00", 1], ["p01", 2], ["p02", 3], ["p03", 3]]);
  assert.equal(await removeSpeedrunTime(srId, pids[3]).then((m) => m!.length), 1);
  await endTournament(srId);
  await setSpeedrunTime(srId, [pids[2]], 70); // correction on a finished speedrun re-ranks
  assert.equal(conn.prepare<[number, string], { rank: number }>("SELECT rank FROM teams WHERE tournament_id=? AND name=?").get(srId, `${pids[2]}_${srId}`)!.rank, 0);

  const teamSr = await createSpeedrun("peak", "role-sr2", 2);
  const tt = (ids: number[], time: number) => setSpeedrunTime(teamSr, ids.map((i) => pids[i]), time);
  await tt([0, 1], 300);
  await tt([2, 3], 250);
  assert.equal((await tt([0, 1], 400)).status, "not_better");
  await assert.rejects(() => tt([0, 4], 100), userMessage(/déjà dans une autre équipe/));
  await assert.rejects(() => tt([0], 100), userMessage(/équipes de 2/));
  const sr = await getSpeedrunResults(teamSr);
  assert.deepEqual(sr.map((r) => [r.label, r.members.length, r.placement]), [["p02 + p03", 2, 1], ["p00 + p01", 2, 2]]);
  await endTournament(teamSr);
  assert.deepEqual(ranksOf(teamSr), [0, 1]);

  const namedTeamSr = await createSpeedrun("peak-named", "role-sr-named", 2, 2);
  await setSpeedrunTime(namedTeamSr, [pids[4], pids[5]], 220, false, 1, " Les Grimpeurs ");
  await setSpeedrunTime(namedTeamSr, [pids[4], pids[5]], 230, false, 2);
  assert.equal((await getSpeedrunResults(namedTeamSr))[0].label, "Les Grimpeurs");
  await assert.rejects(
    () => setSpeedrunTime(namedTeamSr, [pids[6], pids[7]], 230, false, 1, "Les Grimpeurs"),
    userMessage(/porte déjà ce nom/),
  );
  assert.deepEqual(
    (await removeSpeedrunTime(namedTeamSr, pids[5]))?.map((member) => member.participant_id).sort(),
    [pids[4], pids[5]].sort(),
  );
  assert.deepEqual(await getSpeedrunResults(namedTeamSr), []);

  const multiMapSr = await createSpeedrun("multi-map", "role-sr3", 1, 2);
  await setSpeedrunTime(multiMapSr, [pids[0]], 50, false, 1);
  await setSpeedrunTime(multiMapSr, [pids[1]], 80, false, 1);
  await setSpeedrunTime(multiMapSr, [pids[0]], 100, false, 2);
  const partialResults = await getSpeedrunResults(multiMapSr);
  assert.deepEqual(
    partialResults.map((r) => [r.label, r.time, r.map_times, r.maps_completed, r.placement]),
    [["p00", 150, [50, 100], 2, 1], ["p01", 80, [80, null], 1, null]],
  );
  await assert.rejects(() => endTournament(multiMapSr), userMessage(/manque des temps/));
  await setSpeedrunTime(multiMapSr, [pids[1]], 20, false, 2);
  const multiMapResults = await getSpeedrunResults(multiMapSr);
  assert.deepEqual(
    multiMapResults.map((r) => [r.label, r.time, r.map_times, r.placement]),
    [["p01", 100, [80, 20], 1], ["p00", 150, [50, 100], 2]],
  );
  assert.deepEqual(
    (await endTournament(multiMapSr)).map((r) => [r.label, r.rank]),
    [["p01", 0], ["p00", 1]],
  );
  assert.equal((await removeSpeedrunTime(multiMapSr, pids[0]))?.length, 1);
  assert.deepEqual((await getSpeedrunResults(multiMapSr)).map((r) => r.label), ["p01"]);

  // === 3. every format, many sizes
  const expectations: Record<string, number[]> = {
    "single_elimination-5": [0, 1, 2, 3, 4],
    "single_elimination-8": [0, 1, 2, 3, 4, 4, 4, 4],
    "double_elimination-4": [0, 1, 2, 3],
    "double_elimination-8": [0, 1, 2, 3, 4, 4, 6, 6],
  };
  const plan: [StartFormat, number[]][] = [
    ["single_elimination", [2, 3, 4, 5, 8, 9, 12]],
    ["double_elimination", [3, 4, 5, 6, 7, 8, 9, 12]],
    ["round_robin", [2, 3, 4, 5, 6]],
    ["pool_and_final", [3, 4, 6, 9]],
  ];
  for (const [format, sizes] of plan) {
    for (const n of sizes) {
      const label = `${format}-${n}`;
      const tid = await soloTournament(label, n);
      await startTournament(tid, format);
      await playAll(tid);
      await endTournament(tid);
      const ranks = ranksOf(tid) as number[];
      assert.equal(ranks.length, n, label);
      assert.equal(ranks[0], 0, `${label}: champion`);
      assert.ok(ranks.every((r) => r >= 0 && r <= n - 1), `${label}: ranks ${ranks}`);
      if (expectations[label]) assert.deepEqual(ranks, expectations[label], label);
      assert.equal(state(tid), "finished", label);
      const fr = await getFinalRanking(tid);
      assert.equal(fr.length, n, label);
      // With lowest-name-wins, p00 is the champion in every format.
      assert.equal(fr[0].label, "p00", `${label}: p00 should win`);
    }
  }
  // pool + final: non-qualified teams rank below the finalists
  {
    const tid = await soloTournament("pool-check", 6);
    await startTournament(tid, "pool_and_final", { qualifiers_per_pool: 4 });
    const [pool, final] = stageIds(tid);
    assert.equal(conn.prepare<number, { state: string }>("SELECT state FROM stages WHERE id=?").get(final)!.state, "pending");
    await assert.rejects(() => endTournament(tid), userMessage(/poule/));
    await playAll(tid);
    assert.equal(conn.prepare<number, { c: number }>("SELECT COUNT(DISTINCT ms.team_id) c FROM match_slots ms JOIN matches m ON m.id=ms.match_id WHERE m.stage_id=? AND ms.team_id IS NOT NULL AND m.round=0").get(final)!.c, 4);
    await endTournament(tid);
    assert.deepEqual(ranksOf(tid), [0, 1, 2, 3, 4, 5]);
    void pool;
  }

  // === 4. multiple pools and a cropped round robin
  {
    const tid = await soloTournament("multi-pool", 12);
    const { stage_ids } = await startTournament(tid, "pool_and_final", {
      pool_count: 2,
      qualifiers_per_pool: 2,
      days: 2,
    });
    const poolMatches = conn
      .prepare<number, { group_id: number; count: number }>(
        "SELECT group_id, COUNT(*) AS count FROM matches WHERE stage_id = ? GROUP BY group_id ORDER BY group_id",
      )
      .all(stage_ids[0]);
    assert.deepEqual(poolMatches, [{ group_id: 1, count: 6 }, { group_id: 2, count: 6 }]);
    const reportMatch = (await getBracket(stage_ids[0])).sections
      .flatMap((section) => section.rounds.flat())
      .find((match) => match.playable)!;
    const [teamA, teamB] = reportMatch.slots.map((slot) => slot.team_id!);
    const participantA = conn
      .prepare<number, { participant_id: number }>(
        "SELECT participant_id FROM enrollments WHERE team_id = ?",
      )
      .get(teamA)!.participant_id;
    const participantB = conn
      .prepare<number, { participant_id: number }>(
        "SELECT participant_id FROM enrollments WHERE team_id = ?",
      )
      .get(teamB)!.participant_id;
    assert.equal(
      (await submitScoreReport(reportMatch.id, teamA, participantA, 3, 1)).status,
      "waiting",
    );
    assert.equal(
      (await submitScoreReport(reportMatch.id, teamB, participantB, 1, 3)).status,
      "confirmed",
    );
    assert.equal(
      JSON.parse(conn.prepare<number, { settings: string }>("SELECT settings FROM stages WHERE id = ?").get(stage_ids[0])!.settings).pool_count,
      2,
    );
    await playAll(tid);
    const expectedQualifiers = [1, 2].flatMap((group) =>
      getStandingsSync(conn, stage_ids[0], group).filter((standing) => standing.rank < 2),
    ).length;
    assert.equal(
      conn.prepare<number, { c: number }>(
        "SELECT COUNT(DISTINCT team_id) AS c FROM match_slots WHERE match_id IN (SELECT id FROM matches WHERE stage_id = ?) AND team_id IS NOT NULL",
      ).get(stage_ids[1])!.c,
      expectedQualifiers,
    );
    await endTournament(tid);
    assert.equal(ranksOf(tid).length, 12);
  }
  {
    const tid = await soloTournament("pool-tied-cutoff", 4);
    const { stage_ids } = await startTournament(tid, "pool_and_final", {
      qualifiers_per_pool: 2,
    });
    const matches = (await getBracket(stage_ids[0])).sections.flatMap((section) => section.rounds.flat());
    for (const match of matches) {
      const [a, b] = match.slots;
      const pair = new Set([a.label, b.label]);
      const winner =
        pair.has("p03") ? (a.label === "p03" ? b : a)
          : pair.has("p00") && pair.has("p01") ? (a.label === "p00" ? a : b)
            : pair.has("p01") && pair.has("p02") ? (a.label === "p01" ? a : b)
              : (a.label === "p02" ? a : b);
      await reportMatchResult(match.id, winner.team_id!);
    }
    assert.deepEqual(
      getStandingsSync(conn, stage_ids[0]).slice(0, 3).map((standing) => standing.rank),
      [0, 0, 0],
    );
    assert.equal(
      conn.prepare<number, { c: number }>(
        "SELECT COUNT(DISTINCT team_id) AS c FROM match_slots WHERE match_id IN (SELECT id FROM matches WHERE stage_id = ?) AND team_id IS NOT NULL",
      ).get(stage_ids[1])!.c,
      3,
    );
    await playAll(tid);
    await endTournament(tid);
  }
  {
    const tid = await soloTournament("cropped-rr", 6);
    const { stage_ids } = await startTournament(tid, "round_robin", { days: 2 });
    assert.equal(
      conn.prepare<number, { c: number }>("SELECT COUNT(*) AS c FROM matches WHERE stage_id = ?")
        .get(stage_ids[0])!.c,
      6,
    );
    await playAll(tid);
    await endTournament(tid);
    assert.equal(ranksOf(tid).length, 6);
  }

  // === 4. free for all
  {
    const tid = await soloTournament("ffa", 5);
    await startTournament(tid, "free_for_all");
    await assert.rejects(() => endTournament(tid), userMessage(/score/));
    const ids = [];
    for (let i = 0; i < 5; i++) ids.push((await findTeamInTournament(tid, `p0${i}`))!.id);
    await setFfaScores(tid, [[ids[0], 50], [ids[1], 80], [ids[2], 80], [ids[3], 10]].map(([team_id, score]) => ({ team_id, score })));
    await assert.rejects(() => endTournament(tid), userMessage(/score/));
    await setFfaScores(tid, [{ team_id: ids[4], score: 65 }]);
    await endTournament(tid);
    assert.deepEqual(ranksOf(tid), [0, 0, 2, 3, 4]);
  }

  // === 5. FFA lobbies play the same number of matches with cumulative rankings
  {
    const tid = await soloTournament("ffa-lobbies", 8);
    const { stage_ids } = await startTournament(tid, "free_for_all", {
      lobbies: 2,
      matches: 3,
    });
    assert.equal(stage_ids.length, 1, "FFA has no final stage");
    const preliminary = await getFfaScores(tid, stage_ids[0]);
    assert.equal(
      conn.prepare<number, { count: number }>("SELECT COUNT(*) AS count FROM matches WHERE stage_id = ?")
        .get(stage_ids[0])!.count,
      6,
      "each lobby gets every configured match",
    );
    assert.equal(preliminary.filter((entry) => entry.group_id === 1).length, 4);
    assert.equal(preliminary.filter((entry) => entry.group_id === 2).length, 4);
    assert.ok(preliminary.every((entry) => entry.rounds_total === 3));
    assert.ok(preliminary.every((entry) => entry.match_scores.length === 3));
    assert.ok(preliminary.every((entry) => entry.match_scores.every((score) => score === null)));
    const p00 = (await findTeamInTournament(tid, "p00"))!.id;
    const p00Lobby = preliminary.find((entry) => entry.team_id === p00)!.group_id;
    await assert.rejects(() => endTournament(tid), userMessage(/score/));
    for (const lobby of [1, 2]) {
      const lobbyTeams = preliminary.filter((entry) => entry.group_id === lobby);
      for (let match = 1; match <= 3; match++) {
        await setFfaScores(
          tid,
          lobbyTeams.map((entry, index) => ({
            team_id: entry.team_id,
            score: entry.team_id === p00 ? match * 100 : index + 1,
          })),
          lobby,
          match,
        );
        if (lobby === p00Lobby && match === 1) {
          const partial = (await getFfaScores(tid, stage_ids[0])).find(
            (entry) => entry.team_id === p00,
          )!;
          assert.equal(partial.rounds_played, 1);
          assert.equal(partial.rounds_total, 3);
          assert.deepEqual(partial.match_scores, [100, null, null]);
          assert.equal(partial.placement, null, "partial scores are not an official ranking");
        }
      }
    }
    let standings = await getFfaScores(tid, stage_ids[0]);
    assert.equal(standings.length, 8);
    assert.equal(standings.find((entry) => entry.team_id === p00)?.score, 600);
    assert.deepEqual(standings.find((entry) => entry.team_id === p00)?.match_scores, [100, 200, 300]);
    assert.equal(standings.find((entry) => entry.team_id === p00)?.placement, 1);
    await setFfaScores(tid, [{ team_id: p00, score: 50 }], p00Lobby, 3);
    standings = await getFfaScores(tid, stage_ids[0]);
    assert.equal(standings.find((entry) => entry.team_id === p00)?.score, 350);
    assert.deepEqual(standings.find((entry) => entry.team_id === p00)?.match_scores, [100, 200, 50]);
    await assert.rejects(
      () => setFfaScores(tid, [{ team_id: p00, score: 10 }], 1, 4),
      userMessage(/match entre 1 et 3/),
    );
    await endTournament(tid);
    assert.equal(ranksOf(tid).length, 8);
    assert.equal(ranksOf(tid)[0], 0);
  }

  // === 6. report_score: both sides must agree
  {
    const tid = await soloTournament("duel", 2);
    await startTournament(tid, "single_elimination");
    const a = (await findTeamInTournament(tid, "p00"))!.id;
    const b = (await findTeamInTournament(tid, "p01"))!.id;
    const [m] = await getReportableMatches(tid, a);
    assert.equal(m.opponent, "p01");
    await assert.rejects(() => submitScoreReport(m.id, a, pids[0], 2, 2), userMessage(/égalités/));

    assert.equal((await submitScoreReport(m.id, a, pids[0], 3, 1)).status, "waiting");
    const conflict = await submitScoreReport(m.id, b, pids[1], 3, 0); // B claims 3-0 for B
    assert.equal(conflict.status, "conflict");
    assert.equal((await submitScoreReport(m.id, b, pids[1], 1, 3)).status, "confirmed"); // B fixes: A 3 - B 1
    assert.equal((await getReportableMatches(tid, a)).length, 0);
    assert.equal(state(tid), "started", "reports don't end the tournament");
    await endTournament(tid);
    assert.deepEqual(await getFinalRanking(tid).then((r) => r.map((x) => x.label)), ["p00", "p01"]);
  }

  // === 7. corrections: undone downstream, locked once a later match is played
  {
    const tid = await soloTournament("double-fix", 5);
    const { stage_ids } = await startTournament(tid, "double_elimination");
    const wb0 = (await getBracket(stage_ids[0])).sections[0].rounds[0].find((m) => m.playable)!;
    const [x, y] = wb0.slots.map((s) => s.team_id!);
    await reportMatchResult(wb0.id, x);
    await reportMatchResult(wb0.id, y); // correction before anything depends on it
    const dest = (placement: number) =>
      conn
        .prepare<[number, number], { team_id: number | null }>(
          `SELECT ms.team_id FROM match_advancements a
             JOIN match_slots ms ON ms.match_id = a.to_match_id AND ms.slot = a.to_slot
           WHERE a.from_match_id = ? AND a.placement = ?`,
        )
        .get(wb0.id, placement)?.team_id;
    assert.equal(dest(1), y, "new winner moved to the next round");
    assert.equal(dest(2), x, "new loser dropped to the losers bracket");
    // Play on until something downstream of wb0 is played, then the correction must be refused.
    await playAll(tid);
    await assert.rejects(() => reportMatchResult(wb0.id, x), userMessage(/déjà un résultat/));
    await endTournament(tid);
  }

  // === 8. bingo points update the participant leaderboard and can be revoked
  {
    const challenges = await getBingoChallenges();
    assert.equal(challenges.length, 25);
    const challenge_id = 1;
    await updateBingoChallenge(challenge_id, 11, 17, "Smoke test challenge");
    await updateBingoChallenge(challenge_id, 12, 17, "Smoke test challenge");
    assert.equal((await getBingoChallenges()).find((challenge) => challenge.challenge_id === 1)?.position, 12);
    assert.equal((await getBingoChallenges()).find((challenge) => challenge.challenge_id === 2)?.position, 11);
    await updateBingoChallenge(challenge_id, 11, 17, "Smoke test challenge");
    const overview = await getBingoAdminOverview();
    assert.equal(overview.participants.length, 16);
    assert.equal(overview.challenges.length, 25);
    assert.equal(overview.line_bonus, 5);
    const before = conn
      .prepare<number, { points: number }>(
        "SELECT points FROM participant_points WHERE participant_id = ?",
      )
      .get(pids[0])!.points;
    assert.equal((await getBingoCard(pids[0])).challenges[0]?.completed, false);
    await setBingoChallenge(pids[0], challenge_id, true);
    assert.equal((await getBingoCard(pids[0])).points, 17);
    for (const id of [2, 3, 4, 5]) {
      await setBingoChallenge(pids[0], id, true);
    }
    assert.equal((await getBingoCard(pids[0])).completed_lines, 1);
    assert.equal((await getBingoCard(pids[0])).points, 22);
    await updateBingoChallenge(challenge_id, 21, 17, "Smoke test challenge");
    assert.equal((await getBingoCard(pids[0])).completed_lines, 0);
    assert.equal((await getBingoCard(pids[0])).points, 17);
    assert.equal(
      conn.prepare<number, { points: number }>(
        "SELECT points FROM participant_points WHERE participant_id = ?",
      ).get(pids[0])!.points,
      before + 17,
    );
    await updateBingoChallenge(challenge_id, 11, 17, "Smoke test challenge");
    for (const id of [6, 11, 16, 21]) {
      await setBingoChallenge(pids[0], id, true);
    }
    assert.equal((await getBingoCard(pids[0])).completed_lines, 2);
    assert.equal((await getBingoCard(pids[0])).points, 27);
    await setBingoLineBonus(7);
    assert.equal((await getBingoCard(pids[0])).points, 31);
    assert.equal(
      conn.prepare<number, { points: number }>(
        "SELECT points FROM participant_points WHERE participant_id = ?",
      ).get(pids[0])!.points,
      before + 31,
    );
    await setBingoLineBonus(5);
    for (const id of [1, 2, 3, 4, 5, 6, 11, 16, 21]) {
      await setBingoChallenge(pids[0], id, false);
    }
    assert.equal((await getBingoCard(pids[0])).points, 0);
    assert.equal(
      conn.prepare<number, { points: number }>(
        "SELECT points FROM participant_points WHERE participant_id = ?",
      ).get(pids[0])!.points,
      before,
    );
    assert.deepEqual(conn.pragma("foreign_key_check"), []);
  }

  assert.deepEqual(conn.pragma("foreign_key_check"), []);
  console.log("All smoke tests passed.");
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
