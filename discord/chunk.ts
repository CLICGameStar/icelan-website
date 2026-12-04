import { MessageFlags, type ChatInputCommandInteraction } from "discord.js";

/** Discord messages are limited to 2000 characters: reply with several messages, split on line boundaries. */
export async function replyChunked(interaction: ChatInputCommandInteraction, text: string) {
  const chunks: string[] = [];
  let current = "";
  for (const line of text.split("\n")) {
    if (current.length + line.length + 1 > 1900) {
      chunks.push(current);
      current = "";
    }
    current += line + "\n";
  }
  chunks.push(current);

  await interaction.editReply({ content: chunks[0] });
  for (const c of chunks.slice(1)) {
    await interaction.followUp({ content: c, flags: MessageFlags.Ephemeral });
  }
}
