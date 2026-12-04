import {
  getParticipant,
  getParticipantFromDiscordId,
  getParticipantsFromTournamentId,
  type Participant,
} from "@/database/participants";
import {
  confirmTeam,
  createTeam,
  deleteEnrollment,
  deleteTeam,
  getTeam,
  getTeamFromNameAndTournamentName,
  getTeamFromTournamentNameAndCreator,
  getTeamLabels,
  getTeamMembers,
  getTeams,
  insertEnrollment,
  isConfirmed,
  type Team,
} from "@/database/teams";
import { getTournament, getTournamentFromName } from "@/database/tournaments";
import {
  ActionRowBuilder,
  ApplicationCommandOptionType,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  type Guild,
  type GuildMemberRoleManager,
  type TextChannel,
} from "discord.js";
import {
  client,
  type ComponentInteraction,
  type DiscordCommand,
} from "../discord";
import { throwError } from "../error";
import { notify, USERS_CHANNEL_ID } from "../logging";
import { requireStaff } from "../authorization";
import { getGuildMember } from "./participants";

async function teamDataAsString(id: number): Promise<string> {
  const team = await getTeam(id);
  const tournament = await getTournament(team.tournament_id);
  const label = (await getTeamLabels(team.tournament_id)).get(team.id) ?? team.name;
  return (
    `## Données sur ${label}\n` +
    `- \`tournoi\`: ${tournament.name}\n` +
    `- \`nom\`: ${label}\n` +
    `- \`taille requise de l'équipe\`: ${tournament.team_size}\n` +
    `- \`capitaine\`: <@${(await getParticipant(team.creator)).discord_id}>\n` +
    `- \`équipier·e·s\`: ${(await getTeamMembers(team.id)).map((m) => `<@${m.discord_id}>`).join(", ")}\n`
  );
}

async function sendTeamInvite(participant: Participant, team: Team) {
  const accept = new ButtonBuilder()
    .setCustomId(`team_invite:${participant.id}:${team.id}:accept`)
    .setLabel("Accepter")
    .setStyle(ButtonStyle.Success);

  const refuse = new ButtonBuilder()
    .setCustomId(`team_invite:${participant.id}:${team.id}:refuse`)
    .setLabel("Refuser")
    .setStyle(ButtonStyle.Secondary);

  const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
    accept,
    refuse,
  );

  const channel = (await client.channels.fetch(
    USERS_CHANNEL_ID,
  )) as TextChannel;

  await channel.send({
    content: `<@${participant.discord_id}>\nTu as été invité·e à rejoindre l'équipe **${(await getTeamLabels(team.tournament_id)).get(team.id) ?? team.name}** pour le tournoi \`${(await getTournament(team.tournament_id)).name}\` par <@${(await getParticipant(team.creator)).discord_id}>.\n\nAcceptes-tu l'invitation ?`,
    components: [row],
  });
}

export async function _deleteTeam(id: number, guild: Guild, reason?: string) {
  const team = await getTeam(id);
  const members = await getTeamMembers(team.id);
  const tournament = await getTournament(team.tournament_id);

  members.forEach(async (m) =>
    (
      (await getGuildMember(guild, m.discord_username))
        .roles as GuildMemberRoleManager
    ).remove(tournament.role_id),
  );

  if (tournament.team_size > 1) {
    notify(
      members.map((m) => m.id),
      `L'équipe **${team.name}** pour \`${(await getTournament(team.tournament_id)).name}\` a été supprimée.\nRaison : ${reason}`,
    );
  } else {
    notify(
      [members[0].id],
      `Ton inscription au tournoi \`${tournament.name}\` a été suprimée.\nRaison : ${reason}`,
    );
  }
  await deleteTeam(team.id);
}

