import { createHash } from "node:crypto";
import { validateCatalog, type RemoteRelease } from "../../../../../packages/manifest-editor/src/remote/releases";
import { PROFILE } from "./contract";

const reactModules = [
  "react",
  "react-dom",
  "react-dom/client",
  "react-dom/server",
  "react-dom/server.browser",
  "react/jsx-runtime",
  "react-reconciler",
];
const i18nModules = ["@manifest-editor/i18n", "@manifest-editor/i18n/core"];
const [profileId, profileRevision] = PROFILE.split("/") as [string, string];
export const profile = { id: profileId, revision: profileRevision };
export const operator = "Shared release operator";
export const baselineVersion = "2.2.1";

export function cdnDirectory(version: string) {
  return `https://cdn.jsdelivr.net/npm/manifest-editor@${version}/dist/browser/`;
}

export function publishedDescriptor(value: unknown, version: string): RemoteRelease | null {
  try {
    const catalog = { latest: null, releases: [value] };
    validateCatalog(catalog);
    const release = catalog.releases[0]!;
    const { dependencies, script, stylesheet, buildId, runtimeApiVersion, reactMajor } = release;
    if (
      release.version !== version ||
      ![1, 2].includes(runtimeApiVersion) ||
      reactMajor !== 19 ||
      script.url !== cdnDirectory(version) + "runtime.js" ||
      stylesheet.url !== cdnDirectory(version) + "runtime.css" ||
      (runtimeApiVersion === 2 && !dependencies) ||
      (dependencies && (!dependencies.i18n.startsWith("2.") || !dependencies.reconciler.startsWith("0.33.")))
    ) {
      return null;
    }
    return {
      version,
      buildId,
      runtimeApiVersion,
      reactMajor,
      script: { url: script.url, integrity: script.integrity },
      stylesheet: { url: stylesheet.url, integrity: stylesheet.integrity },
      ...(dependencies && {
        dependencies: { i18n: dependencies.i18n, react: dependencies.react, reconciler: dependencies.reconciler },
      }),
    };
  } catch {
    return null;
  }
}

export function sha256(value: string) {
  return createHash("sha256").update(value).digest("hex").toUpperCase();
}

export function portalDescriptor(release: RemoteRelease, delivery: "remote" | "bundled" = "remote") {
  const { version, buildId, runtimeApiVersion, reactMajor, script, stylesheet } = release;
  const portalIntegrationVersion = 1;
  const requiredHostModules = (runtimeApiVersion === 2 ? [...reactModules, ...i18nModules] : [...reactModules]).sort();
  const dependencies = release.dependencies ?? {};
  // Validated fields are ASCII; '+' in SRI values is the only character escaped differently by System.Text.Json.
  const json = JSON.stringify({
    Version: version,
    Delivery: delivery,
    BuildId: buildId,
    RuntimeApiVersion: runtimeApiVersion,
    ReactMajor: reactMajor,
    PortalIntegrationVersion: portalIntegrationVersion,
    Script: { Url: script.url, Integrity: script.integrity },
    Stylesheet: { Url: stylesheet.url, Integrity: stylesheet.integrity },
    modules: requiredHostModules,
    dependencies: Object.keys(dependencies)
      .sort()
      .map((key) => ({ Key: key, Value: dependencies[key as keyof typeof dependencies] })),
  }).replaceAll("+", "\\u002B");

  return {
    version,
    delivery,
    buildId,
    runtimeApiVersion,
    reactMajor,
    portalIntegrationVersion,
    script,
    stylesheet,
    requiredHostModules,
    dependencies,
    fingerprint: sha256(json),
  };
}

const provenance = "Manifest Editor release approval";

// The portal rejects an approval with an empty reviewer or note.
export function portalApproval(
  release: RemoteRelease,
  reviewedAt: string,
  delivery: "remote" | "bundled" = "remote",
  reviewedBy = provenance,
  notes = provenance
) {
  return {
    ...portalDescriptor(release, delivery),
    status: "approved",
    verifiedProfiles: [profile],
    manifestPresetVerified: true,
    exhibitionPresetVerified: true,
    reviewedAt,
    reviewedBy,
    notes,
    validationStatus: "valid",
  };
}

export const baseline = portalApproval(
  {
    version: baselineVersion,
    buildId: "415ef70f8c1597f4abddf47fea2f2325",
    runtimeApiVersion: 1,
    reactMajor: 19,
    script: {
      url: cdnDirectory(baselineVersion) + "runtime.js",
      integrity: "sha384-9NDC41p+RAm6XGwUebay+3V2dThXrAlBZEIj0OpzWchELBEQx4BkzOZaM+13qr3c",
    },
    stylesheet: {
      url: cdnDirectory(baselineVersion) + "runtime.css",
      integrity: "sha384-PYni9lrMjv1oRf/jPYj5Du8NgGDjDPCA/ivMbgqlc4UtDZEtXGW/8mTsTzhBtAk0",
    },
  },
  "2026-11-05T00:00:00Z",
  "bundled"
);
