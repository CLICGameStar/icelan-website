import {
  getParticipant,
  getParticipantFromDiscordId,
} from "@/database/participants";
import {
  deleteBonusPoints,
  getAllBonusPoints,
  getBonusPoints,
  getBonusPointsFromParticipantId,
  insertBonusPoints,
  calculateRankingPoints,
} from "@/database/points";
import {
  ApplicationCommandOptionType,
  MessageFlags,
  PermissionFlagsBits,
} from "discord.js";
import { DiscordCommand } from "../discord";
import { throwError } from "../error";

const GET_RANKING_POINTS: DiscordCommand = {
  name: "get_ranking_points",
  description: "[ADMIN] Aperçu du barème automatique pour un nombre d'équipes",
  defaultMemberPermissions: PermissionFlagsBits.Administrator,
  options: [
    {
      name: "number_of_teams",
      description: "Nombre d'équipes au tournoi",
      type: ApplicationCommandOptionType.Integer,
      required: true,
      min_value: 2,
      max_value: 100,
    },
  ],
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const number_of_teams = interaction.options.getInteger("number_of_teams")!;
    const points = calculateRankingPoints(number_of_teams);
    await interaction.editReply({
      content:
        `## Barème automatique · ${number_of_teams} équipes\n` +
        points.map((value, rank) => `${rank + 1}. ${value} pts`).join("\n") +
        `\nLes autres places valent 0 point. Le barème est appliqué automatiquement à la fin du tournoi.`,
    });
  },
};

const GIVE_BONUS_POINTS: DiscordCommand = {
  name: "give_bonus_points",
  description: "[ADMIN] Give bonus points to a participant",
  defaultMemberPermissions: PermissionFlagsBits.Administrator,
  options: [
    {
      name: "participant",
      description: "Participant to give the points to.",
      type: ApplicationCommandOptionType.User,
      required: true,
    },
    {
      name: "points",
      description: "The amount of points to give",
      type: ApplicationCommandOptionType.Number,
      required: true,
    },
    {
      name: "justification",
      description: "Why do you give these points -_-",
      type: ApplicationCommandOptionType.String,
      required: true,
    },
  ],
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const participant = await getParticipantFromDiscordId(
      interaction.options.getUser("participant")!.id,
    );
    const points = interaction.options.getNumber("points");
    const justification = interaction.options.getString("justification");

    const bp_id = await insertBonusPoints({
      points: points!,
      participant_id: participant.id,
      justification: justification!,
    });
    const bp = await getBonusPoints(bp_id);

    await interaction.editReply({
      content:
        `\`${bp.points}\` points bonus donnés à <@${(await getParticipant(bp.participant_id)).discord_id}>\n` +
        `Raison : ${bp.justification}`,
    });
  },
};

const BONUS_POINTS: DiscordCommand = {
  name: "bonus_points",
  description: "[ADMIN] See what bonus points a participant has.",
  defaultMemberPermissions: PermissionFlagsBits.Administrator,
  options: [
    {
      name: "participant",
      description: "The user you want to check.",
      type: ApplicationCommandOptionType.User,
      required: true,
    },
  ],
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const participant = await getParticipantFromDiscordId(
      interaction.options.getUser("participant")!.id,
    );
    const bps = await getBonusPointsFromParticipantId(participant.id);

    await interaction.editReply({
      content:
        `## Points bonus de <@${participant.discord_id}>\n` +
        bps
          .map(
            (bp) =>
              `id:\`${bp.id}\`, \`${bp.points}\` pts. bonus : ${bp.justification}\n`,
          )
          .join(""),
    });
  },
};

const REMOVE_BONUS_POINTS: DiscordCommand = {
  name: "remove_bonus_points",
  description: "Remove bonus points from a user.",
  defaultMemberPermissions: PermissionFlagsBits.Administrator,
  options: [
    {
      name: "participant",
      description: "The participant you want to remove points from.",
      type: ApplicationCommandOptionType.User,
      required: true,
    },
    {
      name: "bonus_points_id",
      description: "The ID of the bonus points",
      type: ApplicationCommandOptionType.Number,
      required: true,
    },
  ],
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const participant = await getParticipantFromDiscordId(
      interaction.options.getUser("participant")!.id,
    );
    const bp = await getBonusPoints(
      interaction.options.getNumber("bonus_points_id")!,
    );

    // Check que les points bonus appartiennent bien au participant
    if (bp.participant_id !== participant.id) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "These bonus points don't belong to the user you specified.",
      });
    }

    deleteBonusPoints(bp.id);

    await interaction.editReply({ content: "Bonus points removed." });
  },
};

const LIST_BONUS_POINTS: DiscordCommand = {
  name: "list_bonus_points",
  description: "[ADMIN] List all bonus points in the database.",
  defaultMemberPermissions: PermissionFlagsBits.Administrator,
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const bps = await getAllBonusPoints();

    await interaction.editReply({
      content:
        `## Liste des points bonus\n` +
        bps
          .map(
            (bp) =>
              `id:\`${bp.id}\`, participant_id:\`${bp.participant_id}\`, \`${bp.points}\` pts. bonus : ${bp.justification}\n`,
          )
          .join(""),
    });
  },
};

export const POINTS_COMMANDS = [
  GET_RANKING_POINTS,
  GIVE_BONUS_POINTS,
  BONUS_POINTS,
  REMOVE_BONUS_POINTS,
  LIST_BONUS_POINTS,
];
