import {
  isExactVersion,
  validateCatalog,
  type RemoteRelease,
} from "../../../../../../../packages/manifest-editor/src/remote/releases";
import { frameScript } from "../../../../components/release-sandbox/frame-script";
import { sandboxSample } from "../../../../components/release-sandbox/sample";
import type { SandboxPreset } from "../../../../utilties/release-approvals/contract";
import { getSandboxRelease } from "../../../../utilties/release-approvals/server";

export async function GET(request: Request) {
  const params = new URL(request.url).searchParams;
  const requestedVersion = params.get("version") ?? "";
  const version = isExactVersion(requestedVersion) ? requestedVersion : "";
  const requestedPreset = params.get("preset") ?? "manifest";
  const preset: SandboxPreset =
    requestedPreset === "exhibition" || requestedPreset === "collection" ? requestedPreset : "manifest";
  let release: RemoteRelease | null = null;
  let error: string | undefined;

  if (!version) {
    error = "Choose an exact published editor version.";
  } else if (requestedPreset !== preset) {
    error = "Choose a supported editor preset.";
  } else {
    try {
      const candidate = await getSandboxRelease(version);
      if (candidate?.version !== version) {
        error = `No published runtime descriptor is available for ${version}.`;
      } else {
        validateCatalog({ releases: [candidate], latest: null });
        if (candidate.runtimeApiVersion !== 2 || candidate.reactMajor !== 19) {
          error = `Release ${version} requires runtime API ${candidate.runtimeApiVersion} and React ${candidate.reactMajor}. This sandbox supports runtime API 2 and React 19.`;
        } else if (
          candidate.script.url.startsWith("https://cdn.jsdelivr.net/") &&
          candidate.stylesheet.url.startsWith("https://cdn.jsdelivr.net/")
        ) {
          release = candidate;
        } else {
          error = "The release descriptor does not point to published editor assets.";
        }
      }
    } catch {
      error = `Could not resolve the published editor release ${version}.`;
    }
  }

  const data = JSON.stringify({
    version,
    preset,
    release,
    error,
    sample: release ? sandboxSample(preset) : null,
  }).replaceAll("<", "\\u003c");

  return new Response(
    `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>Release test sandbox</title>
  <style>body { margin: 0; height: 100dvh; } #editor { display: flex; height: 100%; } #editor > p { margin: 0; padding: 16px; font-family: system-ui, sans-serif; }</style>
</head>
<body class="manifest-editor">
  <div id="editor"><p role="status">Loading editor…</p></div>
  <script id="release" type="application/json">${data}</script>
  <script type="module">${frameScript}</script>
</body>
</html>`,
    {
      headers: {
        "Content-Type": "text/html; charset=utf-8",
        // Editor forms need submit events. form-action still blocks form navigation.
        "Content-Security-Policy":
          "sandbox allow-scripts allow-forms allow-modals allow-downloads; frame-ancestors 'self'; object-src 'none'; base-uri 'none'; form-action 'none'",
        "Cache-Control": "no-store",
        "X-Content-Type-Options": "nosniff",
      },
    }
  );
}
