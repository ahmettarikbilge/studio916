import { env } from "cloudflare:workers";
import {
  OAUTH_COOKIE,
  OAUTH_TTL_SECONDS,
  type OAuthStatePayload,
  isSecureRequest,
  pkceChallenge,
  randomBase64Url,
  safeReturnPath,
  serializeCookie,
  signPayload,
} from "../../../admin-auth";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const url = new URL(req.url);
  const returnTo = safeReturnPath(url.searchParams.get("return_to"), "/?panel=1");

  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.SESSION_SECRET || !env.TEACHER_EMAIL) {
    return Response.redirect(new URL("/?panel=1&auth_error=config", url.origin), 302);
  }

  const state = randomBase64Url(24);
  const verifier = randomBase64Url(48);
  const challenge = await pkceChallenge(verifier);

  const payload: OAuthStatePayload = {
    state,
    verifier,
    returnTo,
    exp: Date.now() + OAUTH_TTL_SECONDS * 1000,
  };

  const stateToken = await signPayload(payload, env.SESSION_SECRET);
  const redirectUri = new URL("/api/auth/callback", url.origin).toString();

  const authUrl = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  authUrl.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
  authUrl.searchParams.set("redirect_uri", redirectUri);
  authUrl.searchParams.set("response_type", "code");
  authUrl.searchParams.set("scope", "openid email profile");
  authUrl.searchParams.set("state", state);
  authUrl.searchParams.set("code_challenge", challenge);
  authUrl.searchParams.set("code_challenge_method", "S256");
  authUrl.searchParams.set("prompt", "select_account");

  const headers = new Headers({
    Location: authUrl.toString(),
    "Cache-Control": "private, no-store",
  });
  headers.append(
    "Set-Cookie",
    serializeCookie(OAUTH_COOKIE, stateToken, {
      maxAge: OAUTH_TTL_SECONDS,
      path: "/api/auth",
      secure: isSecureRequest(req),
    }),
  );

  return new Response(null, { status: 302, headers });
}
