import { act } from "react";
import { createRoot } from "react-dom/client";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, it } from "vitest";
import { AdminPage } from "../src/components/release-admin/releases";
import { SandboxPage } from "../src/components/release-admin/sandbox";
import { resourceProblem, SandboxViewer } from "../src/components/release-admin/SandboxViewer";
import { ACTIONS, type AdminState, type ReleaseRow } from "../src/utilties/release-approvals/contract";

Object.assign(globalThis, { IS_REACT_ACT_ENVIRONMENT: true });

const row: ReleaseRow = {
  version: "2.3.0",
  status: "available",
  reason: null,
  revision: 3,
  fingerprint: "ABC123",
  buildId: "build",
  runtimeApiVersion: 1,
  reactMajor: 19,
  reviewedAt: null,
  reviewedBy: null,
  notes: null,
  revoked: false,
  canApprove: true,
  canRevoke: false,
  canTest: true,
};

function page(query: Record<string, string>, release: Partial<ReleaseRow> = {}) {
  const state: AdminState = {
    kind: "signed-in",
    csrfToken: "token",
    discoveryError: null,
    releases: [{ ...row, ...release }],
  };
  const node = document.createElement("div");
  node.innerHTML = renderToStaticMarkup(<AdminPage state={state} query={query} />);
  return node;
}

function fields(node: Element, action: string) {
  const inputs = node.querySelectorAll<HTMLInputElement>(`form[action="${action}"][method="post"] input`);
  return Object.fromEntries([...inputs].map((input) => [input.name, input.required ? "required" : input.value]));
}

it("posts approve and revoke with the contract fields and required confirmations", () => {
  expect(fields(page({ approve: "2.3.0" }), ACTIONS.approve)).toEqual({
    csrf: "token",
    version: "2.3.0",
    expectedRevision: "3",
    fingerprint: "ABC123",
    testedManifestEditor: "required",
    testedExhibitionEditor: "required",
    reviewedBy: "required",
  });
  expect(fields(page({ revoke: "2.3.0" }, { canRevoke: true }), ACTIONS.revoke)).toEqual({
    csrf: "token",
    version: "2.3.0",
    expectedRevision: "3",
    confirm: "required",
  });
});

it("offers no approval form for a release that cannot be approved", () => {
  const node = page({ approve: "2.3.0" }, { canApprove: false, status: "unavailable", reason: "Incompatible" });
  expect(node.querySelector(`form[action="${ACTIONS.approve}"]`)).toBeNull();
  expect(node.textContent).toContain("Incompatible");
});

it("isolates the sandbox frame and only reads status from it", async () => {
  const node = document.body.appendChild(document.createElement("div"));
  const root = createRoot(node);
  await act(async () => root.render(<SandboxViewer version="2.3.0" preset="manifest" title="Manifest Editor" />));
  const frame = node.querySelector("iframe")!;
  expect(frame.getAttribute("sandbox")).toContain("allow-scripts");
  expect(frame.getAttribute("sandbox")).not.toContain("allow-same-origin");

  const data = { source: "me-release-sandbox", status: "ready", version: "2.3.0", preset: "manifest" };
  const send = (source: Window, message: object) =>
    act(async () => void window.dispatchEvent(new MessageEvent("message", { source, data: message })));
  const status = () => node.querySelector("output")!.textContent;

  await send(window, data);
  await send(frame.contentWindow!, { ...data, version: "9.9.9" });
  expect(status()).toContain("Waiting");
  await send(frame.contentWindow!, data);
  expect(status()).toContain("reports it has loaded");

  await act(async () => root.unmount());
  node.remove();
});

it("accepts only a resource the chosen editor can open", () => {
  const manifest = { id: "https://example.org/m", type: "Manifest" };
  expect(resourceProblem(manifest, "exhibition")).toBeNull();
  expect(resourceProblem({ "@id": "https://example.org/m", "@type": "sc:Manifest" }, "manifest")).toBeNull();
  expect(resourceProblem(manifest, "collection")).toContain("needs a Collection");
  expect(resourceProblem({ hello: 1 }, "manifest")).toContain("not a IIIF");
});

it("opens the sandbox only for a full deep link to a testable version", () => {
  const state = { kind: "signed-in" as const, csrfToken: "token", discoveryError: null, releases: [row] };
  const sandbox = (query: Record<string, string>) => {
    const node = document.createElement("div");
    node.innerHTML = renderToStaticMarkup(<SandboxPage state={state} query={query} />);
    return node;
  };

  expect(sandbox({ version: "2.3.0", preset: "exhibition" }).querySelector("iframe")).not.toBeNull();
  const setup = sandbox({ version: "2.3.0" });
  expect(setup.querySelector("iframe")).toBeNull();
  expect(setup.querySelector("select")!.querySelector("[selected]")!.textContent).toBe("2.3.0");

  // An unknown version is never swapped for another one.
  const unknown = sandbox({ version: "9.9.9", preset: "manifest" });
  expect(unknown.querySelector("iframe")).toBeNull();
  expect(unknown.textContent).toContain("cannot be loaded");
  expect(unknown.querySelector("select [selected]")!.textContent).toBe("Choose a version");
});
