// @vitest-environment node
import { createHash, pbkdf2Sync } from "node:crypto";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { NextRequest } from "next/server";
import { afterAll, afterEach, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { getPlatformProxy } from "wrangler";
import { POST as approve } from "../src/app/api/admin/editor-releases/approve/route";
import { POST as login } from "../src/app/api/admin/editor-releases/login/route";
import { POST as logout } from "../src/app/api/admin/editor-releases/logout/route";
import { POST as revoke } from "../src/app/api/admin/editor-releases/revoke/route";
import { GET as feed } from "../src/app/api/editor/approvals/feed/route";
import { SESSION_COOKIE } from "../src/utilties/release-approvals/auth";
import { baseline, cdnDirectory, portalDescriptor } from "../src/utilties/release-approvals/descriptor";
import { getSandboxRelease, loadAdminState } from "../src/utilties/release-approvals/server";

let env: CloudflareEnv;
let currentCookie: string | undefined;
vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: () => ({ env }) }));
vi.mock("next/headers", () => ({
  cookies: async () => ({
    get: () => (currentCookie ? { value: currentCookie.split("=")[1] } : undefined),
  }),
}));

const origin = "https://editor.example.test";
const password = "unit-test-password";
const salt = Buffer.alloc(16, 9);
const key = "bd".repeat(32);
const verifier = `pbkdf2-sha256-v1$${salt.toString("hex")}$${pbkdf2Sync(password, salt, 100_000, 32, "sha256").toString("hex")}`;
const version = "2.3.0";
const published230 = {
  version,
  buildId: "ed375e52675755e7eaf21479f9c7017c",
  runtimeApiVersion: 2,
  reactMajor: 19,
  dependencies: { react: "19.2.8", reconciler: "0.33.0", i18n: "2.3.0" },
  script: {
    url: cdnDirectory(version) + "runtime.js",
    integrity: "sha384-qS/eRcTXxGT6Pqi8qqr2YzVLyhQCx9GAlaLm9S/8FFvnCNNBQTH7IFVU90I9AXK/",
  },
  stylesheet: {
    url: cdnDirectory(version) + "runtime.css",
    integrity: "sha384-EcLM7e62/9rg5LLhV11X2z/HkmP4uWlHB1YYH97tZg60VUSRAHnJq3z7WDIs5pvn",
  },
};
const script = "compiled js";
const css = "compiled css";
const sri = (body: string) => `sha384-${createHash("sha384").update(body).digest("base64")}`;
const testRelease = {
  ...published230,
  script: { ...published230.script, integrity: sri(script) },
  stylesheet: { ...published230.stylesheet, integrity: sri(css) },
};
const fingerprint = portalDescriptor(testRelease).fingerprint;

let platform: Awaited<ReturnType<typeof getPlatformProxy<CloudflareEnv>>>;
let db: D1Database;

beforeAll(async () => {
  platform = await getPlatformProxy<CloudflareEnv>({
    configPath: fileURLToPath(new URL("../wrangler.toml", import.meta.url)),
    environment: "development",
    persist: false,
  });
  db = platform.env.RELEASE_APPROVALS_DB!;
  const schema = readFileSync(new URL("../migrations/0001_release_approvals.sql", import.meta.url), "utf8");
  await db.batch(
    schema
      .trim()
      .replace(/;$/, "")
      .split(";")
      .map((sql) => db.prepare(sql))
  );
});
afterAll(async () => {
  await platform?.dispose();
});
beforeEach(async () => {
  env = { ...platform.env, URL: origin, RELEASE_APPROVAL_PASSWORD_HASH: verifier, RELEASE_APPROVAL_SESSION_KEY: key };
  currentCookie = undefined;
  await db.batch([
    db.prepare("DELETE FROM release_approval_login_limit"),
    db.prepare("DELETE FROM release_approval_events"),
  ]);
});
afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

function post(form: Record<string, string>, requestOrigin = origin) {
  const headers = new Headers({ Origin: requestOrigin });
  if (currentCookie) headers.set("Cookie", currentCookie);
  return new NextRequest(origin, { method: "POST", headers, body: new URLSearchParams(form) });
}

async function signIn() {
  const response = await login(post({ password }));
  expect(response.status).toBe(303);
  const setCookie = response.headers.get("set-cookie");
  expect(setCookie).toMatch(/; Max-Age=1800; HttpOnly; Secure; SameSite=Strict$/);
  currentCookie = setCookie!.split(";")[0];
  return currentCookie!.split(".")[1]!;
}

