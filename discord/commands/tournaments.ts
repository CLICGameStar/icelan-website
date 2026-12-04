import { getParticipantsFromTournamentId } from "@/database/participants";
import { getFinalRanking } from "@/database/finish";
import {
  DEFAULT_GROUP_QUALIFIERS,
  DEFAULT_SINGLE_POOL_QUALIFIERS,
  isStartFormat,
  startTournament,
} from "@/database/stages";
import {
  getConfirmedTeamsFromTournamentId,
  getTeamMembers,
  getTeamLabels,
  getTeamsFromTournamentId,
  getUnconfirmedTeamsFromTournamentId,
} from "@/database/teams";
import {
  deleteTournament,
  getStagesFromTournamentId,
  getTournament,
  getTournamentFromName,
  getTournaments,
  insertTournament,
} from "@/database/tournaments";
import {
  ApplicationCommandOptionType,
  MessageFlags,
  PermissionFlagsBits,
} from "discord.js";
import type { DiscordCommand } from "../discord";
import { throwError } from "../error";
import { notifyTournament } from "../logging";
import { _deleteTeam } from "./teams";

async function tournamentDataAsString(id: number): Promise<string> {
  const tournament = await getTournament(id);
  const teams = await getTeamsFromTournamentId(id);
  const teamLabels = await getTeamLabels(id);
  const participants = await getParticipantsFromTournamentId(id);
  const ranking = await getFinalRanking(id);
  return (
    `## Data about <@&${tournament.role_id}>\n` +
    `- \`id\`: ${tournament.id}\n` +
    `- \`name\`: ${tournament.name}\n` +
    `- \`team_size\`: ${tournament.team_size}\n` +
    `- \`state\`: ${tournament.state}\n` +
    `- \`starts_at\`: ${tournament.starts_at}\n` +
    `- \`ends_at\`: ${tournament.ends_at}\n` +
    `### Teams\n` +
    `Amount: \`${teams.length}\`\n` +
    teams.map((t) => `- **${teamLabels.get(t.id) ?? t.name}**\n`).join("") +
    `### Participants\n` +
    `Amount: \`${participants.length}\`\n` +
    participants.map((p) => `- <@${p.discord_id}>\n`).join("") +
    (ranking.length > 0
      ? `### Final ranking (points: admins only)\n` +
        ranking
          .map(
            (r) =>
              `${r.rank + 1}. ${r.label} - ${r.points === null ? "no points scale" : `${r.points} pts`}\n`,
          )
          .join("")
      : "")
  );
}

const LIST_TOURNAMENTS: DiscordCommand = {
  name: "list_tournaments",
  description: "Liste tous les tournois.",
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const tournaments = await getTournaments();
    await interaction.editReply({
      content:
        `## Tournois\nNombre : \`${tournaments.length}\`\n` +
        (
          await Promise.all(
            tournaments.map(
              async (t) =>
                `- \`${t.name}\`, ${(await getTeamsFromTournamentId(t.id)).length} ` +
                `${t.team_size > 1 ? "équipes inscrites" : "inscrits"}` +
                `${t.state === "opened" ? " | Inscriptions ouvertes" : ""}\n`,
            ),
          )
        ).join(""),
    });
  },
};

const CREATE_TOURNAMENT: DiscordCommand = {
  name: "create_tournament",
  description: "[ADMIN] Create a new tournament",
  defaultMemberPermissions: PermissionFlagsBits.Administrator,
  options: [
    {
      name: "name",
      description: "The tournament's name",
      type: ApplicationCommandOptionType.String,
      required: true,
    },
    {
      name: "team_size",
      description: "The tournament's team sizes",
      type: ApplicationCommandOptionType.Number,
      required: true,
    },
  ],
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const tournament_name = interaction.options
      .getString("name")
      ?.trim()
      .toLowerCase();
    let team_size = interaction.options.getNumber("team_size");
    let role_id =
      (await interaction.guild!.roles.fetch()).find(
        (r) => r.name === tournament_name,
      )?.id ?? null;

    if (!role_id) {
      role_id = (
        await interaction.guild!.roles.create({
          name: tournament_name!,
        })
      ).id;
    }

    const tournament_id = await insertTournament({
      name: tournament_name!,
      role_id: role_id,
      team_size: team_size!,
    });

    await interaction.editReply({
      content: await tournamentDataAsString(tournament_id),
    });
  },
};

