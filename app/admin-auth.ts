import { env } from "cloudflare:workers";

export type AdminUser = {
  sub: string;
  email: string;
  displayName: string;
};

export type OAuthStatePayload = {
  state: string;
  verifier: string;
  returnTo: string;
  exp: number;
};

type SessionPayload = AdminUser & {
  exp: number;
};

export const ADMIN_COOKIE = "studio916_admin";
export const OAUTH_COOKIE = "studio916_oauth";
export const SESSION_TTL_SECONDS = 60 * 60 * 24 * 7; // 7 days
export const OAUTH_TTL_SECONDS = 60 * 10; // 10 minutes

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64Url(bytes: Uint8Array): string {
  let binary = "";
  for (let i = 0; i < bytes.length; i++) binary += String.fromCharCode(bytes[i]);
  return btoa(binary).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

function fromBase64Url(value: string): Uint8Array<ArrayBuffer> | null {
  try {
    const padded = value.replace(/-/g, "+").replace(/_/g, "/") + "=".repeat((4 - (value.length % 4)) % 4);
    const binary = atob(padded);
    const bytes = new Uint8Array(new ArrayBuffer(binary.length));
    for (let i = 0; i < binary.length; i++) bytes[i] = binary.charCodeAt(i);
    return bytes;
  } catch {
    return null;
  }
}

export function randomBase64Url(byteLength = 32): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(byteLength)));
}

export async function pkceChallenge(verifier: string): Promise<string> {
  const hash = await crypto.subtle.digest("SHA-256", encoder.encode(verifier));
  return toBase64Url(new Uint8Array(hash));
}

async function hmacKey(secret: string): Promise<CryptoKey> {
  return crypto.subtle.importKey(
    "raw",
    encoder.encode(secret),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign", "verify"],
  );
}

export async function signPayload(payload: object, secret: string): Promise<string> {
  const data = toBase64Url(encoder.encode(JSON.stringify(payload)));
  const key = await hmacKey(secret);
  const sig = await crypto.subtle.sign("HMAC", key, encoder.encode(data));
  return `${data}.${toBase64Url(new Uint8Array(sig))}`;
}

export async function verifyPayload<T extends { exp?: number }>(
  token: string | undefined,
  secret: string | undefined,
): Promise<T | null> {
  if (!token || !secret) return null;
  const dot = token.indexOf(".");
  if (dot <= 0 || dot !== token.lastIndexOf(".")) return null;
  const data = token.slice(0, dot);
  const sigBytes = fromBase64Url(token.slice(dot + 1));
  if (!sigBytes) return null;

  const key = await hmacKey(secret);
  const valid = await crypto.subtle.verify("HMAC", key, sigBytes, encoder.encode(data));
  if (!valid) return null;

  const jsonBytes = fromBase64Url(data);
  if (!jsonBytes) return null;
  try {
    const parsed = JSON.parse(decoder.decode(jsonBytes)) as T;
    if (typeof parsed.exp === "number" && Date.now() > parsed.exp) return null;
    return parsed;
  } catch {
    return null;
  }
}

export function parseCookies(header: string | null): Record<string, string> {
  const out: Record<string, string> = {};
  if (!header) return out;
  for (const part of header.split(";")) {
    const eq = part.indexOf("=");
    if (eq <= 0) continue;
    const key = part.slice(0, eq).trim();
    const val = part.slice(eq + 1).trim();
    if (key) out[key] = val;
  }
  return out;
}

export function isSecureRequest(req: Request): boolean {
  const url = new URL(req.url);
  if (url.protocol === "https:") return true;
  return req.headers.get("x-forwarded-proto") === "https";
}

export function serializeCookie(
  name: string,
  value: string,
  opts: { maxAge: number; path?: string; secure: boolean },
): string {
  const parts = [
    `${name}=${value}`,
    `Path=${opts.path ?? "/"}`,
    `Max-Age=${opts.maxAge}`,
    "HttpOnly",
    "SameSite=Lax",
  ];
  if (opts.secure) parts.push("Secure");
  return parts.join("; ");
}

export function isAllowedTeacherEmail(email: string): boolean {
  const configured = env.TEACHER_EMAIL || "";
  const allowed = configured
    .split(",")
    .map((item) => item.trim().toLowerCase())
    .filter(Boolean);
  return allowed.includes(email.trim().toLowerCase());
}

export function safeReturnPath(value: string | null | undefined, fallback = "/"): string {
  if (!value || !value.startsWith("/") || value.startsWith("//")) return fallback;
  try {
    const url = new URL(value, "https://app.local");
    if (url.origin !== "https://app.local") return fallback;
    if (url.pathname.startsWith("/api/auth")) return fallback;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return fallback;
  }
}

export async function createAdminSessionCookie(user: AdminUser, req: Request): Promise<string> {
  if (!env.SESSION_SECRET) throw new Error("SESSION_SECRET is not configured.");
  const payload: SessionPayload = {
    ...user,
    exp: Date.now() + SESSION_TTL_SECONDS * 1000,
  };
  const token = await signPayload(payload, env.SESSION_SECRET);
  return serializeCookie(ADMIN_COOKIE, token, {
    maxAge: SESSION_TTL_SECONDS,
    path: "/",
    secure: isSecureRequest(req),
  });
}

export async function getAdminUser(req: Request): Promise<AdminUser | null> {
  if (!env.SESSION_SECRET || !env.TEACHER_EMAIL) return null;
  const cookies = parseCookies(req.headers.get("cookie"));
  const payload = await verifyPayload<SessionPayload>(cookies[ADMIN_COOKIE], env.SESSION_SECRET);
  if (!payload || !payload.sub || !payload.email) return null;
  if (!isAllowedTeacherEmail(payload.email)) return null;
  return {
    sub: payload.sub,
    email: payload.email,
    displayName: payload.displayName || payload.email,
  };
}

export function adminSignInPath(returnTo = "/?panel=1"): string {
  return `/api/auth/login?return_to=${encodeURIComponent(safeReturnPath(returnTo, "/?panel=1"))}`;
}

export function adminSignOutPath(returnTo = "/"): string {
  return `/api/auth/logout?return_to=${encodeURIComponent(safeReturnPath(returnTo, "/"))}`;
}
