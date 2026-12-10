import { createHash } from "node:crypto";
import { isExactVersion, type RemoteRelease } from "../../../../../packages/manifest-editor/src/remote/releases";
import { getReleaseCatalog } from "../remote-editor/catalog";
import { boundedBody } from "./body";
import { cdnDirectory, publishedDescriptor } from "./descriptor";

const registryUrl = "https://registry.npmjs.org/manifest-editor";
export const stableVersion = /^\d+\.\d+\.\d+$/;

// Workers reject redirect: "error". With "manual" a redirect is simply a response that is not ok.
export async function npmVersions(signal: AbortSignal) {
  const response = await fetch(registryUrl, {
    headers: { Accept: "application/vnd.npm.install-v1+json" },
    cache: "no-store",
    redirect: "manual",
    signal,
  });
  if (!response.ok) throw new Error("Registry unavailable");
  const data = JSON.parse((await boundedBody(response, 1024 * 1024)).toString("utf8"));
  if (
    data?.name !== "manifest-editor" ||
    !data.versions ||
    typeof data.versions !== "object" ||
    Array.isArray(data.versions)
  ) {
    throw new Error("Invalid registry response");
  }
  return new Set(Object.keys(data.versions).filter(isExactVersion));
}

async function cdnFile(url: string, signal: AbortSignal, limit: number) {
  const response = await fetch(url, { cache: "no-store", redirect: "manual", signal });
  if (!response.ok) {
    void response.body?.cancel().catch(() => {});
    if (response.status === 404 || response.status === 410) return null;
    throw new Error("CDN unavailable");
  }
  try {
    return await boundedBody(response, limit);
  } catch (error) {
    if (error instanceof RangeError) return null;
    throw error;
  }
}

export async function npmDescriptor(version: string, signal: AbortSignal) {
  const bytes = await cdnFile(cdnDirectory(version) + "release.json", signal, 16 * 1024);
  if (!bytes) {
    return { release: null, reason: "The npm release has no usable browser descriptor.", missing: true };
  }
  let value: unknown;
  try {
    value = JSON.parse(bytes.toString("utf8"));
  } catch {
    return { release: null, reason: "The published browser descriptor is invalid." };
  }
  const release = publishedDescriptor(value, version);
  return { release, reason: release ? null : "The published browser descriptor is invalid or incompatible." };
}

export async function verifyAssets(release: RemoteRelease, signal: AbortSignal) {
  const checked = await Promise.all(
    [release.script, release.stylesheet].map(async ({ url, integrity }) => {
      const bytes = await cdnFile(url, signal, 16 * 1024 * 1024);
      return !!bytes?.length && `sha384-${createHash("sha384").update(bytes).digest("base64")}` === integrity;
    })
  );
  return checked.every(Boolean);
}

export async function catalogReleases(url: string | undefined) {
  if (!url && !process.env.ME_RELEASE_CATALOG_URL) return [];
  return (await getReleaseCatalog(new Request(url || "https://catalog.invalid/"))).releases;
}

export function newestFirst(a: string, b: string) {
  const [aMain, aPre] = a.split(/-(.*)/, 2);
  const [bMain, bPre] = b.split(/-(.*)/, 2);
  const aParts = aMain!.split(".");
  const bParts = bMain!.split(".");
  for (let i = 0; i < 3; i++) {
    const difference = compareNumber(bParts[i]!, aParts[i]!);
    if (difference) return difference;
  }
  if (!aPre || !bPre) return Number(!bPre) - Number(!aPre);
  const aIds = aPre.split(".");
  const bIds = bPre.split(".");
  for (let i = 0; i < Math.min(aIds.length, bIds.length); i++) {
    const left = aIds[i]!;
    const right = bIds[i]!;
    if (left === right) continue;
    const leftNumeric = /^\d+$/.test(left);
    const rightNumeric = /^\d+$/.test(right);
    if (leftNumeric && rightNumeric) return compareNumber(right, left);
    if (leftNumeric !== rightNumeric) return leftNumeric ? 1 : -1;
    return left < right ? 1 : -1;
  }
  return bIds.length - aIds.length;
}

function compareNumber(a: string, b: string) {
  return a.length - b.length || (a === b ? 0 : a < b ? -1 : 1);
}

export async function discover(url: string | undefined, savedVersions: string[]) {
  const signal = AbortSignal.timeout(8_000);
  const [catalog, registry] = await Promise.allSettled([catalogReleases(url), npmVersions(signal)]);
  const catalogued = new Map(
    catalog.status === "fulfilled" ? catalog.value.map((release) => [release.version, release]) : []
  );
  const published = registry.status === "fulfilled" ? registry.value : null;
  let failed = !published || (catalog.status === "rejected" && !!process.env.ME_RELEASE_CATALOG_URL);
  const versions = [
    ...new Set([
      ...savedVersions,
      ...catalogued.keys(),
      ...[...(published ?? [])].filter((version) => stableVersion.test(version)),
    ]),
  ].sort(newestFirst);

  const candidates = [];
  for (let i = 0; i < versions.length; i += 5) {
    candidates.push(
      ...(await Promise.all(
        versions.slice(i, i + 5).map(async (version) => {
          const listed = catalogued.get(version);
          let release: RemoteRelease | null = null;
          let reason: string | null = published
            ? "This version is not currently published on npm."
            : "The npm registry is unavailable.";
          if (published?.has(version)) {
            try {
              const result = await npmDescriptor(version, signal);
              // Older npm releases without browser files are outside the release list.
              if (result.missing && !listed && !savedVersions.includes(version)) return null;
              ({ release, reason } = result);
            } catch {
              failed = true;
              reason = "The published browser descriptor could not be checked.";
            }
          }
          return { version, release, listed, reason };
        })
      ))
    );
  }
  return { candidates: candidates.flatMap((candidate) => (candidate ? [candidate] : [])), failed };
}
