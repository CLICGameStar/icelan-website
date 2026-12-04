import {
  archiveAndClearDatabase,
  rawSqlQuery,
} from "@/database/main";
import { getTeamFromName } from "@/database/teams";
import {
  ActionRowBuilder,
  ApplicationCommandOptionType,
  ButtonBuilder,
  ButtonStyle,
  MessageFlags,
  PermissionFlagsBits,
  type TextChannel,
} from "discord.js";
import {
  client,
  type ComponentInteraction,
  type DiscordCommand,
} from "../discord";
import { throwError } from "../error";
import { LOG_CHANNEL_ID, notifyTeam, notifyTim } from "../logging";
import { requireStaff } from "../authorization";

const SQL_QUERY: DiscordCommand = {
  name: "sql_query",
  description: "[ADMIN] Run directly an SQL query.",
  defaultMemberPermissions: PermissionFlagsBits.Administrator,
  options: [
    {
      name: "query",
      description: "You query",
      type: ApplicationCommandOptionType.String,
      required: true,
    },
  ],
  async handler(interaction) {
    const query = interaction.options.getString("query");

    const confirm = new ButtonBuilder()
      .setCustomId(`sql_query:${interaction.user.id}:${query}:confirm`)
      .setLabel("Confirmer")
      .setStyle(ButtonStyle.Danger);

    const cafe = new ButtonBuilder()
      .setCustomId(`sql_query:${interaction.user.id}:${query}:cafe`)
      .setLabel("Café")
      .setStyle(ButtonStyle.Danger);

    const cancel = new ButtonBuilder()
      .setCustomId(`sql_query:${interaction.user.id}:${query}:cancel`)
      .setLabel("Annuler")
      .setStyle(ButtonStyle.Secondary);

    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      confirm,
      cafe,
      cancel,
    );

    const channel = (await client.channels.fetch(
      LOG_CHANNEL_ID,
    )) as TextChannel;

    await channel.send({
      content: `<@&1573014452016648274>\n<@${interaction.user.id}> souhaite faire cette query SQL. Qqun avec les perms admin doit la relire puis l'accepter.\n\`\`\`\n${query}\n\`\`\``,
      components: [row],
    });

    await interaction.reply({
      content: "Demande envoyée",
      flags: MessageFlags.Ephemeral,
    });
  },
};

const CLEAR_DATABASE: DiscordCommand = {
  name: "clear_database",
  description: "[ADMIN] Archive and clear the whole database.",
  defaultMemberPermissions: PermissionFlagsBits.Administrator,
  async handler(interaction) {
    const confirm = new ButtonBuilder()
      .setCustomId(`clear_database:${interaction.user.id}:confirm`)
      .setLabel("Archiver et vider")
      .setStyle(ButtonStyle.Danger);
    const cancel = new ButtonBuilder()
      .setCustomId(`clear_database:${interaction.user.id}:cancel`)
      .setLabel("Annuler")
      .setStyle(ButtonStyle.Secondary);
    const row = new ActionRowBuilder<ButtonBuilder>().addComponents(
      confirm,
      cancel,
    );
    const channel = (await client.channels.fetch(
      LOG_CHANNEL_ID,
    )) as TextChannel;
    await channel.send({
      content:
        `<@&1573014452016648274>\n<@${interaction.user.id}> demande une remise à zéro complète de la base de données. ` +
        "Une copie sera créée dans `database-archives/` avant la suppression des données. Les valeurs Bingo par défaut seront réinitialisées. Un autre admin doit confirmer. En développement, un marqueur empêchera `seed.sql` de repeupler la base au redémarrage.",
      components: [row],
    });
    await interaction.reply({
      content: "Demande de remise à zéro envoyée pour validation.",
      flags: MessageFlags.Ephemeral,
    });
  },
};

