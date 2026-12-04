import {
  adminAuthCookies,
  adminCookieOptions,
  discordClientId,
  discordClientSecret,
  isAllowedAdmin,
  sessionFor,
  siteUrl,
} from "@/lib/nicelan-admin-auth";
import { NextRequest, NextResponse } from "next/server";

type DiscordTokenResponse = { access_token?: string; error?: string };
type DiscordUserResponse = { id?: string };

export async function GET(request: NextRequest) {
  const params = request.nextUrl.searchParams;
  const error = params.get("error");
  if (error) {
    return NextResponse.json({ error: `Discord authorization failed: ${error}` }, { status: 400 });
  }
  const state = params.get("state");
  const storedState = request.cookies.get(adminAuthCookies.state)?.value;
  if (!state || !storedState || state !== storedState) {
    return NextResponse.json({ error: "Invalid or expired OAuth state." }, { status: 400 });
  }
  const code = params.get("code");
  if (!code) return NextResponse.json({ error: "Discord did not return an authorization code." }, { status: 400 });

  const callback = siteUrl("/api/nicelan/admin/auth/callback").toString();
  const form = new URLSearchParams({
    client_id: discordClientId(),
    client_secret: discordClientSecret(),
    grant_type: "authorization_code",
    code,
    redirect_uri: callback,
  });
  const tokenResponse = await fetch("https://discord.com/api/oauth2/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: form,
    cache: "no-store",
  });
  const token = (await tokenResponse.json()) as DiscordTokenResponse;
  if (!tokenResponse.ok || !token.access_token) {
    return NextResponse.json(
      { error: `Discord token exchange failed: ${token.error ?? tokenResponse.statusText}` },
      { status: 502 },
    );
  }

  const userResponse = await fetch("https://discord.com/api/users/@me", {
    headers: { Authorization: `Bearer ${token.access_token}` },
    cache: "no-store",
  });
  const user = (await userResponse.json()) as DiscordUserResponse;
  if (!userResponse.ok || !user.id) {
    return NextResponse.json({ error: "Unable to verify Discord account." }, { status: 502 });
  }
  if (!(await isAllowedAdmin(user.id))) {
    return NextResponse.json({ error: "This Discord account is not authorized to administer the site." }, { status: 403 });
  }

  const response = NextResponse.redirect(siteUrl("/nicelan/admin"));
  response.cookies.set(
    adminAuthCookies.session,
    sessionFor(user.id),
    adminCookieOptions(adminAuthCookies.sessionSeconds),
  );
  response.cookies.set(adminAuthCookies.state, "", adminCookieOptions(0));
  return response;
}
