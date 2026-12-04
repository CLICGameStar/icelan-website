import { getParticipant, type Participant } from "@/database/participants";
import { getTeamMembers } from "@/database/teams";
import { getTournament } from "@/database/tournaments";
import type { TextChannel } from "discord.js";
import { client } from "./discord";

export const LOG_CHANNEL_ID = "1570803461761667122";
export const USERS_CHANNEL_ID = "1574126758171644025";
/** Role pinged when the admins have to step in (same role as for `/sql_query` reviews). */
export const ADMIN_ROLE_ID = "1573014452016648274";

export async function logToDiscord(error: string) {
  const channel = (await client.channels.fetch(LOG_CHANNEL_ID)) as TextChannel;
  await channel!.send(error);
}

/** Posts in the admin channel and pings the admin role. */
export async function pingAdmins(message: string) {
  await logToDiscord(`<@&${ADMIN_ROLE_ID}>\n${message}`);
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
  await notify(
    (await getTeamMembers(team_id)).map((m) => m.id),
    message,
  );
}

export async function notifyMatch(
  team_a_id: number,
  team_b_id: number,
  message: string,
) {
  const teams = await Promise.all([
    getTeamMembers(team_a_id),
    getTeamMembers(team_b_id),
  ]);
  const participant_ids = [
    ...new Set(teams.flatMap((members) => members.map((m) => m.id))),
  ];
  await notify(participant_ids, message);
}

export async function notifyTim(message: string) {
  const channel = (await client.channels.fetch(
    USERS_CHANNEL_ID,
  )) as TextChannel;
  await channel!.send(`Hey <@416608403343802368> !\n` + message);
}