const CREATE_TEAM: DiscordCommand = {
  name: "create_team",
  description: "Crée une équipe pour un tournoi.",
  options: [
    {
      name: "tournoi",
      description: "Tournoi auquel l'équipe sera inscrite",
      type: ApplicationCommandOptionType.String,
      required: true,
    },
    {
      name: "nom_equipe",
      description: "Le nom de ton équipe",
      type: ApplicationCommandOptionType.String,
      required: true,
    },
  ],
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const tournament_name = interaction.options.getString("tournoi");
    const team_name = interaction.options.getString("nom_equipe");
    const creator = await getParticipantFromDiscordId(interaction.user.id);

    const tournament = await getTournamentFromName(tournament_name!);
    if (!tournament) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: `\`${tournament_name}\` n'a pas été trouvé.`,
      });
    }

    if (tournament.team_size < 2) {
      throwError({
        type: "invalid_data",
        source: "user",
        message:
          "Ce tournoi ne se joue pas en équipes. Inscrit toi avec \`/register\`",
      });
    }

    if (tournament.state !== "opened") {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "Les inscriptions pour ce tournoi ne sont pas ouvertes.",
      });
    }

    // Check que le créateur ne fait pas déjà partie du tournoi
    if (
      (await getParticipantsFromTournamentId(tournament.id))
        .map((p) => p.id)
        .includes(creator.id)
    ) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "Tu es déjà inscrit·e à ce tournoi.",
      });
    }

    const team_id = await createTeam({
      name: team_name!,
      creator: creator.id,
      tournament_id: tournament.id,
    });

    (interaction.member!.roles as GuildMemberRoleManager).add(
      tournament.role_id,
    );

    await interaction.editReply({ content: await teamDataAsString(team_id) });
  },
};

const DELETE_TEAM: DiscordCommand = {
  name: "delete_team",
  description: "Supprime une de tes équipes et désincrit la du tournoi",
  options: [
    {
      name: "tournoi",
      description: "Le tournoi de l'équipe que tu souhaite supprimer.",
      type: ApplicationCommandOptionType.String,
      required: true,
    },
    {
      name: "equipe",
      description: "L'équipe que tu souhaite supprimer.",
      type: ApplicationCommandOptionType.String,
      required: true,
    },
  ],
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const tournament_name = interaction.options.getString("tournoi");
    const team_name = interaction.options.getString("equipe");
    const team = await getTeamFromNameAndTournamentName(
      team_name!,
      tournament_name!,
    );

    if (!team) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: `L'équipe **${team_name}** du tournoi \`${tournament_name}\` n'a pas été trouvée.`,
      });
    }

    if (
      team.creator !==
      (await getParticipantFromDiscordId(interaction.user.id)).id
    ) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "Tu n'es pas capitaine de cette équipe.",
      });
    }

    const confirm = new ButtonBuilder()
      .setCustomId(`team_delete:${team.id}:confirm`)
      .setLabel("Confirmer")
      .setStyle(ButtonStyle.Danger);

    const cancel = new ButtonBuilder()
      .setCustomId(`team_delete:${team.id}:cancel`)
      .setLabel("Annuler")
      .setStyle(ButtonStyle.Secondary);

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      confirm,
      cancel,
    );

    await interaction.editReply({
      content: `Souhaites-tu vraiment supprimer l'équipe **${(await getTeamLabels(team.tournament_id)).get(team.id) ?? team.name}** inscrite au tournoi ${(await getTournament(team.tournament_id))?.name}?\nCela va te désincrire du tournoi ainsi que toute ton équipe.`,
      components: [row],
    });
  },
};

const LIST_TEAMS: DiscordCommand = {
  name: "list_teams",
  description: "[STAFF] Lists all of the teams",
  async handler(interaction) {
    if (!(await requireStaff(interaction))) return;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const teams = await getTeams();
    await interaction.editReply(
      `## Teams\nCount: \`${teams.length}\`\n` +
        (
          await Promise.all(
            teams.map(
              async (t) =>
                `- **${(await getTeamLabels(t.tournament_id)).get(t.id) ?? t.name}** du tournoi \`${(await getTournament(t.tournament_id)).name}\`\n`,
            ),
          )
        ).join(""),
    );
  },
};

const TEAM_DATA: DiscordCommand = {
  name: "team_info",
  description: "Vois les infos sur une équipe.",
  options: [
    {
      name: "tournoi",
      description: "Le tournoi de l'équipe.",
      type: ApplicationCommandOptionType.String,
      required: true,
    },
    {
      name: "equipe",
      description: "L'équipe dont tu veux voir les infos",
      type: ApplicationCommandOptionType.String,
      required: true,
    },
  ],
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const team_name = interaction.options.getString("equipe");
    const tournament_name = interaction.options.getString("tournoi");
    const team = await getTeamFromNameAndTournamentName(
      team_name!,
      tournament_name!,
    );
    if (!team) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: `L'équipe **${team_name}** du tournoi \`${tournament_name}\` n'a pas été trouvée.`,
      });
    }
    await interaction.editReply(await teamDataAsString(team.id));
  },
};

