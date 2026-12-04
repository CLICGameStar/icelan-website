import { getBracket, type Bracket } from "./brackets";
import { getFfaScores, type FfaEntry } from "./ffa";
import { getFinalRanking, type FinalRankingEntry } from "./finish";
import { openDatabase } from "./main";
import type { DBStage, DBStageAdvancement } from "./model";
import type { Standing } from "./rankings";
import { getStandings } from "./roundrobin";
import { getTeamLabels, getTeamsFromTournamentId } from "./teams";
import { getTournament, type Tournament } from "./tournaments";

export type StageView = {
  stage: DBStage;
  bracket?: Bracket;
  standings?: (Standing & { label: string })[];
  standingsByGroup?: { group_id: number; rows: (Standing & { label: string })[] }[];
  scores?: FfaEntry[];
};

export type TournamentOverview = {
  tournament: Tournament;
  /** Registered teams, while registrations are open. */
  registered: { label: string; confirmed: boolean }[];
  stages: StageView[];
  /** Pool + final: qualifiers from each pool. */
  qualifiers: number | null;
  /** Only once the tournament is over. Points are never included. */
  finalRanking: Omit<FinalRankingEntry, "points">[] | null;
};

/** Everything the site needs to display a tournament (players' view: no points, no unofficial ranking). */
export async function getTournamentOverview(id: number): Promise<TournamentOverview> {
  const tournament = await getTournament(id);
  const conn = await openDatabase();
  const labels = await getTeamLabels(id);

  const stageRows = conn
    .prepare<number, DBStage>("SELECT * FROM stages WHERE tournament_id = ? ORDER BY position")
    .all(id);
  const stages: StageView[] = [];
  for (const stage of stageRows) {
    if (stage.state === "pending") {
      stages.push({ stage });
      continue;
    }
    if (["single_elim", "double_elim", "round_robin"].includes(stage.type)) {
      const bracket = await getBracket(stage.id);
      if (stage.type === "round_robin") {
        const toRows = async (group_id: number) =>
          (await getStandings(stage.id, group_id)).map((standing) => ({
            ...standing,
            label: labels.get(standing.team_id) ?? `#${standing.team_id}`,
          }));
        if (bracket.group_count > 1) {
          stages.push({
            stage,
            bracket,
            standingsByGroup: await Promise.all(
              Array.from({ length: bracket.group_count }, async (_, index) => ({
                group_id: index + 1,
                rows: await toRows(index + 1),
              })),
            ),
          });
        } else {
          stages.push({ stage, bracket, standings: await toRows(0) });
        }
      } else {
        stages.push({ stage, bracket });
      }
    } else if (stage.type === "free_for_all") {
      stages.push({ stage, scores: await getFfaScores(id, stage.id) });
    } else {
      stages.push({ stage });
    }
  }

  const advancement = stageRows[0]
    ? conn
        .prepare<number, DBStageAdvancement>(
          "SELECT * FROM stage_advancements WHERE from_stage_id = ?",
        )
        .get(stageRows[0].id)
    : undefined;

  const registered =
    stageRows.length === 0
      ? (await getTeamsFromTournamentId(id)).map((t) => ({
          label: labels.get(t.id) ?? t.name,
          confirmed: !!t.confirmed,
        }))
      : [];

  const final = await getFinalRanking(id);
  return {
    tournament,
    registered,
    stages,
    qualifiers: advancement
      ? (() => {
          try {
            return (JSON.parse(stageRows[0].settings) as { qualifiers_per_pool?: number })
              .qualifiers_per_pool ?? advancement.rank_to - advancement.rank_from + 1;
          } catch {
            return advancement.rank_to - advancement.rank_from + 1;
          }
        })()
      : null,
    finalRanking:
      tournament.state === "finished"
        ? final.map(({ team_id, label, rank }) => ({ team_id, label, rank }))
        : null,
  };
}
