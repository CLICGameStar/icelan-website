import { getBracket, type BracketMatch, type BracketSection } from "@/database/brackets";
import { getFfaScores } from "@/database/ffa";
import { getFinalRanking } from "@/database/finish";
import { openDatabase } from "@/database/main";
import {
  getMatchSummary,
  getReportableMatches,
  reportMatchResult,
  submitScoreReport,
  type MatchReport,
} from "@/database/matches";
import type { DBStage } from "@/database/model";
import { getParticipantFromDiscordId } from "@/database/participants";
import { getStandings } from "@/database/roundrobin";
import { findTeamInTournament, getTeamLabels } from "@/database/teams";
import { ApplicationCommandOptionType, MessageFlags, PermissionFlagsBits } from "discord.js";
import { replyChunked } from "../chunk";
import type { DiscordCommand } from "../discord";
import { throwError } from "../error";
import { logToDiscord, notifyTeam, pingAdmins } from "../logging";
import { tournamentOrThrow } from "./stages";

function sectionTitle(s: BracketSection, round: number): string {
  const fromEnd = s.rounds.length - 1 - round;
  const group = s.group_id > 0 ? `Poule ${s.group_id} · ` : "";
  switch (s.bracket) {
    case "grand_final":
      return "Grande finale";
    case "third_place":
      return "Match pour la 3e place";
    case "losers":
      return `Losers bracket, tour ${round + 1}`;
    default: {
      const prefix = s.bracket === "winners" ? "Winners bracket : " : "";
      if (fromEnd === 0) return `${group}${prefix}Finale`;
      if (fromEnd === 1) return `${group}${prefix}Demi-finales`;
      if (fromEnd === 2) return `${group}${prefix}Quarts de finale`;
      return `${group}${prefix}1/${2 ** fromEnd} de finale`;
    }
  }
}

function matchLine(m: BracketMatch): string {
  const name = (s: BracketMatch["slots"][number]) => (s.label ?? "*à déterminer*");
  const side = (s: BracketMatch["slots"][number]) => {
    const w = s.placement === 1 ? "**" : "";
    return `${w}${name(s)}${w}${s.score === null ? "" : ` (${s.score})`}`;
  };
  const [a, b] = m.slots;
  return `\`#${m.id}\` ${side(a)} vs ${side(b)}${m.decided ? " ✅" : m.playable ? " ▶️" : ""}`;
}

const BRACKET: DiscordCommand = {
  name: "bracket",
  description: "Affiche les matchs, le bracket ou les scores d'un tournoi",
  options: [
    {
      name: "tournoi",
      description: "Le tournoi",
      type: ApplicationCommandOptionType.String,
      required: true,
    },
  ],
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const tournament = await tournamentOrThrow(interaction.options.getString("tournoi")!);
    const conn = await openDatabase();
    const stages = conn
      .prepare<number, DBStage>("SELECT * FROM stages WHERE tournament_id = ? ORDER BY position")
      .all(tournament.id);
    if (stages.length === 0) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "Le tournoi n'a pas encore commencé.",
      });
    }

    let text = `## \`${tournament.name}\`\n▶️ = à jouer, ✅ = terminé\n`;
    for (const stage of stages) {
      if (stage.state === "pending") {
        text += `### ${stage.name}\nGénérée à la fin de la phase précédente.\n`;
      } else if (stage.type === "speedrun") {
        text += `Voir \`/speedrun_info ${tournament.name}\`.\n`;
      } else if (stage.type === "manual") {
        text += `Le classement sera annoncé à la fin du tournoi.\n`;
      } else if (stage.type === "free_for_all") {
        const scores = await getFfaScores(tournament.id, stage.id);
        const groups = new Map<number, typeof scores>();
        for (const score of scores) groups.set(score.group_id, [...(groups.get(score.group_id) ?? []), score]);
        text += `### ${stage.name}\n`;
        for (const [group, entries] of groups) {
          text += `${group > 0 ? `**Lobby ${group}**\n` : ""}` +
            entries
              .map(
                (s) =>
                  `${s.placement ?? "-"}. ${s.label} - ${s.score ?? "…"} (${s.rounds_played}/${s.rounds_total} matchs)`,
              )
              .join("\n") +
            "\n";
        }
      } else {
        const bracket = await getBracket(stage.id);
        text += `### ${stage.name}\n`;
        if (stage.type === "round_robin") {
          const labels = await getTeamLabels(tournament.id);
          for (let group = 0; group < bracket.group_count; group++) {
            const group_id = bracket.group_count > 1 ? group + 1 : 0;
            text += `${bracket.group_count > 1 ? `**Poule ${group + 1} · ` : "**"}Classement** (victoires, différence de score)\n` +
              (await getStandings(stage.id, group_id))
                .map(
                  (s) =>
                    `${s.rank + 1}. ${labels.get(s.team_id)} - ${s.wins}V ${s.losses}D (${s.diff >= 0 ? "+" : ""}${s.diff})`,
                )
                .join("\n") +
              "\n";
          }
        }
        for (const section of bracket.sections) {
          section.rounds.forEach((round, r) => {
            const shown = round.filter((m) => !m.has_bye);
            if (shown.length === 0) return;
            const title =
              stage.type === "round_robin"
                ? `${section.group_id > 0 ? `Poule ${section.group_id} · ` : ""}Journée ${r + 1}`
                : sectionTitle(section, r);
            text +=
              `**${title}**\n` +
              shown.map(matchLine).join("\n") +
              "\n";
          });
        }
      }
    }

    const ranking = await getFinalRanking(tournament.id);
    if (ranking.length > 0) {
      text += `### Classement final\n` + ranking.map((r) => `${r.rank + 1}. ${r.label}`).join("\n");
    }
    await replyChunked(interaction, text);
  },
};

