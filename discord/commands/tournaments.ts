import type { StageType } from "@/database/model";
import { getParticipantsFromTournamentId } from "@/database/participants";
import {
  getTeamMembers,
  getTeamsFromTournamentId,
  getUnconfirmedTeamsFromTournamentId,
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
  setManualStagePoints,
  setTournamentState,
  type ManualStage,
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
      generateManualStage(stage_id);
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

async function generateManualStage(
  stage_id: number,
  points?: number[],
): Promise<ManualStage> {
  const stage = await getStage(stage_id);
  const teams = await getTeamsFromTournamentId(stage.tournament_id);

  const match_id = await createMatch(
    {
      stage_id: stage.id,
      round: 0,
      bracket: "main",
    },
    teams.length,
  );

  await setManualStagePoints(stage.id, await pointsArray(teams.length));

  return {
    stage_id: stage.id,
    match_id: match_id,
    ranking: teams.map((p) => -1),
    points: points ?? [],
  };
}

function pointsArray(teams: number): Promise<number[]> {
  throwError({
    type: "not_implemented",
    message: "pointsArray() not implemented",
  });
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

    await generateTournament(
      tournament.id,
      interaction.options.getString("format")! as TournamentFormat,
    );

    await setTournamentState(tournament.id, "started");

    const stages = await getStagesFromTournamentId(tournament.id);

    if (tournament.team_size > 1) {
      (await getUnconfirmedTeamsFromTournamentId(tournament.id)).forEach(
        async (t) =>
          await _deleteTeam(
            t.id,
            interaction.guild!,
            `Votre équipe n'a pas confirmé son inscription au tournoi.`,
          ),
      );
    } else {
      (await getUnconfirmedTeamsFromTournamentId(tournament.id)).forEach(
        async (t) =>
          await _deleteTeam(
            t.id,
            interaction.guild!,
            `Tu n'as pas confirmé ta participation au tournoi.`,
          ),
      );
    }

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
