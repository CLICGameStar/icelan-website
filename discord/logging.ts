import { getParticipant, type Participant } from "@/database/participants";
import { getTeamMembers } from "@/database/teams";
import { getTournament } from "@/database/tournaments";
import type { TextChannel } from "discord.js";
import { client } from "./discord";

export const LOG_CHANNEL_ID = "1570803461761667122";
export const USERS_CHANNEL_ID = "1569033463196291092";

export async function logToDiscord(error: string) {
  const channel = (await client.channels.fetch(LOG_CHANNEL_ID)) as TextChannel;
  await channel!.send(error);
}

export async function notify(participants_ids: number[], message: string) {
  const channel = (await client.channels.fetch(
    USERS_CHANNEL_ID,
  )) as TextChannel;
  const participants: Participant[] = await Promise.all(
    participants_ids.map((id) => getParticipant(id)),
  );
  await channel!.send(
    `Hey ${participants.map((p) => `<@${p.discord_id}>`).join(", ")} !\n` +
      message,
  );
}

export async function notifyTournament(tournament_id: number, message: string) {
  const channel = (await client.channels.fetch(
    USERS_CHANNEL_ID,
  )) as TextChannel;
  const tournament = await getTournament(tournament_id);
  await channel!.send(`Hey <@&${tournament.role_id}>!\n` + message);
}

export async function notifyTeam(team_id: number, message: string) {
  notify(
    (await getTeamMembers(team_id)).map((m) => m.id),
    message,
  );
}

export async function notifyTim(message: string) {
  const channel = (await client.channels.fetch(
    USERS_CHANNEL_ID,
  )) as TextChannel;
  await channel!.send(`Hey <@416608403343802368> !\n` + message);
}
