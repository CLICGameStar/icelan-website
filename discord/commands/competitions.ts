<<<<<<< HEAD
import { getTeams, getTeamsFromTournamentId } from "@/backend/database/teams";
=======
import type { StageType, TournamentState } from "@/database/model";
import { getParticipantsFromTournamentId } from "@/database/participants";
import { getTeams, getTeamsFromTournamentId } from "@/database/teams";
>>>>>>> nicelan
import {
  createTournament,
  deleteTournament,
  getCompetition,
  getTournamentFromName,
  getTournaments,
<<<<<<< HEAD
} from "@/backend/database/competitions";
=======
  insertStage,
} from "@/database/tournaments";
>>>>>>> nicelan
import {
  ApplicationCommandOptionType,
  MessageFlags,
  PermissionFlagsBits,
} from "discord.js";
import type { DiscordCommand } from "../discord";
import { throwError } from "../error";
import { Competition, CompetitionType, createCompetition } from "@/backend/competitions";

async function tournamentDataAsString(id: number): Promise<string> {
  const comp = await getCompetition(id);
  const teams = await getTeamsFromTournamentId(id);
  const participants = await getParticipantsFromTournamentId(id);
  return (
<<<<<<< HEAD
    `## Data about <@&${comp.roleID}>\n` +
    `- \`id\`: ${comp.id}\n` +
    `- \`name\`: ${comp.name}\n` +
    // TODO fix`- \`team_size\`: ${comp.}\n` +
    `- \`state\`: ${comp.state}\n` +
    // `- \`stage1\`: ${comp.stage1.type}\n` +
    // `- \`stage2\`: ${comp.stage2?.type}\n` +
=======
    `## Data about <@&${tournament.role_id}>\n` +
    `- \`id\`: ${tournament.id}\n` +
    `- \`name\`: ${tournament.name}\n` +
    `- \`team_size\`: ${tournament.team_size}\n` +
    `- \`state\`: ${tournament.state}\n` +
    `- \`starts_at\`: ${tournament.starts_at}\n` +
    `- \`ends_at\`: ${tournament.ends_at}\n` +
>>>>>>> nicelan
    `### Teams\n` +
    `Amount: \`${teams.length}\`\n` +
    teams.map((t) => `- **${t.name}**\n`).join("") +
    `### Participants\n` +
    `Amount: \`${participants.length}\`\n` +
    participants.map((p) => `- <@${p.discord_id}>`).join("")
  );
}

const LIST_TOURNAMENTS: DiscordCommand = {
  name: "list_tournaments",
  description: "Liste tous les tournois.",
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const tournaments = await getTournaments();
    const teams = await getTeams();
    await interaction.editReply({
      content:
        `## Tournois\nNombre : \`${tournaments.length}\`\n` +
        tournaments
          .map(
            (t) =>
              `- \`${t.name}\`, ${teams.filter((team) => team.tournament_id === t.id).length} ` +
              // TODO `${t.team_size > 1 ? "équipes inscrites" : "inscrits"}` +
              `${t.state === "opened" ? " | Inscriptions ouvertes" : ""}\n`,
          )
          .join(""),
    });
  },
};

const CREATE_COMPETITION: DiscordCommand = {
  name: "create_competition",
  description: "[ADMIN] Create a new competition",
  defaultMemberPermissions: PermissionFlagsBits.Administrator,
  options: [
    {
      name: "name",
      description: "The competition's name",
      type: ApplicationCommandOptionType.String,
      required: true,
    },
    {
      name: "format",
      description: "The format of the competition",
      type: ApplicationCommandOptionType.String,
      required: true,
      choices: [
        {
<<<<<<< HEAD
          name: "Single Elimination Bracket",
          value: "single_elim",
        },
        {
          name: "Double Elimination Bracket",
          value: "double_elim",
=======
          name: "Single Elimination",
          value: "single_elimination",
        },
        {
          name: "Double Elimination",
          value: "double_elimination",
>>>>>>> nicelan
        },
        {
          name: "Round Robin",
          value: "rr",
        },
        {
<<<<<<< HEAD
          name: "Round Robin pool and single elim. bracket finale",
          value: "hybrid_rr_single_elim",
=======
          name: "Free For All",
          value: "ffa",
        },
        {
          name: "Speedrun",
          value: "speedrun",
        },
        {
          name: "Manuel",
          value: "manual",
        },
        {
          name: "RR Pool + Finale",
          value: "pool_and_final",
>>>>>>> nicelan
        },
      ],
    },
  ],
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

<<<<<<< HEAD
    const name = interaction.options.getString("name") ?? "undefined";
    const format = (interaction.options.getString("format") ?? "single_elim") as CompetitionType;

=======
>>>>>>> nicelan
    let role_id =
      (await interaction.guild!.roles.fetch()).find(
        (r) => r.name === name,
      )?.id ?? null;

    if (!role_id) {
      role_id = (
        await interaction.guild!.roles.create({
          name: name!,
        })
      ).id;
    }

<<<<<<< HEAD
    const tournament_id = await createCompetition(name, role_id, format);
=======
    const tournament_id = await createTournament({
      name: tournament_name!,
      role_id: role_id,
      team_size: team_size!,
    });
>>>>>>> nicelan

    if (format !== "pool_and_final") {
      let stage_type: StageType;
      switch (format) {
        case "single_elimination":
          stage_type = "single_elim";
          break;
        case "double_elimination":
          stage_type = "double_elim";
          break;
        case "round_robin":
          stage_type = "round_robin";
          break;
        case "ffa":
          stage_type = "free_for_all";
          break;
        case "speedrun":
          stage_type = "speedrun";
          break;
        case "manual":
          stage_type = "manual";
          break;
        default:
          throwError({
            type: "invalid_data",
            source: "user",
            message: "Not a valid format.",
          });
      }

      await insertStage({
        tournament_id: tournament_id,
        position: 0,
        name: "Main Stage",
        type: stage_type,
      });
    } else {
      throwError({
        type: "not_implemented",
        message: "This format hasn't been implemented yet.",
      });
    }

    await interaction.editReply({
      content: await tournamentDataAsString(tournament_id),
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

    if (
      !(["created", "opened"] as TournamentState[]).includes(tournament.state)
    ) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: `\`${tournament.name}\` has ${tournament.state} and can't be deleted.`,
      });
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

    if (tournament.team_size === 1) {
      await interaction.editReply({
        content:
          `## Infos sur le tournoi <@&${tournament.role_id}>\n` +
          `- \`nom\`: ${tournament.name}\n` +
          `- \`statut\`: ${statut}\n` +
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
  CREATE_COMPETITION,
  TOURNAMENT_DATA,
  TOURNAMENT_INFO,
  DELETE_TOURNAMENT,
];
