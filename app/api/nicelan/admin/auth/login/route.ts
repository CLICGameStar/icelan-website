import {
  adminAuthCookies,
  adminCookieOptions,
  createOAuthState,
  discordClientId,
  siteUrl,
} from "@/lib/nicelan-admin-auth";
import { NextResponse } from "next/server";

export async function GET() {
  const state = createOAuthState();
  const callback = siteUrl("/api/nicelan/admin/auth/callback");
  const authorize = new URL("https://discord.com/oauth2/authorize");
  authorize.searchParams.set("client_id", discordClientId());
  authorize.searchParams.set("response_type", "code");
  authorize.searchParams.set("scope", "identify");
  authorize.searchParams.set("redirect_uri", callback.toString());
  authorize.searchParams.set("state", state);

  const response = NextResponse.redirect(authorize);
  response.cookies.set(adminAuthCookies.state, state, adminCookieOptions(10 * 60));
  return response;
}