const INVITE: DiscordCommand = {
  name: "invite",
  description: "Invite un·e particpant·e à rejoindre une de tes équipes.",
  options: [
    {
      name: "tournoi",
      description: "Le tournoi de l'équipe.",
      type: ApplicationCommandOptionType.String,
      required: true,
    },
    {
      name: "participant",
      description: "La personne que tu souhaite inviter.",
      type: ApplicationCommandOptionType.User,
      required: true,
    },
  ],
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const participant_user = interaction.options.getUser("participant");
    const tournament_name = interaction.options.getString("tournoi");
    const tournament = await getTournamentFromName(tournament_name!);
    if (!tournament) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: `Le tournoi \`${tournament_name!}\` n'a pas été trouvé.`,
      });
    }
    const team = await getTeamFromTournamentNameAndCreator(
      tournament_name!,
      (await getParticipantFromDiscordId(interaction.user.id)).id,
    );

    if (tournament.team_size < 2) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "Ce tournoi ne se joue pas en équipes.",
      });
    }

    if (!team) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: `Ton équipe du tournoi \`${tournament_name}\` n'a pas été trouvée.`,
      });
    }

    if (
      team.creator !==
      (await getParticipantFromDiscordId(interaction.user.id)).id
    ) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "Tu n'es pas capitaine de cette équipe.",
      });
    }

    if (team.confirmed) {
      throwError({
        type: "data_locked",
        message: "Cette équipe ne peut plus être modifiée.",
      });
    }

    if ((await getTeamMembers(team.id)).length >= tournament.team_size) {
      throwError({
        type: "other",
        message: "L'équipe est pleine.",
      });
    }

    const participant = await getParticipantFromDiscordId(participant_user!.id);
    if (
      (await getTeamMembers(team.id)).map((p) => p.id).includes(participant.id)
    ) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: `<@${participant.discord_id}> fait déjà partie de l'équipe.`,
      });
    }

    if (
      (await getParticipantsFromTournamentId(tournament.id))
        .map((p) => p.id)
        .includes(participant.id)
    ) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: `<@${participant.discord_id}> est déjà inscrit·e au tournoi.`,
      });
    }

    sendTeamInvite(participant, team);
    await interaction.editReply(
      `<@${participant.discord_id}> a été invité à rejoindre l'équipe **${(await getTeamLabels(team.tournament_id)).get(team.id) ?? team.name}** pour le tournoi \`${tournament.name}\`.`,
    );
  },
};

const KICK: DiscordCommand = {
  name: "kick",
  description: "Kick un·e participant·e de ton équipe",
  options: [
    {
      name: "equipe",
      description: "L'équipe dont tu veut kicker la personne.",
      type: ApplicationCommandOptionType.String,
      required: true,
    },
    {
      name: "tournoi",
      description: "Le tournoi de cette équipe.",
      type: ApplicationCommandOptionType.String,
      required: true,
    },
    {
      name: "participant",
      description: "La personne que tu veut kicker.",
      type: ApplicationCommandOptionType.User,
      required: true,
    },
  ],
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });

    const team_name = interaction.options.getString("equipe");
    const tournament_name = interaction.options.getString("tournoi");
    const participant_user = interaction.options.getUser("participant");
    const team = await getTeamFromNameAndTournamentName(
      team_name!,
      tournament_name!,
    );

    if (!team) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: `L'équipe **${team_name}** du tournoi \`${tournament_name}\` n'a pas été trouvée.`,
      });
    }

    if (
      team.creator !==
      (await getParticipantFromDiscordId(interaction.user.id)).id
    ) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "Tu n'es pas capitaine de l'équipe.",
      });
    }

    const participant = await getParticipantFromDiscordId(participant_user!.id);
    if (team.creator === participant.id) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "Tu ne peut pas te kicker toi même de ton équipe.",
      });
    }

    if (team.confirmed) {
      throwError({
        type: "data_locked",
        message: "Cette équipe ne peut plus être modifiée.",
      });
    }

    await deleteEnrollment(participant.id, team.id);

    // Check que la personne ne fait plus partie de l'équipe.
    if (
      (await getTeamMembers(team.id)).map((m) => m.id).includes(participant.id)
    ) {
      throwError({ type: "querry failed", message: "La fonction a échoué." });
    }

    (
      (await (
        await getGuildMember(interaction.guild!, participant.discord_username)
      ).roles) as GuildMemberRoleManager
    ).remove((await getTournament(team.tournament_id)).role_id);

    await interaction.editReply({
      content: `<@${participant.discord_id}> a été kické de l'équipe **${(await getTeamLabels(team.tournament_id)).get(team.id) ?? team.name}**.`,
    });
    await notify(
      [participant.id],
      `Tu as été kické de l'équipe **${(await getTeamLabels(team.tournament_id)).get(team.id) ?? team.name}**.`,
    );
  },
};

