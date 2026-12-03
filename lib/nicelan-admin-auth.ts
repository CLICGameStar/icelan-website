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

export function getAdminAllowlist(): Set<string> {
  return new Set(
    (process.env.ICELAN_ADMIN_DISCORD_IDS ?? "")
      .split(",")
      .map((id) => id.trim())
      .filter(Boolean),
  );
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

function verifyAdminSession(value: string | undefined): AdminSession | null {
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

  try {
    const session = JSON.parse(
      Buffer.from(payload, "base64url").toString("utf8"),
    ) as AdminSession;
    if (
      typeof session.discord_id !== "string" ||
      typeof session.expires_at !== "number" ||
      session.expires_at <= Date.now() / 1000 ||
      !getAdminAllowlist().has(session.discord_id)
    ) {
      return null;
    }
    return session;
  } catch {
    return null;
  }
}

export async function getAdminSession(): Promise<AdminSession | null> {
  const jar = await cookies();
  return verifyAdminSession(jar.get(SESSION_COOKIE)?.value);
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

export function isAllowedAdmin(discord_id: string): boolean {
  return getAdminAllowlist().has(discord_id);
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
