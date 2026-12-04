import {
  getParticipantFromDiscordId,
  getParticipantsFromTournamentId,
} from "@/database/participants";
import { register, unregister } from "@/database/registrations";
import {
  confirmTeam,
  getTeamFromTournamentNameAndCreator,
} from "@/database/teams";
import { getTournamentFromName } from "@/database/tournaments";
import {
  ApplicationCommandOptionType,
  MessageFlags,
  type GuildMemberRoleManager,
} from "discord.js";
import type { DiscordCommand } from "../discord";
import { throwError } from "../error";

const REGISTER: DiscordCommand = {
  name: "register",
  description: "Inscrit toi à un tournoi",
  options: [
    {
      name: "tournoi",
      description: "Le tournoi auquel tu souhaite t'inscrire.",
      type: ApplicationCommandOptionType.String,
      required: true,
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

    if (tournament.team_size > 1) {
      throwError({
        type: "invalid_data",
        source: "user",
        message:
          "Ce tournoi se joue en équipe. Inscris-toi via la création d'équipe.",
      });
    }

    if (tournament.state !== "opened") {
      throwError({
        type: "invalid_data",
        source: "user",
        message: `Les inscriptions au tournoi \`${tournament.name}\` ne sont pas ouvertes.`,
      });
    }

    if (
      (await getParticipantsFromTournamentId(tournament.id))
        .map((p) => p.discord_id)
        .includes(interaction.user.id)
    ) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "Tu est déjà inscrit·e à ce tournoi.",
      });
    }

    const participant = await getParticipantFromDiscordId(interaction.user.id);

    await register(participant.id, tournament.id);

    (interaction.member!.roles as GuildMemberRoleManager).add(
      tournament.role_id,
    );

    // Check
    if (
      !(await getParticipantsFromTournamentId(tournament.id))
        .map((p) => p.id)
        .includes(participant.id)
    ) {
      throwError({ type: "querry failed", message: "L'opération a échoué." });
    }
    await interaction.editReply({
      content: `Tu es maintenant inscrit·e au tournoi \`${tournament.name}\``,
    });
  },
};

const UNREGISTER: DiscordCommand = {
  name: "unregister",
  description: "Désincrit-toi d'un tournoi.",
  options: [
    {
      name: "tournoi",
      description: "Le tournoi dont tu souhaite te désinscrire",
      type: ApplicationCommandOptionType.String,
      required: true,
    },
  ],
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const tournament = await getTournamentFromName(
      interaction.options.getString("tournoi")!,
    );
    const participant = await getParticipantFromDiscordId(interaction.user.id);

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
        message: `Tu ne peut plus te désinscrire de ce tournoi.`,
      });
    }

    if (
      !(await getParticipantsFromTournamentId(tournament.id))
        .map((p) => p.id)
        .includes(participant.id)
    ) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "Tu n'est pas inscrit·e à ce tournoi.",
      });
    }

    await unregister(participant.id, tournament.id);

    if (
      (await getParticipantsFromTournamentId(tournament.id))
        .map((p) => p.id)
        .includes(participant.id)
    ) {
      throwError({ type: "querry failed", message: "L'opération a échoué" });
    }

    (interaction.member!.roles as GuildMemberRoleManager).remove(
      tournament.role_id,
    );

    await interaction.editReply({ content: "Tu a été désinscrit du tournoi." });
  },
};

const CONFIRM: DiscordCommand = {
  name: "confirm",
  description: "Confirme ta participation à un tournoi.",
  options: [
    {
      name: "tournoi",
      description: "Le tournoi pour lequel tu confirmes ta participation",
      type: ApplicationCommandOptionType.String,
      required: true,
    },
  ],
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const participant = await getParticipantFromDiscordId(interaction.user.id);
    const tournament_name = interaction.options.getString("tournoi");
    const tournament = await getTournamentFromName(tournament_name!);
    if (tournament && tournament.team_size > 1) {
      throwError({
        type: "invalid_data",
        source: "user",
        message:
          "La commande `/confirm` est réservée aux tournois solo. Pour un tournoi en équipe, confirme ton équipe avec le bouton prévu à cet effet.",
      });
    }

    const team = await getTeamFromTournamentNameAndCreator(
      tournament_name!,
      participant.id,
    );
    if (!team) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "Tu n'as pas l'air de t'être inscrit·e à ce tournoi.",
      });
    }
    confirmTeam(team.id);
    await interaction.editReply({
      content: `Ta participation au tournoi \`${tournament_name!}\` a été confirmée.`,
    });
  },
};

export const REGISTRATIONS_COMMANDS = [REGISTER, UNREGISTER, CONFIRM];
