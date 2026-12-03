import { getFfaScores, setFfaScores } from "@/database/ffa";
import { endTournament } from "@/database/finish";
import { getManualRanking, setManualRanking } from "@/database/manual";
import { findTeamInTournament } from "@/database/teams";
import { getTournamentFromName, type Tournament } from "@/database/tournaments";
import {
  ApplicationCommandOptionType,
  MessageFlags,
  PermissionFlagsBits,
} from "discord.js";
import { replyChunked } from "../chunk";
import type { DiscordCommand } from "../discord";
import { throwError } from "../error";
import { logToDiscord, notifyTournament } from "../logging";

export async function tournamentOrThrow(name: string): Promise<Tournament> {
  const tournament = await getTournamentFromName(name);
  if (!tournament) {
    throwError({
      type: "invalid_data",
      source: "user",
      message: `Le tournoi \`${name}\` n'a pas été trouvé.`,
    });
  }
  return tournament;
}

const tournamentOption = {
  name: "tournoi",
  description: "Le tournoi",
  type: ApplicationCommandOptionType.String,
  required: true,
} as const;

const SET_RANKING: DiscordCommand = {
  name: "set_ranking",
  description: "[ADMIN] Fixe le classement d'un tournoi manuel",
  defaultMemberPermissions: PermissionFlagsBits.Administrator,
  options: [
    tournamentOption,
    {
      name: "classement",
      description: "Du 1er au dernier, séparés par des virgules : @participant ou nom d'équipe",
      type: ApplicationCommandOptionType.String,
      required: true,
    },
  ],
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const tournament = await tournamentOrThrow(interaction.options.getString("tournoi")!);
    if (tournament.state === "opened") {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "Le tournoi n'a pas encore été lancé (`/start_tournament`).",
      });
    }

    const tokens = interaction.options
      .getString("classement")!
      .split(",")
      .map((t) => t.trim())
      .filter((t) => t.length > 0);

    const team_ids: number[] = [];
    for (const token of tokens) {
      const team = await findTeamInTournament(tournament.id, token);
      if (!team) {
        throwError({
          type: "invalid_data",
          source: "user",
          message: `Équipe ou participant·e introuvable dans ce tournoi : \`${token}\``,
        });
      }
      team_ids.push(team.id);
    }

    await setManualRanking(tournament.id, team_ids);
    const ranking = await getManualRanking(tournament.id);
    await replyChunked(
      interaction,
      `## Classement de \`${tournament.name}\` enregistré\n` +
        ranking.map((r, i) => `${i + 1}. ${r.label}`).join("\n") +
        (tournament.state === "finished"
          ? "\nLe classement officiel a été mis à jour."
          : "\nIl devient officiel (et visible) avec `/end_tournament`."),
    );
  },
};

const SET_FFA_SCORES: DiscordCommand = {
  name: "set_ffa_scores",
  description: "[ADMIN] Enregistre les scores d'un match FFA (classement cumulé)",
  defaultMemberPermissions: PermissionFlagsBits.Administrator,
  options: [
    tournamentOption,
    {
      name: "scores",
      description: "Séparés par des virgules : @participant 120, nom d'équipe 95 (corrige en relançant)",
      type: ApplicationCommandOptionType.String,
      required: true,
    },
    {
      name: "lobby",
      description: "Numéro du lobby si le tournoi en a plusieurs",
      type: ApplicationCommandOptionType.Integer,
      required: false,
      min_value: 1,
    },
    {
      name: "match",
      description: "Numéro du match FFA (défaut : 1)",
      type: ApplicationCommandOptionType.Integer,
      required: false,
      min_value: 1,
      max_value: 100,
    },
  ],
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const tournament = await tournamentOrThrow(interaction.options.getString("tournoi")!);
    if (tournament.state === "opened") {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "Le tournoi n'a pas encore été lancé (`/start_tournament`).",
      });
    }

    const entries: { team_id: number; score: number }[] = [];
    for (const token of interaction.options.getString("scores")!.split(",")) {
      const m = token.trim().match(/^(.+?)[\s:=]+(-?\d+(?:[.,]\d+)?)$/);
      if (!m) {
        throwError({
          type: "invalid_data",
          source: "user",
          message: `Format invalide : \`${token.trim()}\`. Attendu : \`@participant 120\`.`,
        });
      }
      const team = await findTeamInTournament(tournament.id, m[1]);
      if (!team) {
        throwError({
          type: "invalid_data",
          source: "user",
          message: `Équipe ou participant·e introuvable dans ce tournoi : \`${m[1]}\``,
        });
      }
      entries.push({ team_id: team.id, score: Number(m[2].replace(",", ".")) });
    }

    const lobby = interaction.options.getInteger("lobby") ?? 0;
    const matchNumber = interaction.options.getInteger("match") ?? 1;
    await setFfaScores(tournament.id, entries, lobby, matchNumber);
    const scores = await getFfaScores(tournament.id);
    const maxLobby = Math.max(0, ...scores.map((score) => score.group_id));
    const group_id = maxLobby === 0 ? 0 : lobby;
    const lobbyScores = scores.filter((score) => score.group_id === group_id);
    const remaining = lobbyScores.reduce(
      (sum, score) => sum + score.rounds_total - score.rounds_played,
      0,
    );
    await replyChunked(
      interaction,
      `## Classement FFA de \`${tournament.name}\`${lobby ? ` · lobby ${lobby}` : ""} · match ${matchNumber}\n` +
        lobbyScores
          .map(
            (s) =>
              `${s.placement ?? "-"}. ${s.label} - ${s.score ?? "-"} pts (${s.rounds_played}/${s.rounds_total} matchs)`,
          )
          .join("\n") +
        (remaining > 0
          ? `\nIl reste ${remaining} score(s) à saisir dans ce lobby.`
          : "\nTous les matchs sont saisis; classement calculé sur le total des scores."),
    );
  },
};

const END_TOURNAMENT: DiscordCommand = {
  name: "end_tournament",
  description: "[ADMIN] Termine un tournoi ou speedrun : classement final officiel et points",
  defaultMemberPermissions: PermissionFlagsBits.Administrator,
  options: [tournamentOption],
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const tournament = await tournamentOrThrow(interaction.options.getString("tournoi")!);
    const ranking = await endTournament(tournament.id);

    // Admins see the points; players never do.
    await replyChunked(
      interaction,
      `## \`${tournament.name}\` est terminé\n` +
        `Classement final et points attribués (chaque membre d'une équipe reçoit les points de son rang) :\n` +
        ranking
          .map(
            (r) =>
              `${r.rank + 1}. ${r.label} - ${r.points === null ? "aucun barème" : `**${r.points} pts**`}`,
          )
          .join("\n") +
        (ranking.length >= 2
          ? ""
          : "\n⚠️ Le barème automatique exige au moins deux équipes : aucun point de tournoi n'a été attribué."),
    );

    // Public announcement: ranking only, no points. Never blocks the command.
    try {
      const top = ranking.slice(0, 10).map((r) => `${r.rank + 1}. ${r.label}`).join("\n");
      await notifyTournament(
        tournament.id,
        `**${tournament.name}** est terminé !\n${top}` +
          (ranking.length > 10 ? "\n…" : "") +
          `\nClassement complet : \`/tournament_info\` ou le site.`,
      );
      await logToDiscord(
        `[end_tournament] <@${interaction.user.id}> a terminé \`${tournament.name}\` (${ranking.length} équipes).`,
      );
    } catch (e) {
      console.log(e);
    }
  },
};

export const STAGE_COMMANDS = [SET_RANKING, SET_FFA_SCORES, END_TOURNAMENT];
