import { openDatabase } from "./main";

export type WebsiteAdminAccess = {
  discord_id: string;
  username: string | null;
  granted_by: string;
};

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

export async function getWebsiteAdmins(): Promise<WebsiteAdminAccess[]> {
  const conn = await openDatabase();
  return conn
    .prepare<[], WebsiteAdminAccess>(
      `SELECT wa.discord_id, p.username, wa.granted_by
       FROM website_admins wa
       LEFT JOIN participants p ON p.discord_id = wa.discord_id
       ORDER BY COALESCE(p.username, wa.discord_id)`,
    )
    .all();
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