const START_TOURNAMENT: DiscordCommand = {
  name: "start_tournament",
  description: "Débute un tournoi",
  defaultMemberPermissions: PermissionFlagsBits.Administrator,
  options: [
    {
      name: "tournoi",
      description: "Le tournoi",
      type: ApplicationCommandOptionType.String,
      required: true,
    },
    {
      name: "format",
      description: "The format of the tournament",
      type: ApplicationCommandOptionType.String,
      required: true,
      choices: [
        { name: "Single Elimination", value: "single_elimination" },
        { name: "Double Elimination", value: "double_elimination" },
        { name: "Round Robin (tous contre tous)", value: "round_robin" },
        { name: "Poule + phase finale", value: "pool_and_final" },
        { name: "Free for all", value: "free_for_all" },
        { name: "Manuel (classement fixé par un admin)", value: "manual" },
      ],
    },
    {
      name: "poules",
      description: "Nombre de poules équilibrées (poule + finale)",
      type: ApplicationCommandOptionType.Integer,
      required: false,
      min_value: 1,
      max_value: 20,
    },
    {
      name: "qualifies_par_poule",
      description: `Qualifiés par poule (défaut ${DEFAULT_SINGLE_POOL_QUALIFIERS} seul, ${DEFAULT_GROUP_QUALIFIERS} si plusieurs poules)`,
      type: ApplicationCommandOptionType.Integer,
      required: false,
      min_value: 1,
    },
    {
      name: "journees",
      description: "Journées de round robin à jouer (par défaut : calendrier complet)",
      type: ApplicationCommandOptionType.Integer,
      required: false,
      min_value: 1,
    },
    {
      name: "lobbies",
      description: "Nombre de lobbies FFA parallèles",
      type: ApplicationCommandOptionType.Integer,
      required: false,
      min_value: 1,
      max_value: 20,
    },
    {
      name: "matchs",
      description: "Nombre de matchs joués par lobby (scores cumulés)",
      type: ApplicationCommandOptionType.Integer,
      required: false,
      min_value: 1,
      max_value: 100,
    },
  ],
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const tournament = await getTournamentFromName(
      interaction.options.getString("tournoi")!,
    );
    if (!tournament) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "Le tournoi n'a pas été trouvé.",
      });
    }

    if (tournament.state !== "opened") {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "Le tournoi a déjà été lancé!",
      });
    }

    const format = interaction.options.getString("format")!;
    if (!isStartFormat(format)) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "Format inconnu.",
      });
    }

    // Only confirmed teams play: they must be complete.
    const confirmed = await getConfirmedTeamsFromTournamentId(tournament.id);
    for (const t of confirmed) {
      if ((await getTeamMembers(t.id)).length !== tournament.team_size) {
        throwError({
          type: "other",
          message: `**${t.name}** n'a pas le bon nombre de participant·e·s.`,
        });
      }
    }

    // Generates the stage and starts the tournament in one transaction.
    await startTournament(tournament.id, format, {
      pool_count: interaction.options.getInteger("poules") ?? undefined,
      qualifiers_per_pool: interaction.options.getInteger("qualifies_par_poule") ?? undefined,
      days: interaction.options.getInteger("journees") ?? undefined,
      lobbies: interaction.options.getInteger("lobbies") ?? undefined,
      matches: interaction.options.getInteger("matchs") ?? undefined,
    });

    // Teams that never confirmed are removed.
    const reason =
      tournament.team_size > 1
        ? `Votre équipe n'a pas confirmé son inscription au tournoi.`
        : `Tu n'as pas confirmé ta participation au tournoi.`;
    let removalFailures = 0;
    for (const t of await getUnconfirmedTeamsFromTournamentId(tournament.id)) {
      try {
        await _deleteTeam(t.id, interaction.guild!, reason);
      } catch (e) {
        console.log(e);
        removalFailures++;
      }
    }

    notifyTournament(tournament.id, "Le tournoi à commencé!");
    const stages = await getStagesFromTournamentId(tournament.id);
    await interaction.editReply({
      content:
        `Le tournoi ${tournament.name} a été généré et à ${stages.length} stages de type : ${stages.map((s) => `\`${s.type}\``).join(", ")}` +
        `\n${confirmed.length} ${tournament.team_size > 1 ? "équipes" : "participant·e·s"} confirmé·e·s.` +
        (removalFailures > 0
          ? `\n⚠️ ${removalFailures} inscription(s) non confirmée(s) n'ont pas pu être supprimées.`
          : "") +
        (confirmed.length >= 2
          ? ""
          : "\n⚠️ Le barème automatique exige au moins deux équipes."),
    });
  },
};

