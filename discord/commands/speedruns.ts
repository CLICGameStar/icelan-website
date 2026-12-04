import { getParticipantFromDiscordId } from "@/database/participants";
import { calculateRankingPoints } from "@/database/points";
import {
  createSpeedrun,
  getSpeedruns,
  getSpeedrunResults,
  getSpeedrunMapCount,
  removeSpeedrunTime,
  setSpeedrunTime,
  type SpeedrunEntry,
} from "@/database/speedrun";
import { formatTime, parseTime } from "@/database/time";
import { getTournamentFromName, type Tournament } from "@/database/tournaments";
import {
  ApplicationCommandOptionType,
  MessageFlags,
  PermissionFlagsBits,
  type GuildMemberRoleManager,
} from "discord.js";
import { replyChunked } from "../chunk";
import type { DiscordCommand } from "../discord";
import { throwError } from "../error";
import { logToDiscord, notify } from "../logging";
import { getGuildMember } from "./participants";

async function speedrunOrThrow(name: string): Promise<Tournament> {
  const tournament = await getTournamentFromName(name);
  const isSpeedrun = tournament && (await getSpeedruns()).some((s) => s.id === tournament.id);
  if (!tournament || !isSpeedrun) {
    throwError({
      type: "invalid_data",
      source: "user",
      message: `Le speedrun \`${name}\` n'a pas été trouvé.`,
    });
  }
  return tournament;
}

const speedrunOption = {
  name: "speedrun",
  description: "Le speedrun",
  type: ApplicationCommandOptionType.String,
  required: true,
} as const;

const entryLine = (e: SpeedrunEntry, team_size: number) =>
  `${e.placement ?? "Incomplet"}. ${team_size === 1 ? `${e.label} | <@${e.members[0]?.discord_id}>` : `**${e.label}** (${e.members.map((m) => `<@${m.discord_id}>`).join(" ")})`} - \`${formatTime(e.time)}\`${e.map_count > 1 ? ` (${e.maps_completed}/${e.map_count} cartes)` : ""}`;

const speedrunDataEntryLine = (
  e: SpeedrunEntry,
  team_size: number,
  number_of_teams: number,
  points: number[],
) =>
  `${entryLine(e, team_size)} - ${
    e.placement === null
      ? "points en attente"
      : number_of_teams < 2
        ? "aucun barème"
        : `**${points[e.placement - 1] ?? 0} pts par membre**`
  }`;

const speedrunInfoEntryLine = (e: SpeedrunEntry, team_size: number) => {
  const displayName =
    team_size === 1 ? `<@${e.members[0]?.discord_id}>` : `**${e.label}**`;
  const mapProgress =
    e.map_count > 1 ? ` (${e.maps_completed}/${e.map_count} cartes)` : "";
  return `${e.placement ?? "Incomplet"}. ${displayName} - \`${formatTime(e.time)}\`${mapProgress}`;
};

const stateLabel = (t: Tournament) => (t.state === "finished" ? "Terminé" : "En cours");

const LIST_SPEEDRUNS: DiscordCommand = {
  name: "list_speedruns",
  description: "Affiche une liste de tout les speedruns",
  handler: async function (interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const speedruns = await getSpeedruns();
    const lines = await Promise.all(
      speedruns.map(async (s) => {
        const [results, mapCount] = await Promise.all([
          getSpeedrunResults(s.id),
          getSpeedrunMapCount(s.id),
        ]);
        const record = results.find((result) => result.placement !== null);
        return (
          `- \`${s.name}\` | ${stateLabel(s)}` +
          ` | ${s.team_size === 1 ? "solo" : `équipes de ${s.team_size}`}` +
          (mapCount > 1 ? ` | ${mapCount} cartes` : "") +
          ` | ${results.length} temps` +
          (record ? ` | record : ${formatTime(record.time)}` : "")
        );
      }),
    );
    await replyChunked(
      interaction,
      "## Speedruns\n" + `Nombre : \`${speedruns.length}\`\n` + lines.join("\n"),
    );
  },
};

const SPEEDRUN_INFO: DiscordCommand = {
  name: "speedrun_info",
  description: "Voit les infos d'un speedrun, son classement et les temps",
  options: [speedrunOption],
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const speedrun = await speedrunOrThrow(interaction.options.getString("speedrun")!);
    const results = await getSpeedrunResults(speedrun.id);
    const mapCount = await getSpeedrunMapCount(speedrun.id);
    const record = results.find((result) => result.placement !== null);
    await replyChunked(
      interaction,
      `## Infos sur le speedrun <@&${speedrun.role_id}>\n` +
        `- \`nom\`: ${speedrun.name}\n` +
        `- \`statut\`: ${stateLabel(speedrun)}\n` +
        `- \`format\`: ${speedrun.team_size === 1 ? "solo" : `équipes de ${speedrun.team_size}`}\n` +
        (mapCount > 1 ? `- \`cartes\`: ${mapCount}\n` : "") +
        `- \`temps enregistrés\`: ${results.length}\n` +
        (record ? `- \`record\`: ${formatTime(record.time)}\n` : "") +
        `### Classement\n` +
        (results.length === 0
          ? "Aucun temps pour le moment."
          : results.slice(0, 10).map((e) => speedrunInfoEntryLine(e, speedrun.team_size)).join("\n") +
            (results.length > 10 ? `\n… et ${results.length - 10} autres (\`/speedrun_data\`).` : "")),
    );
  },
};