function readFeed(etag?: string, query = "?deploymentId=leeds") {
  return feed(
    new Request(`${origin}/api/editor/approvals/feed${query}`, { headers: etag ? { "If-None-Match": etag } : {} })
  );
}

function getNotice(response: Response) {
  expect(response.status).toBe(303);
  expect(response.headers.get("cache-control")).toBe("no-store");
  return new URL(response.headers.get("location")!, origin).searchParams.get("notice");
}

function approvalForm(csrf: string, expectedRevision = "0", selectedFingerprint = fingerprint) {
  return {
    csrf,
    version,
    expectedRevision,
    fingerprint: selectedFingerprint,
    testedManifestEditor: "on",
    testedExhibitionEditor: "on",
    reviewedBy: " Alex Reviewer ",
    notes: "Checked both editors.\r\nNo problems.",
  };
}

function upstream({
  descriptor = testRelease,
  js = script,
  registry = true,
  scriptStatus = 200,
}: { descriptor?: typeof testRelease; js?: string; registry?: boolean; scriptStatus?: number } = {}) {
  const fetcher = vi.fn(async (url: string, init?: RequestInit) => {
    // Node accepts this and the Workers runtime throws, so mimic production.
    if (init?.redirect === "error") throw new TypeError("Invalid redirect value");
    if (url.startsWith("https://registry.npmjs.org/")) {
      return Response.json({ name: "manifest-editor", versions: registry ? { [version]: {} } : {} });
    }
    if (url === cdnDirectory(version) + "release.json") return Response.json(descriptor);
    if (url === testRelease.script.url) return new Response(js, { status: scriptStatus });
    if (url === testRelease.stylesheet.url) return new Response(css);
    return new Response(null, { status: 404 });
  });
  vi.stubGlobal("fetch", fetcher);
  return fetcher;
}

