import { cookies } from "next/headers";
import type { NextRequest } from "next/server";
import { isExactVersion, type RemoteRelease } from "../../../../../packages/manifest-editor/src/remote/releases";
import {
  approvalConfig,
  cookie,
  sameOrigin,
  SESSION_COOKIE,
  sessionCookie,
  sessionCsrf,
  takeLoginAttempt,
  verifyPassword,
} from "./auth";
import { boundedBody } from "./body";
import { ADMIN_PATH, type AdminState, type Notice, type ReleaseRow } from "./contract";
import { baseline, baselineVersion, portalApproval, portalDescriptor, publishedDescriptor, sha256 } from "./descriptor";
import { catalogReleases, discover, npmDescriptor, npmVersions, stableVersion, verifyAssets } from "./discovery";
import { approve, decision, decisions, revoke } from "./store";

export async function loadAdminState(): Promise<AdminState> {
  const config = approvalConfig();
  if (!config) return { kind: "unconfigured" };
  try {
    const csrfToken = await sessionCsrf((await cookies()).get(SESSION_COOKIE)?.value, config.key);
    if (!csrfToken) return { kind: "signed-out" };
    const stored = new Map((await decisions(config.db)).map((item) => [item.version, item]));
    const { candidates, failed } = await discover(config.url, [baselineVersion, ...stored.keys()]);
    const releases = candidates.map(({ version, release, listed, reason }): ReleaseRow => {
      if (version === baselineVersion) {
        return {
          version,
          status: "approved",
          reason: null,
          revision: 0,
          fingerprint: baseline.fingerprint,
          buildId: baseline.buildId,
          runtimeApiVersion: baseline.runtimeApiVersion,
          reactMajor: baseline.reactMajor,
          reviewedAt: baseline.reviewedAt,
          reviewedBy: null,
          notes: null,
          revoked: false,
          canApprove: false,
          canRevoke: false,
          canTest: false,
        };
      }
      const saved = stored.get(version);
      const fingerprint = release ? portalDescriptor(release).fingerprint : null;
      if (fingerprint && saved && fingerprint !== saved.fingerprint) {
        reason = "The published descriptor changed. Publish a new exact version before approving this build.";
      }
      const active = saved?.approved === 1;
      const descriptor = release ?? (saved && publishedDescriptor(JSON.parse(saved.descriptor), version)) ?? listed;
      const available = !!release && !reason;
      return {
        version,
        status: available ? (active ? "approved" : "available") : "unavailable",
        reason,
        revision: saved?.revision ?? 0,
        fingerprint,
        buildId: descriptor?.buildId ?? null,
        runtimeApiVersion: descriptor?.runtimeApiVersion ?? null,
        reactMajor: descriptor?.reactMajor ?? null,
        reviewedAt: saved?.reviewed_at ?? null,
        reviewedBy: active ? saved.actor : null,
        notes: active ? saved.notes || null : null,
        revoked: saved?.approved === 0,
        canApprove: available && !active,
        canRevoke: active,
        canTest: available && release.runtimeApiVersion === 2,
      };
    });
    return {
      kind: "signed-in",
      csrfToken,
      releases,
      discoveryError: failed ? "Some release sources could not be checked." : null,
    };
  } catch {
    return { kind: "unconfigured" };
  }
}

export async function getSandboxRelease(version: string): Promise<RemoteRelease | null> {
  const config = approvalConfig();
  if (!config || !isExactVersion(version)) return null;
  try {
    if (!(await sessionCsrf((await cookies()).get(SESSION_COOKIE)?.value, config.key))) return null;
    const signal = AbortSignal.timeout(8_000);
    if (!(await npmVersions(signal)).has(version)) return null;
    if (!stableVersion.test(version) && !(await catalogReleases(config.url)).some((item) => item.version === version))
      return null;
    const { release } = await npmDescriptor(version, signal);
    if (!release) return null;
    if (version === baselineVersion) {
      return portalDescriptor(release, "bundled").fingerprint === baseline.fingerprint ? release : null;
    }
    const saved = await decision(config.db, version);
    return !saved || saved.fingerprint === portalDescriptor(release).fingerprint ? release : null;
  } catch {
    return null;
  }
}

function redirect(notice?: Notice, version?: string, setCookie?: string) {
  const params = new URLSearchParams();
  if (notice) params.set("notice", notice);
  if (version) params.set("version", version);
  const headers = new Headers({
    Location: params.size ? `${ADMIN_PATH}?${params}` : ADMIN_PATH,
    "Cache-Control": "no-store",
  });
  if (setCookie) headers.set("Set-Cookie", setCookie);
  return new Response(null, { status: 303, headers });
}