const DELETE_TOURNAMENT: DiscordCommand = {
  name: "delete_tournament",
  description: "[ADMIN] Delete a tournament",
  defaultMemberPermissions: PermissionFlagsBits.Administrator,
  options: [
    {
      name: "tournament",
      description: "Tournament you want to delete.",
      type: ApplicationCommandOptionType.String,
      required: true,
    },
  ],
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const tournament_name = interaction.options.getString("tournament");
    const tournament = await getTournamentFromName(tournament_name!);
    if (!tournament) {
      throwError({ type: "not_found", message: "DB Tournament not found" });
    }

    await deleteTournament(tournament.id);

    interaction.guild?.roles.delete(tournament.role_id);

    await interaction.editReply({ content: "Tournament deleted." });
  },
};

const TOURNAMENT_DATA: DiscordCommand = {
  name: "tournament_data",
  description: "[ADMIN] Show data about a tournament.",
  defaultMemberPermissions: PermissionFlagsBits.Administrator,
  options: [
    {
      name: "tournament",
      description: "The tournament you want data about.",
      type: ApplicationCommandOptionType.String,
      required: true,
    },
  ],
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const tournament_name = interaction.options.getString("tournament");
    const tournament = await getTournamentFromName(tournament_name!);
    if (!tournament) {
      throwError({ type: "not_found", message: "DB Tournament not found." });
    }
    await interaction.editReply({
      content: await tournamentDataAsString(tournament.id),
    });
  },
};

const TOURNAMENT_INFO: DiscordCommand = {
  name: "tournament_info",
  description: "Voit toutes les infos en lien avec un tournoi.",
  options: [
    {
      name: "tournoi",
      description: "Le tournoi dont tu souhaite voir les infos.",
      type: ApplicationCommandOptionType.String,
      required: true,
    },
  ],
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const team_name = interaction.options.getString("tournoi");
    const tournament = await getTournamentFromName(team_name!);
    if (!tournament) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: `Le tournoi \`${team_name}\` n'a pas été trouvé.`,
      });
    }
    const teams = await getTeamsFromTournamentId(tournament.id);
    const participants = await getParticipantsFromTournamentId(tournament.id);

    let statut;
    switch (tournament.state) {
      case "opened":
        statut = "Inscriptions ouvertes";
        break;
      case "started":
        statut = "En cours";
        break;
      case "finished":
        statut = "Terminé";
        break;
    }

    const ranking = await getFinalRanking(tournament.id);
    const rankingText =
      ranking.length > 0
        ? `### Classement final\n` +
          ranking.map((r) => `${r.rank + 1}. ${r.label}\n`).join("")
        : "";

    if (tournament.team_size === 1) {
      await interaction.editReply({
        content:
          `## Infos sur le tournoi <@&${tournament.role_id}>\n` +
          `- \`nom\`: ${tournament.name}\n` +
          `- \`statut\`: ${statut}\n` +
          rankingText +
          `### Participants\n` +
          `Nombre: \`${participants.length}\`\n` +
          participants.map((p) => `- <@${p.discord_id}>\n`).join(""),
      });
    } else {
      await interaction.editReply({
        content:
          `## Infos sur le tournoi <@&${tournament.role_id}>\n` +
          `- \`nom\`: ${tournament.name}\n` +
          `- \`taille des équipes\`: ${tournament.team_size}\n` +
          `- \`statut\`: ${statut}\n` +
          rankingText +
          `### Équipes\n` +
          `Nombre: \`${teams.length}\`\n` +
          teams.map((t) => `- **${t.name}**\n`).join("") +
          `### Participants\n` +
          `Nombre: \`${participants.length}\`\n` +
          participants.map((p) => `- <@${p.discord_id}>`).join(""),
      });
    }
  },
};

export const TOURNAMENT_COMMANDS = [
  LIST_TOURNAMENTS,
  CREATE_TOURNAMENT,
  TOURNAMENT_DATA,
  TOURNAMENT_INFO,
  DELETE_TOURNAMENT,
  START_TOURNAMENT,
];