const LEAVE: DiscordCommand = {
  name: "leave",
  description: "Quitte une de tes équipes.",
  options: [
    {
      name: "tournoi",
      description: "Le tournoi de l'équipe.",
      type: ApplicationCommandOptionType.String,
      required: true,
    },
    {
      name: "equipe",
      description: "L'équipe que tu souhaite quitter.",
      type: ApplicationCommandOptionType.String,
      required: true,
    },
  ],
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const participant = await getParticipantFromDiscordId(interaction.user.id);
    const team_name = interaction.options.getString("equipe");
    const tournament_name = interaction.options.getString("tournoi");
    const team = await getTeamFromNameAndTournamentName(
      team_name!,
      tournament_name!,
    );

    if (!team) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: `L'équipe **${team_name}** du tournoi \`${tournament_name}\` n'a pas été trouvée.`,
      });
    }

    if (
      !(await getTeamMembers(team.id)).map((m) => m.id).includes(participant.id)
    ) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "Tu ne fait pas partie de cette équipe.",
      });
    }

    if (team.confirmed) {
      throwError({
        type: "data_locked",
        message: "Cette équipe ne peut plus être modifiée.",
      });
    }

    if (team.creator === participant.id) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "Tu ne peut pas quitter une équipe dont tu es capitaine.",
      });
    }

    await deleteEnrollment(participant.id, team.id);

    if ((await getTeamMembers(team.id)).includes(participant)) {
      throwError({ type: "querry failed" });
    }

    (interaction.member!.roles as GuildMemberRoleManager).remove(
      (await getTournament(team.tournament_id)).role_id,
    );

    await interaction.editReply({ content: "Tu as quitté l'équipe." });
  },
};

const CONFIRM_TEAM: DiscordCommand = {
  name: "confirm_team",
  description: "Confirme l'inscription de ton équipe à un tournoi.",
  options: [
    {
      name: "tournoi",
      description: "Le tournoi pour lequel tu veut confirmer ton équipe.",
      type: ApplicationCommandOptionType.String,
      required: true,
    },
  ],
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const tournament_name = interaction.options.getString("tournoi");

    const tournament = await getTournamentFromName(tournament_name!);
    if (!tournament) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "Le tournoi n'a pas été trouvé",
      });
    }

    const participant = await getParticipantFromDiscordId(interaction.user.id);

    const team = await getTeamFromTournamentNameAndCreator(
      tournament_name!,
      participant.id,
    );
    if (!team) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: `Je n'ai pas trouvé d'équipe pour le tournoi ${tournament_name!} dont tu es capitaine.`,
      });
    }

    if ((await getTeamMembers(team.id)).length !== tournament.team_size) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "L'équipe n'a pas le bon nombre de participant·e·s.",
      });
    }

    if (await isConfirmed(team.id)) {
      await interaction.editReply({
        content: "Cette équipe a déjà été confirmée.",
      });
    } else {
      const confirm = new ButtonBuilder()
        .setCustomId(`team_confirm:${team.id}:confirm`)
        .setLabel("Confirmer")
        .setStyle(ButtonStyle.Primary);

      const cancel = new ButtonBuilder()
        .setCustomId(`team_confirm:${team.id}:cancel`)
        .setLabel("Annuler")
        .setStyle(ButtonStyle.Secondary);

      const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
        confirm,
        cancel,
      );

      await interaction.editReply({
        content: `Confirmes-tu la participation de **${(await getTeamLabels(team.tournament_id)).get(team.id) ?? team.name}** au tournoi \`${tournament.name}\` ? L'équipe et ses équipier·e·s ne pourront plus être modifiés.`,
        components: [row],
      });
    }
  },
};

