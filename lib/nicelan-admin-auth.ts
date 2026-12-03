import { isWebsiteAdmin } from "@/database/website-admins";
import { cookies } from "next/headers";
import { createHmac, randomBytes, timingSafeEqual } from "node:crypto";

const SESSION_COOKIE = "nicelan_admin_session";
const STATE_COOKIE = "nicelan_admin_oauth_state";
const SESSION_SECONDS = 8 * 60 * 60;

export type AdminSession = { discord_id: string; expires_at: number };

function requiredEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) throw new Error(`Missing required environment variable: ${name}`);
  return value;
}

function sign(payload: string): string {
  return createHmac("sha256", requiredEnv("ICELAN_ADMIN_SESSION_SECRET"))
    .update(payload)
    .digest("base64url");
}

export function makeAdminSession(discord_id: string): string {
  const payload = Buffer.from(
    JSON.stringify({
      discord_id,
      expires_at: Math.floor(Date.now() / 1000) + SESSION_SECONDS,
    } satisfies AdminSession),
  ).toString("base64url");
  return `${payload}.${sign(payload)}`;
}

async function verifyAdminSession(
  value: string | undefined,
): Promise<AdminSession | null> {
  if (!value) return null;
  const [payload, signature, extra] = value.split(".");
  if (!payload || !signature || extra) return null;
  const expected = Buffer.from(sign(payload));
  const provided = Buffer.from(signature);
  if (
    expected.length !== provided.length ||
    !timingSafeEqual(expected, provided)
  )
    return null;

  let session: AdminSession;
  try {
    session = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as AdminSession;
  } catch {
    return null;
  }

  if (
    typeof session.discord_id !== "string" ||
    typeof session.expires_at !== "number" ||
    session.expires_at <= Date.now() / 1000
  ) {
    return null;
  }
  return (await isWebsiteAdmin(session.discord_id)) ? session : null;
}

export async function getAdminSession(): Promise<AdminSession | null> {
  const jar = await cookies();
  return await verifyAdminSession(jar.get(SESSION_COOKIE)?.value);
}

export function adminCookieOptions(maxAge: number) {
  return {
    httpOnly: true,
    secure: process.env.NODE_ENV === "production",
    sameSite: "lax" as const,
    path: "/",
    maxAge,
  };
}

export const adminAuthCookies = {
  session: SESSION_COOKIE,
  state: STATE_COOKIE,
  sessionSeconds: SESSION_SECONDS,
};

export function createOAuthState(): string {
  return randomBytes(32).toString("hex");
}

export async function isAllowedAdmin(discord_id: string): Promise<boolean> {
  return isWebsiteAdmin(discord_id);
}

export function siteUrl(path: string): URL {
  return new URL(path, requiredEnv("ICELAN_SITE_URL"));
}

export function discordClientId(): string {
  return requiredEnv("CLIENT_ID");
}

export function discordClientSecret(): string {
  return requiredEnv("DISCORD_CLIENT_SECRET");
}

export function sessionFor(discord_id: string): string {
  return makeAdminSession(discord_id);
}
