import { getLeaderboard } from "@/database/points";
import { getParticipantFromDiscordId } from "@/database/participants";
import { MessageFlags } from "discord.js";
import type { DiscordCommand } from "../discord";

/** Points are never shown to players: only the order is. 1-based position of a participant in the leaderboard (staff have none). */
export async function getRank(id: number): Promise<number> {
  return (await getLeaderboard()).findIndex((p) => p.participant_id === id) + 1;
}

const TOP_20: DiscordCommand = {
  name: "top_20",
  description: "Vois le top 20 des participants.",
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    await interaction.editReply({
      content:
        "## Top 20\n" +
        (await getLeaderboard())
          .slice(0, 20)
          .map(
            (p, i) =>
              `${i + 1}. ${p.username} | <@${p.discord_id}>\n`,
          )
          .join(""),
    });
  },
};

const RANK: DiscordCommand = {
  name: "rank",
  description: "Vois ta position dans le classement.",
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const u = await getParticipantFromDiscordId(interaction.user.id);
    if (u.is_staff) {
      await interaction.editReply({
        content: "Tu n'as pas de classement en tant que staff :(",
      });
      return;
    }
    const leaderboard = await getLeaderboard();
    const pos = await getRank(u.id);
    await interaction.editReply({
      content:
        "## Ton classement\n" +
        leaderboard
          .slice(Math.max(pos - 2, 0), pos + 1)
          .map(
            (p, i) =>
              `${Math.max(pos - 2, 0) + i + 1}. ${p.username} | <@${p.discord_id}>\n`,
          )
          .join(""),
    });
  },
};

export const LEADERBOARD_COMMANDS = [TOP_20, RANK];
