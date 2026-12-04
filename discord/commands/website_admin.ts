import {
  grantWebsiteAdmin,
  revokeWebsiteAdmin,
} from "@/database/website-admins";
import {
  ApplicationCommandOptionType,
  MessageFlags,
  PermissionFlagsBits,
} from "discord.js";
import type { DiscordCommand } from "../discord";
import { throwError } from "../error";

const WEBSITE_ADMIN_ACCESS: DiscordCommand = {
  name: "website_admin_access",
  description: "[ADMIN] Active ou retire votre accès administrateur au site",
  defaultMemberPermissions: PermissionFlagsBits.Administrator,
  options: [
    {
      name: "action",
      description: "Activez ou retirez votre accès",
      type: ApplicationCommandOptionType.String,
      required: true,
      choices: [
        { name: "Activer mon accès", value: "grant" },
        { name: "Retirer mon accès", value: "revoke" },
      ],
    },
  ],
  async handler(interaction) {
    if (
      !interaction.inGuild() ||
      !interaction.memberPermissions?.has(PermissionFlagsBits.Administrator)
    ) {
      await interaction.reply({
        content: "Cette commande est réservée aux administrateurs du serveur.",
        flags: MessageFlags.Ephemeral,
      });
      return;
    }

    const action = interaction.options.getString("action", true);
    if (action === "grant") {
      const granted = await grantWebsiteAdmin(
        interaction.user.id,
        interaction.user.id,
      );
      await interaction.reply({
        content: granted
          ? "Accès administrateur au site activé. Connecte-toi avec ce compte Discord."
          : "Ce compte a déjà accès à l’administration du site.",
        flags: MessageFlags.Ephemeral,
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

    const revoked = await revokeWebsiteAdmin(interaction.user.id);
    await interaction.reply({
      content: revoked
        ? "Accès administrateur au site retiré."
        : "Ce compte n'avait pas accès à l’administration du site.",
      flags: MessageFlags.Ephemeral,
    });
  },
};

export const WEBSITE_ADMIN_COMMANDS = [WEBSITE_ADMIN_ACCESS];
