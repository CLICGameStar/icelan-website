import {
  getWebsiteAdmins,
  grantWebsiteAdmin,
  revokeWebsiteAdmin,
} from "@/database/website-admins";
import { getParticipantFromDiscordId } from "@/database/participants";
import {
  ApplicationCommandOptionType,
  MessageFlags,
  PermissionFlagsBits,
} from "discord.js";
import { replyChunked } from "../chunk";
import type { DiscordCommand } from "../discord";
import { throwError } from "../error";
import { STAFF_ROLE_ID, requireStaff } from "../authorization";

const WEBSITE_ADMIN_ACCESS: DiscordCommand = {
  name: "website_admin_access",
  description: "[ADMIN] Attribue ou retire l'accès administrateur au site",
  defaultMemberPermissions: PermissionFlagsBits.Administrator,
  options: [
    {
      name: "participant",
      description: "Le participant dont vous gérez l'accès",
      type: ApplicationCommandOptionType.User,
      required: true,
    },
    {
      name: "action",
      description: "Attribuer ou retirer l'accès",
      type: ApplicationCommandOptionType.String,
      required: true,
      choices: [
        { name: "Attribuer l'accès", value: "grant" },
        { name: "Retirer l'accès", value: "revoke" },
      ],
    },
  ],
  async handler(interaction) {
    const guild = interaction.guild;
    if (
      !interaction.inGuild() ||
      !guild ||
      !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)
    ) {
      await interaction.reply({
        content: "Cette commande est réservée aux administrateurs du serveur.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const user = interaction.options.getUser("participant", true);
    const participant = await getParticipantFromDiscordId(user.id);
    const action = interaction.options.getString("action", true);
    if (action === "grant") {
      const member = await guild.members.fetch(user.id);
      if (!member.roles.cache.has(STAFF_ROLE_ID)) {
        await interaction.editReply({
          content: "L'accès au site ne peut être attribué qu'à un membre du Staff.",
        });
        return;
      }
      const granted = await grantWebsiteAdmin(
        participant.discord_id,
        interaction.user.id,
      );
      await interaction.editReply({
        content: granted
          ? `Accès administrateur au site attribué à <@${participant.discord_id}>.`
          : `<@${participant.discord_id}> a déjà accès à l’administration du site.`,
      });
      return;
    }
    if (action !== "revoke") {
      throwError({
        type: "invalid_data",
        source: "other",
        message: "Invalid website admin action.",
      });
    }

    const revoked = await revokeWebsiteAdmin(participant.discord_id);
    await interaction.editReply({
      content: revoked
        ? `Accès administrateur au site retiré à <@${participant.discord_id}>.`
        : `<@${participant.discord_id}> n'avait pas accès à l’administration du site.`,
    });
  },
};

const LIST_WEBSITE_ACCESS: DiscordCommand = {
  name: "list_website_access",
  description: "[STAFF] Liste les participants ayant accès à l'administration du site",
  async handler(interaction) {
    if (!(await requireStaff(interaction))) return;
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const admins = await getWebsiteAdmins();
    await replyChunked(
      interaction,
      `## Accès à l'administration du site\nNombre : \`${admins.length}\`\n` +
        (admins.length === 0
          ? "Aucun accès attribué."
          : admins
              .map(
                (admin) =>
                  `- <@${admin.discord_id}>${admin.username ? ` (\`${admin.username}\`)` : ""} — attribué par <@${admin.granted_by}>`,
              )
              .join("\n")),
    );
  },
};

export const WEBSITE_ADMIN_COMMANDS = [
  WEBSITE_ADMIN_ACCESS,
  LIST_WEBSITE_ACCESS,
];