const TEAM_INVITE: ComponentInteraction = {
  name: "team_invite",
  async handler(interaction, args) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const participant = await getParticipant(parseInt(args[0]));

    if (interaction.user.id !== participant.discord_id) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "Ce message n'est pas destiné à toi.",
      });
    }

    const team = await getTeam(parseInt(args[1]));
    if (team.confirmed) {
      await interaction.message.delete();
      throwError({
        type: "data_locked",
        message: "Cette équipe ne peut plus être modifiée.",
      });
    }

    if (
      (await getParticipantsFromTournamentId(team.tournament_id))
        .map((p) => p.id)
        .includes(participant.id)
    ) {
      await interaction.message.delete();
      throwError({
        type: "invalid_data",
        source: "user",
        message: "Tu es déjà inscrit·e à ce tournoi.",
      });
    }

    const tournament = await getTournament(team.tournament_id);
    if ((await getTeamMembers(team.id)).length >= tournament.team_size) {
      throwError({
        type: "other",
        message: "L'équipe est pleine.",
      });
    }

    const accepted =
      args[2] === "accept"
        ? true
        : args[2] === "refuse"
          ? false
          : throwError({
              type: "invalid_data",
              source: "other",
              message: "customId error",
            });

    if (accepted) {
      insertEnrollment({
        participant_id: participant.id,
        team_id: team.id,
        tournament_id: tournament.id,
      });

      (interaction.member!.roles as GuildMemberRoleManager).add(
        (await getTournament(team.tournament_id)).role_id,
      );
      await interaction.editReply({
        content: `Tu as rejoint l'équipe **${(await getTeamLabels(team.tournament_id)).get(team.id) ?? team.name}** pour \`${(await getTournament(team.tournament_id)).name}\`.`,
      });
      await notify(
        [team.creator],
        `<@${participant.discord_id}> a rejoint **${(await getTeamLabels(team.tournament_id)).get(team.id) ?? team.name}** pour \`${(await getTournament(team.tournament_id)).name}\`.`,
      );
    } else {
      await interaction.editReply({
        content: `Tu as refusé l'invitation à rejoindre **${(await getTeamLabels(team.tournament_id)).get(team.id) ?? team.name}** pour \`${(await getTournament(team.tournament_id)).name}\`.`,
      });
      await notify(
        [team.creator],
        `<@${participant.discord_id}> a refusé l'invitation à rejoindre **${(await getTeamLabels(team.tournament_id)).get(team.id) ?? team.name}** pour \`${(await getTournament(team.tournament_id)).name}\`.`,
      );
    }
    await interaction.message.delete();
  },
};

const TEAM_DELETE: ComponentInteraction = {
  name: "team_delete",
  async handler(interaction, args) {
    const team = await getTeam(parseInt(args[0]));
    const creator = await getParticipant(team.creator);

    if (interaction.user.id !== creator.discord_id) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "Ce message n'est pas destiné à toi.",
      });
    }

    if (team.confirmed) {
      await interaction.update({
        content: `Cette équipe ne peut plus être modifiée.`,
        components: [],
      });
      throwError({
        type: "data_locked",
        message: "Cette équipe ne peut plus être modifiée.",
      });
    }

    const supprimer =
      args[1] === "confirm"
        ? true
        : args[1] === "cancel"
          ? false
          : throwError({
              type: "invalid_data",
              source: "other",
              message: "invalid customId",
            });

    if (supprimer) {
      await _deleteTeam(
        team.id,
        interaction.guild!,
        `<@${creator.discord_id}> l'a supprimée.`,
      );
      await interaction.update({
        content: `L'équipe **${(await getTeamLabels(team.tournament_id)).get(team.id) ?? team.name}** pour \`${(await getTournament(team.tournament_id)).name}\` a été supprimée`,
        components: [],
      });
    } else {
      await interaction.update({
        content: `Opération annulée`,
        components: [],
      });
    }
  },
};

const TEAM_CONFIRM: ComponentInteraction = {
  name: "team_confirm",
  async handler(interaction, args) {
    const team = await getTeam(parseInt(args[0]));
    const creator = await getParticipant(team.creator);

    if (interaction.user.id !== creator.discord_id) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "Ce message n'est pas destiné à toi.",
      });
    }

    if (
      (await getTeamMembers(team.id)).length !==
      (await getTournament(team.tournament_id)).team_size
    ) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "L'équipe n'a pas le bon nombre de participant·e·s.",
      });
    }

    if (team.confirmed) {
      await interaction.update({
        content: `Cette équipe a déjà été confirmée.`,
        components: [],
      });
      return;
    }

    const confirm =
      args[1] === "confirm"
        ? true
        : args[1] === "cancel"
          ? false
          : throwError({
              type: "invalid_data",
              source: "other",
              message: "invalid customId",
            });

    if (confirm) {
      confirmTeam(team.id);
      await interaction.update({
        content: `L'équipe **${(await getTeamLabels(team.tournament_id)).get(team.id) ?? team.name}** pour \`${(await getTournament(team.tournament_id)).name}\` a été confirmée`,
        components: [],
      });
    } else {
      await interaction.update({
        content: `Opération annulée`,
        components: [],
      });
    }
  },
};

export const TEAMS_COMMANDS = [
  CREATE_TEAM,
  DELETE_TEAM,
  CONFIRM_TEAM,
  LIST_TEAMS,
  TEAM_DATA,
  INVITE,
  KICK,
  LEAVE,
];
export const TEAM_BUTTON_INTERACTIONS = [
  TEAM_INVITE,
  TEAM_DELETE,
  TEAM_CONFIRM,
];