/** Tells the teams that just got their next opponent. Never blocks the caller. */
async function announceReadyMatches(report: MatchReport) {
  for (const id of report.ready_match_ids) {
    try {
      const m = await getMatchSummary(id);
      if (!m || m.slots.some((s) => s.team_id === null)) continue;
      const [a, b] = m.slots;
      const message = `Ton prochain match (\`#${id}\`) : **${a.label}** vs **${b.label}**.`;
      await notifyTeam(a.team_id!, message);
      await notifyTeam(b.team_id!, message);
    } catch (e) {
      console.log(e);
    }
  }
}

function reportSummary(
  report: MatchReport,
  labels: Map<number, string>,
  scores?: string,
  canEndTournament = true,
): string {
  let message = `Match \`#${report.match_id}\` : **${labels.get(report.winner_team_id)}** bat ${labels.get(report.loser_team_id)}${scores ?? ""}.`;
  if (report.pool_finished) {
    message += `\nLa poule est terminée : la phase finale a été générée (\`/bracket\`).`;
  } else if (report.ready_match_ids.length > 0) {
    message += `\nMatch(s) prêt(s) : ${report.ready_match_ids.map((id) => `\`#${id}\``).join(", ")}.`;
  }
  if (report.stage_complete && canEndTournament) {
    message += `\nTous les matchs sont joués : \`/end_tournament\` pour terminer le tournoi.`;
  }
  return message;
}

const SET_MATCH_RESULT: DiscordCommand = {
  name: "set_match_result",
  description: "[ADMIN] Enregistre ou corrige le vainqueur d'un match",
  defaultMemberPermissions: PermissionFlagsBits.Administrator,
  options: [
    {
      name: "match",
      description: "Numéro du match (affiché par /bracket, ex: 12)",
      type: ApplicationCommandOptionType.Integer,
      required: true,
    },
    {
      name: "gagnant",
      description: "@participant ou nom d'équipe gagnant",
      type: ApplicationCommandOptionType.String,
      required: true,
    },
    {
      name: "score_gagnant",
      description: "Score du gagnant (optionnel)",
      type: ApplicationCommandOptionType.Number,
      required: false,
    },
    {
      name: "score_perdant",
      description: "Score du perdant (optionnel)",
      type: ApplicationCommandOptionType.Number,
      required: false,
    },
  ],
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const match_id = interaction.options.getInteger("match")!;
    const winnerQuery = interaction.options.getString("gagnant")!;
    const ws = interaction.options.getNumber("score_gagnant");
    const ls = interaction.options.getNumber("score_perdant");
    if ((ws === null) !== (ls === null)) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "Donne soit les deux scores, soit aucun.",
      });
    }

    const match = await getMatchSummary(match_id);
    if (!match) {
      throwError({ type: "not_found", message: `Match #${match_id} introuvable.` });
    }
    const winner = await findTeamInTournament(match.tournament_id, winnerQuery);
    if (!winner) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: `Équipe ou participant·e introuvable dans ce tournoi : \`${winnerQuery}\``,
      });
    }

    const report = await reportMatchResult(
      match_id,
      winner.id,
      ws === null ? undefined : { winner: ws, loser: ls! },
    );
    const labels = await getTeamLabels(report.tournament_id);
    await interaction.editReply({
      content: reportSummary(report, labels, ws !== null ? ` (${ws}-${ls})` : ""),
    });
    await announceReadyMatches(report);
  },
};

