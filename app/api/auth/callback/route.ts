import { env } from "cloudflare:workers";
import {
  OAUTH_COOKIE,
  type OAuthStatePayload,
  createAdminSessionCookie,
  isAllowedTeacherEmail,
  isSecureRequest,
  parseCookies,
  safeReturnPath,
  serializeCookie,
  verifyPayload,
} from "../../../admin-auth";

export const dynamic = "force-dynamic";

function redirectWithClear(target: URL, req: Request, extraCookie?: string): Response {
  const headers = new Headers({
    Location: target.toString(),
    "Cache-Control": "private, no-store",
  });
  headers.append(
    "Set-Cookie",
    serializeCookie(OAUTH_COOKIE, "", {
      maxAge: 0,
      path: "/api/auth",
      secure: isSecureRequest(req),
    }),
  );
  if (extraCookie) headers.append("Set-Cookie", extraCookie);
  return new Response(null, { status: 302, headers });
}

export async function GET(req: Request) {
  const url = new URL(req.url);
  const fail = (reason: string) =>
    redirectWithClear(new URL(`/?panel=1&auth_error=${encodeURIComponent(reason)}`, url.origin), req);

  if (!env.GOOGLE_CLIENT_ID || !env.GOOGLE_CLIENT_SECRET || !env.SESSION_SECRET || !env.TEACHER_EMAIL) {
    return fail("config");
  }

  if (url.searchParams.get("error")) return fail("canceled");
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state");
  if (!code || !state) return fail("failed");

  const cookies = parseCookies(req.headers.get("cookie"));
  const saved = await verifyPayload<OAuthStatePayload>(cookies[OAUTH_COOKIE], env.SESSION_SECRET);
  if (!saved || saved.state !== state) return fail("failed");

  const redirectUri = new URL("/api/auth/callback", url.origin).toString();
  const tokenRes = await fetch("https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: env.GOOGLE_CLIENT_ID,
      client_secret: env.GOOGLE_CLIENT_SECRET,
      redirect_uri: redirectUri,
      grant_type: "authorization_code",
      code_verifier: saved.verifier,
    }),
  });
  if (!tokenRes.ok) return fail("failed");

  const tokenData = (await tokenRes.json().catch(() => null)) as { access_token?: string } | null;
  if (!tokenData?.access_token) return fail("failed");

  const userRes = await fetch("https://openidconnect.googleapis.com/v1/userinfo", {
    headers: { Authorization: `Bearer ${tokenData.access_token}` },
  });
  if (!userRes.ok) return fail("failed");

  const profile = (await userRes.json().catch(() => null)) as {
    sub?: string;
    email?: string;
    email_verified?: boolean;
    name?: string;
  } | null;

  if (!profile?.sub || !profile.email || profile.email_verified !== true) {
    return fail("failed");
  }

  if (!isAllowedTeacherEmail(profile.email)) {
    return fail("unauthorized");
  }

  const sessionCookie = await createAdminSessionCookie(
    {
      sub: profile.sub,
      email: profile.email,
      displayName: profile.name || profile.email,
    },
    req,
  );

  const destination = new URL(safeReturnPath(saved.returnTo, "/?panel=1"), url.origin);
  return redirectWithClear(destination, req, sessionCookie);
}