const SPEEDRUN_DATA: DiscordCommand = {
  name: "speedrun_data",
  description: "[ADMIN] Consulte le classement complet et tous les temps d'un speedrun",
  defaultMemberPermissions: PermissionFlagsBits.Administrator,
  options: [speedrunOption],
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const speedrun = await speedrunOrThrow(interaction.options.getString("speedrun")!);
    const results = await getSpeedrunResults(speedrun.id);
    const points = calculateRankingPoints(results.length);
    await replyChunked(
      interaction,
      `## Données du speedrun \`${speedrun.name}\`\n` +
        `Statut : ${stateLabel(speedrun)} · ${results.length} ${speedrun.team_size === 1 ? "participant·e·s" : "équipes"}\n` +
        (results.length === 0
          ? "Aucun temps pour le moment."
          : results
              .map((e) =>
                speedrunDataEntryLine(e, speedrun.team_size, results.length, points),
              )
              .join("\n")),
    );
  },
};

const CREATE_SPEEDRUN: DiscordCommand = {
  name: "create_speedrun",
  description: "[ADMIN] Crée un speedrun (personne ne peut s'y inscrire)",
  defaultMemberPermissions: PermissionFlagsBits.Administrator,
  options: [
    {
      name: "name",
      description: "Le nom du speedrun",
      type: ApplicationCommandOptionType.String,
      required: true,
    },
    {
      name: "team_size",
      description: "Taille des équipes (1 = solo, défaut)",
      type: ApplicationCommandOptionType.Integer,
      required: false,
      min_value: 1,
      max_value: 10,
    },
    {
      name: "cartes",
      description: "Nombre de cartes (1 par défaut)",
      type: ApplicationCommandOptionType.Integer,
      required: false,
      min_value: 1,
    },
  ],
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const name = interaction.options.getString("name")!.trim().toLowerCase();
    const team_size = interaction.options.getInteger("team_size") ?? 1;
    const map_count = interaction.options.getInteger("cartes") ?? 1;
    if (await getTournamentFromName(name)) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: "Un tournoi ou speedrun porte déjà ce nom.",
      });
    }

    const role_id =
      (await interaction.guild!.roles.fetch()).find((r) => r.name === name)?.id ??
      (await interaction.guild!.roles.create({ name })).id;

    await createSpeedrun(name, role_id, team_size, map_count);
    await interaction.editReply({
      content:
        `Speedrun \`${name}\` créé (${team_size === 1 ? "solo" : `équipes de ${team_size}`}` +
        `${map_count > 1 ? `, ${map_count} cartes` : ""}). ` +
        `Enregistre des temps avec \`/set_speedrun_time\`, termine-le avec \`/end_tournament\`.`,
    });
  },
};

function mentionIds(text: string | null): string[] {
  return [...(text ?? "").matchAll(/<@!?(\d+)>/g)].map((m) => m[1]);
}

