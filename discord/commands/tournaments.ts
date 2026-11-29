import type { StageType, TournamentState } from "@/database/model";
import { getParticipantsFromTournamentId } from "@/database/participants";
import {
  confirmTeam,
  getTeamMembers,
  getTeams,
  getTeamsFromTournamentId,
} from "@/database/teams";
import {
  createMatch,
  deleteTournament,
  getStage,
  getStagesFromTournamentId,
  getTournament,
  getTournamentFromName,
  getTournaments,
  insertStage,
  insertTournament,
  setTournamentState,
} from "@/database/tournaments";
import {
  ApplicationCommandOptionType,
  MessageFlags,
  PermissionFlagsBits,
} from "discord.js";
import type { DiscordCommand } from "../discord";
import { throwError } from "../error";
import { notifyTournament } from "../logging";

async function tournamentDataAsString(id: number): Promise<string> {
  const tournament = await getTournament(id);
  const teams = await getTeamsFromTournamentId(id);
  const participants = await getParticipantsFromTournamentId(id);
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
    teams.map((t) => `- **${t.name}**\n`).join("") +
    `### Participants\n` +
    `Amount: \`${participants.length}\`\n` +
    participants.map((p) => `- <@${p.discord_id}>\n`).join("")
  );
}

type TournamentFormat =
  | "single_elimination"
  | "double_elimination"
  | "round_robin"
  | "ffa"
  | "speedrun"
  | "manual"
  | "pool_and_final";
async function generateTournament(id: number, format: TournamentFormat) {
  let stage_type: StageType;
  switch (format) {
    case "manual":
      stage_type = "manual";
      break;
    default:
      throwError({
        type: "invalid_data",
        source: "user",
        message: "Not a valid format or not implemented yet.",
      });
  }

  const stage_id = await insertStage({
    tournament_id: id,
    position: 0,
    type: stage_type,
    name: "Main Stage",
  });

  await generateStage(stage_id);
}

async function generateStage(stage_id: number) {
  const stage = await getStage(stage_id);
  switch (stage.type) {
    case "manual":
      break;
    default:
      throwError({
        type: "not_implemented",
        message: "Stage type not implemented yet",
      });
  }
}

async function generateSpeedrunStage(stage_id: number) {
  const stage = await getStage(stage_id);

  createMatch(
    {
      stage_id: stage.id,
      round: 0,
      bracket: "main",
    },
    0,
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
              `${t.team_size > 1 ? "équipes inscrites" : "inscrits"}` +
              `${t.state === "opened" ? " | Inscriptions ouvertes" : ""}\n`,
          )
          .join(""),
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
    const format: TournamentFormat = interaction.options.getString(
      "format",
    ) as TournamentFormat;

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
        {
          name: "Single Elimination",
          value: "single_elimination" as TournamentFormat,
        },
        {
          name: "Double Elimination",
          value: "double_elimination" as TournamentFormat,
        },
        {
          name: "Round Robin",
          value: "round_robin" as TournamentFormat,
        },
        {
          name: "Free For All",
          value: "ffa" as TournamentFormat,
        },
        {
          name: "Speedrun",
          value: "speedrun" as TournamentFormat,
        },
        {
          name: "Manuel",
          value: "manual" as TournamentFormat,
        },
        {
          name: "RR Pool + Finale",
          value: "pool_and_final" as TournamentFormat,
        },
      ],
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

    const teams = await getTeamsFromTournamentId(tournament.id);
    await Promise.all(
      teams.map(async (t) =>
        (await getTeamMembers(t.id)).length === tournament.team_size
          ? null
          : throwError({
              type: "other",
              message: `**${t.name}** n'a pas le bon nombre de participant·e·s.`,
            }),
      ),
    );

    await setTournamentState(tournament.id, "started");

    await generateTournament(
      tournament.id,
      interaction.options.getString("format")! as TournamentFormat,
    );

    const stages = await getStagesFromTournamentId(tournament.id);

    (await getTeamsFromTournamentId(tournament.id)).forEach((t) =>
      confirmTeam(t.id),
    );
    notifyTournament(tournament.id, "Le tournoi à commencé!");
    await interaction.editReply({
      content: `Le tournoi ${tournament.name} a été généré et à ${stages.length} stages de type : ${stages.map((s) => `\`${s.type}\``).join(", ")}`,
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
  CREATE_TOURNAMENT,
  TOURNAMENT_DATA,
  TOURNAMENT_INFO,
  DELETE_TOURNAMENT,
  START_TOURNAMENT,
];