const PING_TEAM: DiscordCommand = {
  name: "ping_team",
  description:
    "[STAFF] Send a message as NICeLAN that will ping the concerned team.",
  options: [
    {
      name: "team",
      description: "The team you want to ping",
      type: ApplicationCommandOptionType.String,
      required: true,
    },
    {
      name: "message",
      description: "The message",
      type: ApplicationCommandOptionType.String,
      required: true,
    },
  ],
  async handler(interaction) {
    if (!(await requireStaff(interaction))) return;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const message = interaction.options.getString("message");
    const team = await getTeamFromName(interaction.options.getString("team")!);
    if (!team) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "Team not found.",
      });
    }
    await notifyTeam(team.id, message!);
    await interaction.editReply({ content: "Equipe notifiée." });
  },
};

const PING_TIM: DiscordCommand = {
  name: "ping_tim",
  description:
    "[STAFF] Send a message as NICeLAN that will ping the concerned tim.",
  options: [
    {
      name: "message",
      description: "The message",
      type: ApplicationCommandOptionType.String,
      required: true,
    },
  ],
  async handler(interaction) {
    if (!(await requireStaff(interaction))) return;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const message = interaction.options.getString("message");
    await notifyTim(message!);
    await interaction.editReply({ content: "Tim notifié." });
  },
};

const SQL_CONFIRM: ComponentInteraction = {
  name: "sql_query",
  async handler(interaction, args) {
    if (
      !(await interaction.memberPermissions?.has(
        PermissionFlagsBits.Administrator,
      ))
    ) {
      await interaction.reply({
        content: "T pas admin >:(",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    if (interaction.user.id === args[0]) {
      await interaction.reply({
        content: "Tu ne peut pas te review toi-même >:(",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    switch (args[2]) {
      case "confirm":
        try {
          const res = await rawSqlQuery(args[1]);
          await interaction.reply({
            content: `<@${args[0]}> ta réponse :\n` + JSON.stringify(res),
          });
        } catch (error) {
          await interaction.reply(
            "La query a fail :\n" + JSON.stringify(error),
          );
        }
        await interaction.message.delete();
        break;
      case "cafe":
        await interaction.reply({
          content: "Mauvais boutton Tim -_-",
          flags: MessageFlags.Ephemeral,
        });
        break;
      case "cancel":
        await interaction.reply({ content: "Opération annulée." });
        await interaction.message.delete();
        break;
      default:
        throwError({
          type: "invalid_data",
          source: "other",
          message: "invalid customId",
        });
    }
  },
};

const CLEAR_DATABASE_CONFIRM: ComponentInteraction = {
  name: "clear_database",
  async handler(interaction, args) {
    if (
      !(await interaction.memberPermissions?.has(
        PermissionFlagsBits.Administrator,
      ))
    ) {
      await interaction.reply({
        content: "T pas admin >:(",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    if (interaction.user.id === args[0]) {
      await interaction.reply({
        content: "Tu ne peut pas confirmer toi-même cette remise à zéro >:(",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    switch (args[1]) {
      case "confirm":
        await interaction.deferReply();
        try {
          const archivePath = await archiveAndClearDatabase();
          await interaction.editReply(
            `<@${args[0]}> La base a été archivée puis vidée. Archive : \`${archivePath}\``,
          );
          await interaction.message.delete();
        } catch (error) {
          console.error("Database archive and clear failed", error);
          const message =
            error instanceof Error ? error.message : String(error);
          await interaction.editReply(
            `Échec de la remise à zéro. Vérifie l'état de la base et l'archive avant de réessayer.\n${message}`,
          );
        }
        break;
      case "cancel":
        await interaction.reply({
          content: `<@${args[0]}> La remise à zéro a été annulée.`,
        });
        await interaction.message.delete();
        break;
      default:
        throwError({
          type: "invalid_data",
          source: "other",
          message: "invalid customId",
        });
    }
  },
};

export const ADMIN_UTIL_COMMANDS = [
  SQL_QUERY,
  CLEAR_DATABASE,
  PING_TEAM,
  PING_TIM,
];
export const ADMIN_INTERACTION_COMPONENTS = [
  SQL_CONFIRM,
  CLEAR_DATABASE_CONFIRM,
];