const REPORT_SCORE: DiscordCommand = {
  name: "report_score",
  description: "Déclare le score de ton match (les deux équipes doivent déclarer le même)",
  options: [
    {
      name: "tournoi",
      description: "Le tournoi",
      type: ApplicationCommandOptionType.String,
      required: true,
    },
    {
      name: "mon_score",
      description: "Le score de ton équipe",
      type: ApplicationCommandOptionType.Number,
      required: true,
    },
    {
      name: "score_adverse",
      description: "Le score de l'équipe adverse",
      type: ApplicationCommandOptionType.Number,
      required: true,
    },
    {
      name: "match",
      description: "Numéro du match, si tu as plusieurs matchs à jouer (voir /bracket)",
      type: ApplicationCommandOptionType.Integer,
      required: false,
    },
  ],
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const tournament = await tournamentOrThrow(interaction.options.getString("tournoi")!);
    const mine = interaction.options.getNumber("mon_score")!;
    const theirs = interaction.options.getNumber("score_adverse")!;

    const participant = await getParticipantFromDiscordId(interaction.user.id);
    const team = await findTeamInTournament(tournament.id, `<@${participant.discord_id}>`);
    if (!team) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: `Tu ne participes pas à \`${tournament.name}\`.`,
      });
    }

    const candidates = await getReportableMatches(tournament.id, team.id);
    const wanted = interaction.options.getInteger("match");
    let match_id: number;
    if (wanted !== null) {
      if (!candidates.some((c) => c.id === wanted)) {
        throwError({
          type: "invalid_data",
          source: "user",
          message: `Le match #${wanted} n'est pas un de tes matchs à jouer.`,
        });
      }
      match_id = wanted;
    } else if (candidates.length === 1) {
      match_id = candidates[0].id;
    } else if (candidates.length === 0) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "Tu n'as aucun match à jouer pour le moment dans ce tournoi.",
      });
    } else {
      throwError({
        type: "invalid_data",
        source: "user",
        message:
          "Tu as plusieurs matchs à jouer, précise le numéro avec l'option `match` :\n" +
          candidates.map((c) => `- \`#${c.id}\` contre ${c.opponent}`).join("\n"),
      });
    }

    const outcome = await submitScoreReport(match_id, team.id, participant.id, mine, theirs);
    const labels = await getTeamLabels(tournament.id);
    const me = labels.get(team.id);

    if (outcome.status === "waiting") {
      const opponent = labels.get(outcome.opponent_team_id);
      await interaction.editReply({
        content: `Score enregistré pour le match \`#${match_id}\` : **${me} ${mine} - ${theirs} ${opponent}**.\nIl devient officiel quand ${opponent} déclare le même score avec \`/report_score\`.`,
      });
    } else if (outcome.status === "confirmed") {
      await interaction.editReply({
        content:
          "Les deux équipes sont d'accord, résultat enregistré !\n" +
          reportSummary(
            outcome.report,
            labels,
            ` (${Math.max(mine, theirs)}-${Math.min(mine, theirs)})`,
            interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) ??
              false,
          ),
      });
      await announceReadyMatches(outcome.report);
      try {
        await logToDiscord(
          `[score] \`${tournament.name}\` match #${match_id} : ${reportSummary(outcome.report, labels)} (confirmé par les deux équipes)`,
        );
      } catch (e) {
        console.log(e);
      }
    } else {
      await interaction.editReply({
        content:
          `Les scores déclarés par les deux équipes ne correspondent pas : les admins ont été prévenus.\n` +
          `Vous pouvez aussi vous mettre d'accord et déclarer chacun le même score avec \`/report_score\`.`,
      });
      try {
        await pingAdmins(
          `⚠️ Scores contradictoires pour le match \`#${match_id}\` de \`${tournament.name}\` :\n` +
            outcome.reports
              .map((r) => `- **${r.label}** dit : ${r.mine} - ${r.theirs} (lui/elle - adversaire)`)
              .join("\n") +
            `\nTranchez avec \`/set_match_result match:${match_id}\`.`,
        );
      } catch (e) {
        console.log(e);
      }
    }
  },
};

export const MATCH_COMMANDS = [BRACKET, SET_MATCH_RESULT, REPORT_SCORE];
