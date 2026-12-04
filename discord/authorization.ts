import {
  MessageFlags,
  PermissionFlagsBits,
  type ChatInputCommandInteraction,
} from "discord.js";

export const STAFF_ROLE_ID = "1434574307815719032";

export function hasStaffAccess(
  interaction: ChatInputCommandInteraction,
): boolean {
  if (!interaction.inGuild()) return false;
  const roles = interaction.member.roles;
  const hasStaffRole = Array.isArray(roles)
    ? roles.includes(STAFF_ROLE_ID)
    : roles.cache.has(STAFF_ROLE_ID);
  return (
    hasStaffRole ||
    interaction.memberPermissions?.has(PermissionFlagsBits.Administrator) ===
      true
  );
}

export async function requireStaff(
  interaction: ChatInputCommandInteraction,
): Promise<boolean> {
  if (!interaction.inGuild()) {
    await interaction.reply({
      content: "Cette commande est réservée aux membres du serveur.",
      flags: MessageFlags.Ephemeral,
    });
    return false;
  }
  if (!hasStaffAccess(interaction)) {
    await interaction.reply({
      content: "Cette commande est réservée au Staff ou aux administrateurs.",
      flags: MessageFlags.Ephemeral,
    });
    return false;
  }
  return true;
}
