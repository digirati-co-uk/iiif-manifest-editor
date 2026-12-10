import { getCloudflareContext } from "@opennextjs/cloudflare";
import { createHash, timingSafeEqual } from "node:crypto";

export const SESSION_COOKIE = "__Host-me-release-operator";
const SESSION_SECONDS = 30 * 60;
const PASSWORD_ITERATIONS = 100_000;
const encoder = new TextEncoder();

export function approvalConfig() {
  try {
    const env = getCloudflareContext().env;
    const verifier = /^pbkdf2-sha256-v1\$([a-f0-9]{32})\$([a-f0-9]{64})$/.exec(
      env.RELEASE_APPROVAL_PASSWORD_HASH ?? ""
    );
    const key = env.RELEASE_APPROVAL_SESSION_KEY ?? "";
    if (env.RELEASE_APPROVALS_DB && verifier && /^[a-f0-9]{64}$/.test(key)) {
      return { db: env.RELEASE_APPROVALS_DB, verifier, key, url: env.URL };
    }
  } catch {
    // The Worker bindings may be absent on shared previews.
  }
  return null;
}

export function sameOrigin(request: Request, url: string | undefined) {
  const target = new URL(request.url);
  const origin = request.headers.get("origin");
  if (
    process.env.NODE_ENV === "development" &&
    target.protocol === "http:" &&
    (target.hostname === "localhost" || target.hostname === "127.0.0.1")
  ) {
    return origin === target.origin;
  }
  return !!url && origin === new URL(url).origin;
}

export async function takeLoginAttempt(db: D1Database, client: string) {
  // Per client first, so a single caller cannot use up the shared allowance.
  const hash = createHash("sha256").update(client).digest("hex");
  return (await countAttempt(db, hash, 10)) && countAttempt(db, "all", 100);
}

async function countAttempt(db: D1Database, client: string, limit: number) {
  const window = Math.floor(Date.now() / (5 * 60_000));
  const result = await db
    .prepare(`
    INSERT INTO release_approval_login_limit (client, window, attempts) VALUES (?, ?, 1)
    ON CONFLICT (client) DO UPDATE SET
        attempts = CASE WHEN window = excluded.window THEN attempts + 1 ELSE 1 END,
        window = excluded.window
    WHERE window <> excluded.window OR attempts < ?
  `)
    .bind(client, window, limit)
    .run();
  return result.meta.changes === 1;
}

export async function verifyPassword(password: string, verifier: RegExpExecArray) {
  if (!password) return false;
  const material = await crypto.subtle.importKey("raw", encoder.encode(password), "PBKDF2", false, ["deriveBits"]);
  const digest = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: Buffer.from(verifier[1]!, "hex"),
      iterations: PASSWORD_ITERATIONS,
    },
    material,
    256
  );
  return timingSafeEqual(Buffer.from(digest), Buffer.from(verifier[2]!, "hex"));
}

function sessionKey(key: string) {
  return crypto.subtle.importKey("raw", Buffer.from(key, "hex"), { name: "HMAC", hash: "SHA-256" }, false, [
    "sign",
    "verify",
  ]);
}

export async function sessionCookie(key: string) {
  const expires = Math.floor(Date.now() / 1000) + SESSION_SECONDS;
  const csrf = Buffer.from(crypto.getRandomValues(new Uint8Array(32))).toString("hex");
  const payload = `${expires}.${csrf}`;
  const signature = await crypto.subtle.sign("HMAC", await sessionKey(key), encoder.encode(payload));
  return cookie(`${payload}.${Buffer.from(signature).toString("hex")}`, SESSION_SECONDS);
}

export async function sessionCsrf(token: string | undefined, key: string) {
  const match = /^(\d{1,12})\.([a-f0-9]{64})\.([a-f0-9]{64})$/.exec(token ?? "");
  if (!match || Number(match[1]) <= Math.floor(Date.now() / 1000)) return null;
  const valid = await crypto.subtle.verify(
    "HMAC",
    await sessionKey(key),
    Buffer.from(match[3]!, "hex"),
    encoder.encode(`${match[1]}.${match[2]}`)
  );
  return valid ? match[2]! : null;
}

export function cookie(value: string, maxAge: number) {
  return `${SESSION_COOKIE}=${value}; Path=/; Max-Age=${maxAge}; HttpOnly; Secure; SameSite=Strict`;
}
