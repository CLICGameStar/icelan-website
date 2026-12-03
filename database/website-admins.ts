import { openDatabase } from "./main";

export async function isWebsiteAdmin(discord_id: string): Promise<boolean> {
  const conn = await openDatabase();
  return Boolean(
    conn
      .prepare<string, { present: number }>(
        "SELECT 1 AS present FROM website_admins WHERE discord_id = ?",
      )
      .get(discord_id),
  );
}

export async function grantWebsiteAdmin(
  discord_id: string,
  granted_by: string,
): Promise<boolean> {
  const conn = await openDatabase();
  return (
    conn
      .prepare(
        "INSERT INTO website_admins(discord_id, granted_by) VALUES(?, ?) ON CONFLICT(discord_id) DO NOTHING",
      )
      .run(discord_id, granted_by).changes === 1
  );
}

export async function revokeWebsiteAdmin(
  discord_id: string,
): Promise<boolean> {
  const conn = await openDatabase();
  return (
    conn
      .prepare("DELETE FROM website_admins WHERE discord_id = ?")
      .run(discord_id).changes === 1
  );
}
