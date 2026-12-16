import { ADMIN_COOKIE, isSecureRequest, safeReturnPath, serializeCookie } from "../../../admin-auth";

export const dynamic = "force-dynamic";

function logoutResponse(req: Request): Response {
  const url = new URL(req.url);
  const returnTo = safeReturnPath(url.searchParams.get("return_to"), "/");
  const headers = new Headers({
    Location: new URL(returnTo, url.origin).toString(),
    "Cache-Control": "private, no-store",
  });
  headers.append(
    "Set-Cookie",
    serializeCookie(ADMIN_COOKIE, "", {
      maxAge: 0,
      path: "/",
      secure: isSecureRequest(req),
    }),
  );
  return new Response(null, { status: 302, headers });
}

export function GET(req: Request) {
  return logoutResponse(req);
}

export function POST(req: Request) {
  return logoutResponse(req);
}