export async function handleAction(request: NextRequest, action: "login" | "logout" | "approve" | "revoke") {
  const config = approvalConfig();
  if (!config) return redirect("unavailable");
  try {
    if (!sameOrigin(request, config.url) || request.method !== "POST") {
      return redirect(action === "login" ? "invalid-login" : "validation-failed");
    }
    let csrf: string | null = null;
    if (action !== "login") {
      csrf = await sessionCsrf(request.cookies.get(SESSION_COOKIE)?.value, config.key);
      if (!csrf) return redirect("session-expired");
    }

    if (request.headers.get("content-type")?.split(";")[0] !== "application/x-www-form-urlencoded") {
      return redirect(action === "login" ? "invalid-login" : "validation-failed");
    }
    const form = new URLSearchParams((await boundedBody(request, 16 * 1024)).toString("utf8"));
    if (action === "login") {
      if (!(await takeLoginAttempt(config.db, request.headers.get("cf-connecting-ip") ?? "local")))
        return redirect("rate-limited");
      if (!(await verifyPassword(form.get("password") ?? "", config.verifier))) return redirect("invalid-login");
      return redirect(undefined, undefined, await sessionCookie(config.key));
    }

    if (form.get("csrf") !== csrf) return redirect("validation-failed");
    if (action === "logout") return redirect("signed-out", undefined, cookie("", 0));

    const version = form.get("version") ?? "";
    const revision = form.get("expectedRevision") ?? "";
    const expected = Number(revision);
    if (
      !isExactVersion(version) ||
      version === baselineVersion ||
      !/^\d+$/.test(revision) ||
      !Number.isSafeInteger(expected) ||
      expected >= Number.MAX_SAFE_INTEGER
    ) {
      return redirect("validation-failed");
    }
    if (action === "revoke") {
      if (form.get("confirm") !== "on") return redirect("validation-failed", version);
      return redirect((await revoke(config.db, version, expected)) ? "revoked" : "conflict", version);
    }
    const fingerprint = form.get("fingerprint");
    if (
      !fingerprint ||
      !/^[A-F0-9]{64}$/.test(fingerprint) ||
      form.get("testedManifestEditor") !== "on" ||
      form.get("testedExhibitionEditor") !== "on"
    ) {
      return redirect("validation-failed", version);
    }
    // Both are published in the feed. Browsers send textarea newlines as CRLF but count them as one.
    const reviewer = (form.get("reviewedBy") ?? "").trim();
    const notes = (form.get("notes") ?? "").replaceAll("\r\n", "\n").trim();
    if (!reviewer || reviewer.length > 100 || notes.length > 1000) return redirect("validation-failed", version);
    const saved = await decision(config.db, version);
    if ((saved?.revision ?? 0) !== expected || saved?.approved === 1) return redirect("conflict", version);
    if (saved && saved.fingerprint !== fingerprint) return redirect("validation-failed", version);

    const signal = AbortSignal.timeout(8_000);
    if (
      !(await npmVersions(signal)).has(version) ||
      (!stableVersion.test(version) && !(await catalogReleases(config.url)).some((item) => item.version === version))
    ) {
      return redirect("validation-failed", version);
    }
    const { release } = await npmDescriptor(version, signal);
    if (!release || portalDescriptor(release).fingerprint !== fingerprint || !(await verifyAssets(release, signal))) {
      return redirect("validation-failed", version);
    }
    return redirect(
      (await approve(config.db, release, fingerprint, expected, reviewer, notes)) ? "approved" : "conflict",
      version
    );
  } catch {
    return redirect(action === "login" ? "invalid-login" : "unavailable");
  }
}

// Published npm files are immutable and subscribers enforce SRI, so a byte check is reused for ten minutes.
const verifiedUntil = new Map<string, number>();

async function assetsVerified(release: RemoteRelease, fingerprint: string, signal: AbortSignal) {
  if ((verifiedUntil.get(fingerprint) ?? 0) > Date.now()) return true;
  if (!(await verifyAssets(release, signal))) return false;
  verifiedUntil.set(fingerprint, Date.now() + 10 * 60_000);
  return true;
}

export async function releaseFeed(request: Request) {
  // Every subscriber gets the same releases. A reader that checks the envelope names itself, and we echo it.
  const deploymentId = new URL(request.url).searchParams.get("deploymentId") ?? undefined;
  if (deploymentId !== undefined && !/^[a-z0-9][a-z0-9-]{0,63}$/.test(deploymentId)) return feedError(400);
  const config = approvalConfig();
  if (!config) return feedError(503);

  try {
    const stored = await decisions(config.db, true);
    const releases = [baseline];
    if (stored.length) {
      const signal = AbortSignal.timeout(8_000);
      const published = await npmVersions(signal);
      for (const item of stored) {
        const saved = publishedDescriptor(JSON.parse(item.descriptor), item.version);
        if (!saved || portalDescriptor(saved).fingerprint !== item.fingerprint || item.version === baselineVersion) {
          throw new Error("Invalid saved descriptor");
        }
        if (!published.has(item.version)) continue;
        const { release } = await npmDescriptor(item.version, signal);
        if (
          release &&
          portalDescriptor(release).fingerprint === item.fingerprint &&
          (await assetsVerified(release, item.fingerprint, signal))
        ) {
          releases.push(portalApproval(saved, item.reviewed_at, "remote", item.actor, item.notes || undefined));
        }
      }
    }
    const discovery = { lastAttempt: null, lastSuccess: null, error: null };
    const revision = sha256(JSON.stringify({ deploymentId, releases, discovery }));
    const etag = `"${revision}"`;
    const headers = { ETag: etag, "Cache-Control": "public, max-age=60" };
    if (
      request.headers
        .get("if-none-match")
        ?.split(",")
        .some((tag) => {
          const value = tag.trim();
          return value === "*" || value === etag || value === `W/${etag}`;
        })
    ) {
      return new Response(null, { status: 304, headers });
    }
    return Response.json({ deploymentId, revision, releases, discovery }, { headers });
  } catch {
    return feedError(503);
  }
}

function feedError(status: 400 | 503) {
  return Response.json(
    { error: status === 400 ? "Invalid deploymentId." : "Release approvals are unavailable." },
    {
      status,
      headers: { "Cache-Control": "no-store" },
    }
  );
}
