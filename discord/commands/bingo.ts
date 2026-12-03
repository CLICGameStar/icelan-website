import { getBingoCard } from "@/database/bingo";
import { getParticipantFromDiscordId } from "@/database/participants";
import { MessageFlags } from "discord.js";
import { replyChunked } from "../chunk";
import type { DiscordCommand } from "../discord";

const BINGO: DiscordCommand = {
  name: "bingo",
  description: "Consulte ta carte bingo et tes défis validés",
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const participant = await getParticipantFromDiscordId(interaction.user.id);
    const card = await getBingoCard(participant.id);
    const completedPositions = new Set(
      card.challenges.filter((challenge) => challenge.completed).map((challenge) => challenge.position),
    );
    const completedLinePositions = new Set<number>();
    for (let index = 1; index <= 5; index++) {
      const row = Array.from({ length: 5 }, (_, column) => index * 10 + column + 1);
      if (row.every((position) => completedPositions.has(position))) {
        row.forEach((position) => completedLinePositions.add(position));
      }
      const column = Array.from({ length: 5 }, (_, rowIndex) => (rowIndex + 1) * 10 + index);
      if (column.every((position) => completedPositions.has(position))) {
        column.forEach((position) => completedLinePositions.add(position));
      }
    }
    const grid = Array.from({ length: 5 }, (_, row) =>
      card.challenges
        .slice(row * 5, row * 5 + 5)
        .map((challenge) =>
          !challenge.completed
            ? "⬜"
            : completedLinePositions.has(challenge.position)
              ? "☑️"
              : "✅",
        )
        .join(" "),
    ).join("\n");
    await replyChunked(
      interaction,
      `## Ta carte bingo · ${card.participant.username}\n` +
        `${card.challenges.filter((challenge) => challenge.completed).length}/${card.challenges.length} défis validés\n` +
        `${grid}\n\n` +
        [...card.challenges]
          .sort((a, b) => a.challenge_id - b.challenge_id)
          .map(
            (challenge) =>
              `${challenge.challenge_id}. ${challenge.completed ? "✅" : "⬜"} ${challenge.description}`,
          )
          .join("\n"),
    );
  },
};

export const BINGO_COMMANDS = [BINGO];
