import {
  ADMIN_PATH,
  PROFILE,
  SANDBOX_PATH,
  type AdminState,
  type SandboxPreset,
} from "../../utilties/release-approvals/contract";
import type { Query } from "./releases";
import { control, Menu, SandboxSetup, SandboxViewer } from "./SandboxViewer";
import { card, confirmHref, editorNames, link, Message, primary, sandboxHref, Shell, StatusBadge } from "./ui";

const checks: Record<SandboxPreset, string[]> = {
  manifest: [
    "The editor opens without errors or missing styles.",
    "Add a canvas with an image, and check it displays.",
    "Edit the label, summary and metadata.",
    "Preview or export, and check your changes are in the JSON.",
  ],
  exhibition: [
    "The editor opens without errors or missing styles.",
    "Add and rearrange slides or blocks.",
    "Edit text and media for a block.",
    "The live Preview tab cannot connect inside this sandbox. Check preview separately, for example on staging.",
  ],
  collection: [
    "The editor opens without errors or missing styles.",
    "Add, reorder and remove items.",
    "Edit the collection label and metadata.",
  ],
};

const presets = Object.keys(editorNames) as SandboxPreset[];
const optional = (key: SandboxPreset) => (key === "collection" ? " (optional)" : "");
const item =
  "flex items-center justify-between gap-3 rounded-md px-2 py-1.5 hover:bg-me-100 aria-[current]:font-semibold";

function Checks({ preset }: { preset: SandboxPreset }) {
  return (
    <ul className="mt-1 list-disc space-y-1 pl-4">
      {checks[preset].map((check) => (
        <li key={check}>{check}</li>
      ))}
    </ul>
  );
}

function ApprovalRule() {
  return (
    <p className="mt-3 text-gray-600">
      Approval needs testing in both Manifest Editor and Exhibition Editor against profile{" "}
      <code className="font-semibold">{PROFILE}</code>. Loading the editor is not a test.
    </p>
  );
}

export function SandboxPage({ state, query }: { state: Extract<AdminState, { kind: "signed-in" }>; query: Query }) {
  const testable = state.releases.filter((row) => row.canTest);
  // Never swap in another version for the one asked for.
  const row = query.version ? testable.find((release) => release.version === query.version) : testable[0];
  const preset = presets.find((key) => key === (query.preset ?? query.editor)) ?? "manifest";

  // A preset in the URL is a link straight to the sandbox. Anything else starts at the setup screen.
  if (!row || !query.version || !query.preset) {
    return (
      <Shell csrfToken={state.csrfToken}>
        <div className="mx-auto flex w-full max-w-lg flex-col gap-4">
          <div>
            <a href={ADMIN_PATH} className={`${link} text-sm`}>
              ← All releases
            </a>
            <h1 className="mt-1 text-2xl font-semibold">Test sandbox</h1>
          </div>
          {testable.length && !row ? (
            <Message tone="error">That version cannot be loaded in the sandbox. Choose another version.</Message>
          ) : null}
          {testable.length ? (
            <div className={card}>
              <SandboxSetup
                versions={testable.map((release) => release.version)}
                version={row?.version}
                preset={preset}
              >
                <details className="text-sm">
                  <summary className="cursor-pointer font-medium">What to check in each editor</summary>
                  {presets.map((key) => (
                    <section key={key} className="mt-3">
                      <h2 className="font-semibold">
                        {editorNames[key]}
                        {optional(key)}
                      </h2>
                      <Checks preset={key} />
                    </section>
                  ))}
                  <ApprovalRule />
                </details>
              </SandboxSetup>
            </div>
          ) : (
            <Message tone="error">No release can be loaded in the sandbox at the moment.</Message>
          )}
        </div>
      </Shell>
    );
  }

  const next = preset === "manifest" ? "exhibition" : "manifest";

  return (
    <Shell csrfToken={state.csrfToken} fill>
      <SandboxViewer
        key={`${row.version}/${preset}`}
        version={row.version}
        preset={preset}
        title={`${editorNames[preset]} ${row.version}`}
        lead={
          <>
            <a
              href={`${SANDBOX_PATH}?${new URLSearchParams({ version: row.version, editor: preset })}`}
              className={control}
            >
              ← Setup
            </a>
            <Menu label={<strong>{`${editorNames[preset]} · ${row.version}`}</strong>}>
              <nav aria-label="Editor">
                <h2 className="px-2 text-xs font-semibold uppercase text-gray-600">Editor</h2>
                {presets.map((key) => (
                  <a
                    key={key}
                    href={sandboxHref(row.version, key)}
                    aria-current={key === preset ? "page" : undefined}
                    className={item}
                  >
                    {editorNames[key]}
                    {optional(key)}
                    {key === preset ? <span aria-hidden="true">✓</span> : null}
                  </a>
                ))}
              </nav>
              <nav aria-label="Version" className="mt-2 border-t border-me-200 pt-2">
                <h2 className="px-2 text-xs font-semibold uppercase text-gray-600">Version</h2>
                {testable.map((release) => (
                  <a
                    key={release.version}
                    href={sandboxHref(release.version, preset)}
                    aria-current={release.version === row.version ? "page" : undefined}
                    className={item}
                  >
                    <span className="break-all tabular-nums">{release.version}</span>
                    <StatusBadge status={release.status} />
                  </a>
                ))}
              </nav>
            </Menu>
          </>
        }
      >
        <Menu label="Checklist" right>
          <h2 className="font-semibold">Check in {editorNames[preset]}</h2>
          <Checks preset={preset} />
          <ApprovalRule />
          {preset === "collection" ? null : (
            <a href={sandboxHref(row.version, next)} className={`${link} mt-3 inline-block`}>
              Next: {editorNames[next]} →
            </a>
          )}
        </Menu>
        {row.canApprove && row.fingerprint ? (
          <a href={confirmHref("approve", row.version)} className={`${primary} whitespace-nowrap !py-1.5`}>
            Approve {row.version}…
          </a>
        ) : null}
      </SandboxViewer>
    </Shell>
  );
}