const SET_SPEEDRUN_TIME: DiscordCommand = {
  name: "set_speedrun_time",
  description: "[ADMIN] Enregistre le temps vérifié d'un participant ou d'une équipe",
  defaultMemberPermissions: PermissionFlagsBits.Administrator,
  options: [
    speedrunOption,
    {
      name: "participant",
      description: "Le participant (ou le capitaine, pour une équipe)",
      type: ApplicationCommandOptionType.User,
      required: true,
    },
    {
      name: "temps",
      description: "Temps vérifié : 1:23.456, 83.5 ou 1:02:03.5",
      type: ApplicationCommandOptionType.String,
      required: true,
    },
    {
      name: "carte",
      description: "Carte du temps (obligatoire pour un speedrun multi-cartes)",
      type: ApplicationCommandOptionType.Integer,
      required: false,
      min_value: 1,
    },
    {
      name: "equipiers",
      description: "Speedrun en équipe : mentionne les autres membres (@a @b)",
      type: ApplicationCommandOptionType.String,
      required: false,
    },
    {
      name: "preuve",
      description: "Lien ou note de vérification (gardé dans les logs)",
      type: ApplicationCommandOptionType.String,
      required: false,
    },
    {
      name: "remplacer",
      description: "Remplace le temps existant même s'il est meilleur",
      type: ApplicationCommandOptionType.Boolean,
      required: false,
    },
  ],
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const speedrun = await speedrunOrThrow(interaction.options.getString("speedrun")!);
    const map_number = interaction.options.getInteger("carte") ?? undefined;
    const timeInput = interaction.options.getString("temps")!;
    const time = parseTime(timeInput);
    if (time === null) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: `Temps invalide : \`${timeInput}\`. Formats : \`1:23.456\`, \`83.5\`, \`1:02:03.5\`.`,
      });
    }

    const discordIds = [
      interaction.options.getUser("participant")!.id,
      ...mentionIds(interaction.options.getString("equipiers")),
    ];
    if (speedrun.team_size > 1 && discordIds.length === 1) {
      throwError({
        type: "invalid_data",
        source: "user",
        message: `Ce speedrun se fait par équipes de ${speedrun.team_size} : mentionne les autres membres dans \`equipiers\`.`,
      });
    }
    const participants = [];
    for (const id of new Set(discordIds)) participants.push(await getParticipantFromDiscordId(id));
    const proof = interaction.options.getString("preuve");

    const result = await setSpeedrunTime(
      speedrun.id,
      participants.map((p) => p.id),
      time,
      interaction.options.getBoolean("remplacer") ?? false,
      map_number,
    );
    const names = participants.map((p) => p.username).join(" + ");

    if (result.status === "not_better") {
      await interaction.editReply({
        content: `Ignoré : ${names} a déjà \`${formatTime(result.previous)}\` (≤ \`${formatTime(time)}\`). Utilise \`remplacer\` pour corriger.`,
      });
      return;
    }

    // Audit trail + visible confirmation for the participants. Never blocks the command.
    try {
      await logToDiscord(
        `[speedrun \`${speedrun.name}\`${map_number ? ` · carte ${map_number}` : ""}] <@${interaction.user.id}> a mis \`${formatTime(time)}\` à ${participants.map((p) => `<@${p.discord_id}>`).join(" ")}` +
          (result.previous !== null ? ` (avant : \`${formatTime(result.previous)}\`)` : "") +
          (proof ? ` - preuve : ${proof}` : ""),
      );
      await notify(
        participants.map((p) => p.id),
        `Votre temps pour le speedrun \`${speedrun.name}\`${map_number ? ` (carte ${map_number})` : ""} est enregistré : \`${formatTime(time)}\`.`,
      );
    } catch (e) {
      console.log(e);
    }
    for (const p of participants) {
      try {
        const member = await getGuildMember(interaction.guild!, p.discord_username);
        await (member.roles as GuildMemberRoleManager).add(speedrun.role_id);
      } catch (e) {
        console.log(e);
      }
    }

    const results = await getSpeedrunResults(speedrun.id);
    const place = results.find((r) => r.team_id === result.team_id)?.placement;
    const entry = results.find((r) => r.team_id === result.team_id);
    await interaction.editReply({
      content:
        `Temps enregistré : **${names}** - \`${formatTime(time)}\` ` +
        (entry && entry.map_count > 1
          ? `(${entry.maps_completed}/${entry.map_count} cartes, ${place === null ? "classement provisoire" : `place ${place}/${results.length}`}).`
          : `(place ${place}/${results.length}).`),
    });
  },
};

const REMOVE_SPEEDRUN_TIME: DiscordCommand = {
  name: "remove_speedrun_time",
  description: "[ADMIN] Retire un temps; pour une équipe, sélectionne un de ses membres",
  defaultMemberPermissions: PermissionFlagsBits.Administrator,
  options: [
    speedrunOption,
    {
      name: "participant",
      description: "Pour retirer une équipe, sélectionne n'importe lequel de ses membres",
      type: ApplicationCommandOptionType.User,
      required: true,
    },
  ],
  async handler(interaction) {
    await interaction.deferReply({ flags: MessageFlags.Ephemeral });
    const speedrun = await speedrunOrThrow(interaction.options.getString("speedrun")!);
    const user = interaction.options.getUser("participant")!;
    const participant = await getParticipantFromDiscordId(user.id);
    const removed = await removeSpeedrunTime(speedrun.id, participant.id);
    if (removed) {
      try {
        await logToDiscord(
          `[speedrun \`${speedrun.name}\`] <@${interaction.user.id}> a retiré ${removed.map((m) => `<@${m.discord_id}>`).join(" ")}.`,
        );
      } catch (e) {
        console.log(e);
      }
    }
    await interaction.editReply({
      content: removed
        ? `${removed.map((m) => m.username).join(" + ")} ${removed.length > 1 ? "ont été retiré·e·s" : "a été retiré·e"} de \`${speedrun.name}\`.`
        : `${participant.username} n'a pas de temps sur \`${speedrun.name}\`.`,
    });
  },
};

export const SPEEDRUN_COMMANDS = [
  LIST_SPEEDRUNS,
  SPEEDRUN_INFO,
  SPEEDRUN_DATA,
  CREATE_SPEEDRUN,
  SET_SPEEDRUN_TIME,
  REMOVE_SPEEDRUN_TIME,
];