describe("release approvals", () => {
  it("matches the portal's .NET fingerprints for bundled 2.2.1 and CDN 2.3.0", () => {
    expect(baseline.fingerprint).toBe("3CD90A50A276CAB612B71467B553787B4A9852CE5D275155F22E8529F8A48B32");
    expect(portalDescriptor(published230).fingerprint).toBe(
      "07E6F803D71463C104BE168629DAECFC704856E64369C29A1CF608188788185E"
    );
  });

  it("fails closed without bindings and rejects malformed deployment IDs", async () => {
    env.RELEASE_APPROVALS_DB = undefined;
    expect(await loadAdminState()).toEqual({ kind: "unconfigured" });
    expect(await getSandboxRelease(version)).toBeNull();
    expect(getNotice(await login(post({ password })))).toBe("unavailable");
    expect((await readFeed()).status).toBe(503);
    expect((await readFeed(undefined, "?deploymentId=Not%20Valid")).status).toBe(400);
  });

  it("guards direct routes, private reads and logout with session, origin and CSRF", async () => {
    const fetcher = upstream();
    expect(await loadAdminState()).toEqual({ kind: "signed-out" });
    expect(await getSandboxRelease(version)).toBeNull();
    expect(getNotice(await approve(post(approvalForm("bad"))))).toBe("session-expired");
    expect(getNotice(await revoke(post({ version })))).toBe("session-expired");
    expect(getNotice(await login(post({ password }, "https://evil.test")))).toBe("invalid-login");
    const csrf = await signIn();
    expect(getNotice(await approve(post(approvalForm(csrf), "https://evil.test")))).toBe("validation-failed");
    expect(getNotice(await revoke(post({ csrf, version }, "null")))).toBe("validation-failed");
    expect(getNotice(await approve(post(approvalForm("bad"))))).toBe("validation-failed");
    expect(getNotice(await logout(post({})))).toBe("validation-failed");
    expect(fetcher).not.toHaveBeenCalled();
    const reply = await logout(post({ csrf }));
    expect(getNotice(reply)).toBe("signed-out");
    expect(reply.headers.get("set-cookie")).toContain(`${SESSION_COOKIE}=; Path=/; Max-Age=0`);
  });

  it("rate-limits before PBKDF2 and resets the window", async () => {
    const now = vi.spyOn(Date, "now").mockReturnValue(1_800_000_000_000);
    const derive = vi.spyOn(crypto.subtle, "deriveBits");
    const notices = await Promise.all(
      Array.from({ length: 11 }, async () => getNotice(await login(post({ password: "wrong" }))))
    );
    expect(notices.filter((notice) => notice === "invalid-login")).toHaveLength(10);
    expect(notices.filter((notice) => notice === "rate-limited")).toHaveLength(1);
    expect(getNotice(await login(post({ password })))).toBe("rate-limited");
    expect(derive).toHaveBeenCalledTimes(10);
    now.mockReturnValue(1_800_000_300_000);
    await signIn();
    expect(derive).toHaveBeenCalledTimes(11);
  });

  it("limits each client separately, so one caller cannot lock the operator out", async () => {
    const attempt = (ip: string, value: string) => {
      const request = post({ password: value });
      request.headers.set("cf-connecting-ip", ip);
      return login(request);
    };
    for (let i = 0; i < 11; i++) await attempt("203.0.113.1", "wrong");
    expect(getNotice(await attempt("203.0.113.1", password))).toBe("rate-limited");
    expect(getNotice(await attempt("203.0.113.2", password))).toBeNull();
  });

  it("expires sessions and invalidates them on signing-key rotation", async () => {
    const now = vi.spyOn(Date, "now").mockReturnValue(1_800_000_000_000);
    const csrf = await signIn();
    env.RELEASE_APPROVAL_SESSION_KEY = "ab".repeat(32);
    expect(await loadAdminState()).toEqual({ kind: "signed-out" });
    env.RELEASE_APPROVAL_SESSION_KEY = key;
    now.mockReturnValue(1_800_001_800_000);
    expect(getNotice(await approve(post(approvalForm(csrf))))).toBe("session-expired");
    expect(await getSandboxRelease(version)).toBeNull();
  });

  it("discovers a published runtime without downloading its assets", async () => {
    const fetcher = upstream();
    await signIn();
    const state = await loadAdminState();
    expect(state).toMatchObject({
      kind: "signed-in",
      releases: [
        { version, fingerprint, status: "available", canApprove: true, canTest: true },
        { version: "2.2.1", status: "approved", canRevoke: false },
      ],
    });
    expect(fetcher.mock.calls.some(([url]) => url.endsWith("runtime.js") || url.endsWith("runtime.css"))).toBe(false);
    expect(await getSandboxRelease(version)).toEqual(testRelease);
  });

  it("keeps catalogue-only candidates unavailable and requires exact published URLs and both confirmations", async () => {
    const csrf = await signIn();
    const fetcher = upstream({
      descriptor: { ...testRelease, script: { ...testRelease.script, url: origin + "/runtime.js" } },
    });
    expect(getNotice(await approve(post({ ...approvalForm(csrf), testedExhibitionEditor: "" })))).toBe(
      "validation-failed"
    );
    expect(fetcher).not.toHaveBeenCalled();
    expect(getNotice(await approve(post(approvalForm(csrf))))).toBe("validation-failed");
    expect(fetcher.mock.calls.some(([url]) => url.endsWith("runtime.js"))).toBe(false);

    const fetchWithCatalogue = upstream({ registry: false });
    fetchWithCatalogue.mockImplementationOnce(async (url) => {
      expect(url).toBe(origin + "/remote-editor/catalog.json");
      return Response.json({ latest: version, releases: [testRelease] });
    });
    expect(await loadAdminState()).toMatchObject({
      kind: "signed-in",
      releases: [{ version, status: "unavailable", canApprove: false, canTest: false }, { version: "2.2.1" }],
    });
  });

  it("requires a reviewer name, allows empty notes and omits an unasked deployment ID", async () => {
    upstream();
    const csrf = await signIn();
    expect(getNotice(await approve(post({ ...approvalForm(csrf), reviewedBy: "  " })))).toBe("validation-failed");
    expect(getNotice(await approve(post({ ...approvalForm(csrf), notes: "x".repeat(1001) })))).toBe(
      "validation-failed"
    );
    expect(getNotice(await approve(post({ ...approvalForm(csrf), notes: "" })))).toBe("approved");
    const snapshot = (await (await readFeed(undefined, "")).json()) as { releases: object[] };
    expect(snapshot).not.toHaveProperty("deploymentId");
    expect(snapshot.releases[1]).toMatchObject({
      reviewedBy: "Alex Reviewer",
      notes: "Manifest Editor release approval",
    });
  });

  it("rejects changed and oversized asset bytes without recording an approval", async () => {
    const csrf = await signIn();
    upstream({ js: "replaced js" });
    expect(getNotice(await approve(post(approvalForm(csrf))))).toBe("validation-failed");
    upstream({ js: "x".repeat(16 * 1024 * 1024 + 1) });
    expect(getNotice(await approve(post(approvalForm(csrf))))).toBe("validation-failed");
    expect(await db.prepare("SELECT * FROM release_approval_events").first()).toBeNull();
  });

  it("records one atomic audit event per concurrent transition and updates the public ETag", async () => {
    upstream();
    const before = await readFeed();
    const firstTag = before.headers.get("etag")!;
    expect(firstTag).toMatch(/^"[A-F0-9]{64}"$/);
    expect((await readFeed(firstTag)).status).toBe(304);

    const csrf = await signIn();
    const approvals = await Promise.all([approve(post(approvalForm(csrf))), approve(post(approvalForm(csrf)))]);
    expect(approvals.map(getNotice).sort()).toEqual(["approved", "conflict"]);
    const after = await readFeed(firstTag);
    expect(after.status).toBe(200);
    expect(after.headers.get("cache-control")).toBe("public, max-age=60");
    const tag = after.headers.get("etag")!;
    expect(tag).not.toBe(firstTag);
    const snapshot = await after.json();
    expect(snapshot).toMatchObject({
      deploymentId: "leeds",
      revision: tag.slice(1, -1),
      discovery: {},
      releases: [
        { version: "2.2.1", delivery: "bundled", status: "approved" },
        {
          version,
          fingerprint,
          status: "approved",
          manifestPresetVerified: true,
          exhibitionPresetVerified: true,
          verifiedProfiles: [{ id: "default", revision: "1" }],
          reviewedBy: "Alex Reviewer",
          notes: "Checked both editors.\nNo problems.",
        },
      ],
    });
    expect((await readFeed(`"old", W/${tag}`)).status).toBe(304);

    const form = { csrf, version, expectedRevision: "1", confirm: "on" };
    const revocations = await Promise.all([revoke(post(form)), revoke(post(form))]);
    expect(revocations.map(getNotice).sort()).toEqual(["conflict", "revoked"]);
    const revokedFeed = await readFeed(tag);
    expect(revokedFeed.headers.get("etag")).toBe(firstTag);
    expect(await revokedFeed.json()).toHaveProperty("releases", [baseline]);
    expect(getNotice(await approve(post(approvalForm(csrf, "2"))))).toBe("approved");
    const audit = await db
      .prepare("SELECT revision, approved, actor FROM release_approval_events ORDER BY revision")
      .all();
    expect(audit.results).toEqual([
      { revision: 1, approved: 1, actor: "Alex Reviewer" },
      { revision: 2, approved: 0, actor: "Shared release operator" },
      { revision: 3, approved: 1, actor: "Alex Reviewer" },
    ]);
  });

  it("withdraws drifted or missing artifacts and returns 503 for transient source failures", async () => {
    upstream();
    const csrf = await signIn();
    expect(getNotice(await approve(post(approvalForm(csrf))))).toBe("approved");
    // Past the reuse window for a verified asset check.
    vi.spyOn(Date, "now").mockReturnValue(Date.now() + 11 * 60_000);
    upstream({ js: "changed" });
    expect(await (await readFeed()).json()).toHaveProperty("releases", [baseline]);
    upstream({ scriptStatus: 503 });
    expect((await readFeed()).status).toBe(503);
    upstream({ registry: false });
    expect(await loadAdminState()).toMatchObject({
      kind: "signed-in",
      releases: [{ version, status: "unavailable", canRevoke: true }, { version: "2.2.1" }],
    });
    expect(await (await readFeed()).json()).toHaveProperty("releases", [baseline]);
    expect(getNotice(await revoke(post({ csrf, version, expectedRevision: "1", confirm: "on" })))).toBe("revoked");
    const descriptor = { ...testRelease, buildId: "e".repeat(32) };
    upstream({ descriptor });
    expect(getNotice(await approve(post(approvalForm(csrf, "2", portalDescriptor(descriptor).fingerprint))))).toBe(
      "validation-failed"
    );
  });
});
