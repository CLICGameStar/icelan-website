import { getSpeedruns } from "@/database/speedrun";
import { MessageFlags } from "discord.js";
import type { DiscordCommand } from "../discord";

const LIST_SPEEDRUNS: DiscordCommand = {
  name: "list_speedruns",
  description: "Affiche une liste de tout les speedruns",
  handler: async function (interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const speedruns = await getSpeedruns();
    await interaction.editReply({
      content:
        "## Speedruns\n" +
        `Nombre : \`${speedruns.length}\`` +
        speedruns.map(
          (s) => `- \`${s.name}\` ${s.state === "opened" ? "| Ouvert" : ""}\n`,
        ),
    });
  },
};

export const SPEEDRUN_COMMANDS = [LIST_SPEEDRUNS];
