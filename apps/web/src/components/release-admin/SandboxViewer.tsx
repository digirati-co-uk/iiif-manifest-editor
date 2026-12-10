"use client";

import { useEffect, useRef, useState } from "react";
import { SANDBOX_FRAME_PATH, type SandboxMessage, type SandboxPreset } from "../../utilties/release-approvals/contract";
import { editorNames, primary, sandboxHref, secondary } from "./ui";

// The frame runs unapproved code. Never add allow-same-origin.
const SANDBOX = "allow-scripts allow-forms allow-modals allow-downloads";

type Status = SandboxMessage["status"] | "waiting";

const labels: Record<Status, string> = {
  waiting: "Waiting for the sandbox…",
  loading: "Loading editor…",
  ready: "Editor reports it has loaded",
  error: "Editor reports an error",
};

const STORE = "release-sandbox-resource";

interface Resource {
  name: string;
  json: Record<string, unknown>;
}

export function resourceProblem(json: unknown, preset: SandboxPreset) {
  const value = (json ?? {}) as Record<string, unknown>;
  const type = String(value.type ?? value["@type"]).replace("sc:", "");
  if (!(value.id ?? value["@id"]) || (type !== "Manifest" && type !== "Collection")) {
    return "That is not a IIIF Manifest or Collection.";
  }
  const wanted = preset === "collection" ? "Collection" : "Manifest";
  return type === wanted ? null : `This editor needs a ${wanted}, not a ${type}.`;
}

function readStored(): Resource | null {
  try {
    return JSON.parse(sessionStorage.getItem(STORE) ?? "null");
  } catch {
    // Storage can be blocked; the sample still works.
    return null;
  }
}

/** False when it could not be kept for this tab. */
function keep(next: Resource | null) {
  try {
    if (next) sessionStorage.setItem(STORE, JSON.stringify(next));
    else sessionStorage.removeItem(STORE);
    return true;
  } catch {
    return false;
  }
}

async function fetchJson(url: string): Promise<Resource["json"]> {
  const response = await fetch(url, { credentials: "omit", signal: AbortSignal.timeout(20_000) });
  if (!response.ok) throw new Error("Request failed");
  return response.json();
}

const readError = (name: string) =>
  `Could not read ${name}. It must be JSON, and a remote server must allow cross-origin requests.`;

const privacy =
  "Do not load or enter private content: the code under test can read it, and may not be approved yet. Nothing is saved.";

const input = "min-w-0 rounded-md border border-gray-500 px-3 py-2";

export const control =
  "inline-flex items-center gap-1.5 whitespace-nowrap rounded-md border border-gray-300 bg-white px-2.5 py-1.5 text-sm font-medium text-slate-800 hover:bg-gray-100";

/** A disclosure that opens under the toolbar, which must be `relative`. */
export function Menu({
  label,
  right,
  children,
}: {
  label: React.ReactNode;
  right?: boolean;
  children: React.ReactNode;
}) {
  return (
    <details
      name="sandbox-menu"
      className="group"
      onToggle={(event) => {
        // Safari does not focus a clicked summary, and Escape needs focus in here.
        const menu = event.currentTarget;
        if (menu.open && !menu.contains(document.activeElement)) menu.querySelector("summary")!.focus();
      }}
      onKeyDown={(event) => {
        if (event.key !== "Escape") return;
        event.currentTarget.open = false;
        event.currentTarget.querySelector("summary")!.focus();
      }}
    >
      {/* The open summary's ::before covers the page and the iframe, so a click anywhere outside closes the menu. */}
      <summary
        className={`${control} cursor-pointer list-none group-open:before:fixed group-open:before:inset-0 group-open:before:z-10 group-open:before:cursor-default group-open:before:content-[''] [&::-webkit-details-marker]:hidden`}
      >
        {label}
        <span aria-hidden="true">▾</span>
      </summary>
      <div
        className={`absolute top-full z-20 mt-1 max-h-[70dvh] w-[22rem] max-w-[calc(100%-1rem)] overflow-y-auto rounded-lg border border-me-200 bg-white p-3 text-sm shadow-lg ${
          right ? "right-2" : "left-2"
        }`}
      >
        {children}
      </div>
    </details>
  );
}

export function SandboxSetup({
  versions,
  version,
  preset,
  children,
}: {
  versions: string[];
  version?: string;
  preset: SandboxPreset;
  children: React.ReactNode;
}) {
  const [kept, setKept] = useState<Resource | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    setKept(readStored());
    setReady(true);
  }, []);

  async function open(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setProblem(null);
    const data = new FormData(event.currentTarget);
    const chosen = data.get("preset") as SandboxPreset;
    const url = String(data.get("url"));
    const file = data.get("file") as File | null;
    const name = file?.name || url;
    if (name) {
      let next: Resource;
      try {
        next = { name, json: file?.name ? JSON.parse(await file.text()) : await fetchJson(url) };
      } catch {
        return setProblem(readError(name));
      }
      const mismatch = resourceProblem(next.json, chosen);
      if (mismatch) return setProblem(mismatch);
      if (!keep(next)) {
        return setProblem("Too large to carry over. Open the sandbox first, then load it from its Resource menu.");
      }
    }
    window.location.assign(sandboxHref(String(data.get("version")), chosen));
  }

  return (
    <form className="flex flex-col gap-5" onSubmit={open}>
      <label className="flex flex-col gap-1 text-sm font-medium">
        Version
        <select name="version" required defaultValue={version ?? ""} className={`${input} bg-white font-normal`}>
          {version ? null : (
            <option value="" disabled>
              Choose a version
            </option>
          )}
          {versions.map((item) => (
            <option key={item}>{item}</option>
          ))}
        </select>
      </label>
      <fieldset className="text-sm">
        <legend className="mb-1 font-medium">Editor</legend>
        <div className="flex flex-wrap gap-x-5 gap-y-1">
          {(Object.keys(editorNames) as SandboxPreset[]).map((key) => (
            <label key={key} className="flex items-center gap-2 py-1">
              <input type="radio" name="preset" value={key} defaultChecked={key === preset} className="accent-me-700" />
              {editorNames[key]}
            </label>
          ))}
        </div>
      </fieldset>
      <div className="flex flex-col gap-2 text-sm">
        <p className="break-all">
          <span className="font-medium">Resource:</span> {kept?.name ?? "built-in sample"}
          {kept ? (
            <button
              type="button"
              className="ml-2 font-medium text-me-800 underline"
              onClick={() => {
                keep(null);
                setKept(null);
              }}
            >
              Use sample
            </button>
          ) : null}
        </p>
        <details>
          <summary className="cursor-pointer font-medium">Use your own resource</summary>
          <div className="mt-2 flex flex-col gap-2">
            <input
              type="url"
              name="url"
              aria-label="IIIF Manifest or Collection URL"
              placeholder="https://example.org/manifest.json"
              className={input}
            />
            <label className="flex flex-col gap-1">
              or a JSON file
              <input type="file" name="file" accept=".json,application/json,application/ld+json" />
            </label>
            <p className="text-xs text-gray-600">{privacy}</p>
          </div>
        </details>
      </div>
      {problem ? (
        <p role="alert" className="break-words text-sm text-orange-900">
          {problem}
        </p>
      ) : null}
      <button type="submit" disabled={!ready} className={primary}>
        Open sandbox
      </button>
      {children}
    </form>
  );
}

export function SandboxViewer({
  version,
  preset,
  title,
  lead,
  children,
}: {
  version: string;
  preset: SandboxPreset;
  title: string;
  /** Toolbar content before the status, and after the viewer's own controls. */
  lead?: React.ReactNode;
  children?: React.ReactNode;
}) {
  const frame = useRef<HTMLIFrameElement>(null);
  const toolbar = useRef<HTMLDivElement>(null);
  const [attempt, setAttempt] = useState(0);
  const [{ status, message }, setState] = useState<{ status: Status; message?: string }>({ status: "waiting" });
  const [slow, setSlow] = useState(false);
  const [resource, setResource] = useState<Resource | null>(null);
  const [problem, setProblem] = useState<string | null>(null);
  const own = useRef<Resource | null>(null);

  // Kept for this tab, so both editors can be tested against the same resource.
  useEffect(() => {
    const saved = readStored();
    if (!saved) return;
    const mismatch = resourceProblem(saved.json, preset);
    if (mismatch) return setProblem(`${mismatch} Showing the sample.`);
    own.current = saved;
    setResource(saved);
  }, [preset]);

  function use(next: Resource | null) {
    const mismatch = next && resourceProblem(next.json, preset);
    setProblem(mismatch);
    if (mismatch) return;
    own.current = next;
    setResource(next);
    // Too large to keep: it still loads now.
    keep(next);
    setAttempt((value) => value + 1);
    for (const menu of toolbar.current!.querySelectorAll("details")) menu.open = false;
  }

  async function load(name: string, read: () => Promise<Resource["json"]>) {
    setProblem(null);
    try {
      use({ name, json: await read() });
    } catch {
      setProblem(readError(name));
    }
  }

  useEffect(() => {
    let sent = false;
    // The frame is untrusted: its messages only change this status text, and prompt one hand-over of the resource.
    const onMessage = (event: MessageEvent) => {
      if (!frame.current || event.source !== frame.current.contentWindow) return;
      const data = event.data as Partial<SandboxMessage> | null;
      if (data?.source !== "me-release-sandbox" || data.version !== version || data.preset !== preset) return;
      if (data.status !== "loading" && data.status !== "ready" && data.status !== "error") return;
      setState({
        status: data.status,
        message: typeof data.message === "string" ? data.message.slice(0, 300) : undefined,
      });
      if (data.status === "ready" && own.current && !sent) {
        sent = true;
        // An opaque origin cannot be named as a target.
        frame.current.contentWindow!.postMessage({ source: "me-release-admin", resource: own.current.json }, "*");
      }
    };
    window.addEventListener("message", onMessage);
    // Set src only once we are listening, so an early "ready" is not missed.
    frame.current!.src = `${SANDBOX_FRAME_PATH}?${new URLSearchParams({ version, preset })}`;
    setState({ status: "waiting" });
    setSlow(false);
    const timer = setTimeout(() => setSlow(true), 30_000);
    return () => {
      clearTimeout(timer);
      window.removeEventListener("message", onMessage);
    };
  }, [version, preset, attempt]);

  const stalled = slow && (status === "waiting" || status === "loading");
  const failed = stalled || status === "error";
  const warning = failed || !!problem;
  const summary = stalled
    ? "No answer yet. Try reloading the editor."
    : failed
      ? labels.error
      : (problem ?? labels[status]);

  return (
    <section aria-label="Editor sandbox" className="flex min-h-0 flex-1 flex-col bg-white">
      <div ref={toolbar} className="relative flex flex-wrap items-center gap-2 border-b border-me-200 px-3 py-1.5">
        {lead}
        <output
          title={summary}
          className={`block min-w-0 grow basis-40 truncate text-sm ${warning ? "text-orange-900" : "text-gray-600"}`}
        >
          {warning ? <span aria-hidden="true">⚠ </span> : null}
          {summary}
        </output>
        {message || problem ? (
          <Menu label="Details" right>
            {problem ? <p className="break-words">{problem}</p> : null}
            {message ? <p className="mt-1 break-words">Sandbox says: {message}</p> : null}
          </Menu>
        ) : null}
        <button type="button" className={control} onClick={() => setAttempt(attempt + 1)}>
          Reload
        </button>
        <Menu label={<span className="max-w-[12rem] truncate">Resource: {resource?.name ?? "sample"}</span>} right>
          <p className="break-all">Editing: {resource?.name ?? "built-in sample"}</p>
          <form
            className="mt-2 flex gap-2"
            onSubmit={(event) => {
              event.preventDefault();
              const url = String(new FormData(event.currentTarget).get("url"));
              void load(url, () => fetchJson(url));
            }}
          >
            <input
              type="url"
              name="url"
              required
              aria-label="IIIF Manifest or Collection URL"
              placeholder="https://example.org/manifest.json"
              className={`${input} grow`}
            />
            <button type="submit" className={secondary}>
              Load
            </button>
          </form>
          <div className="mt-2 flex flex-wrap gap-2">
            <label className={`${secondary} cursor-pointer focus-within:ring-2 focus-within:ring-me-700`}>
              Open JSON file
              <input
                type="file"
                accept=".json,application/json,application/ld+json"
                className="sr-only"
                onChange={(event) => {
                  const file = event.target.files?.[0];
                  event.target.value = "";
                  if (file) void load(file.name, async () => JSON.parse(await file.text()));
                }}
              />
            </label>
            {resource ? (
              <button type="button" className={secondary} onClick={() => use(null)}>
                Use sample
              </button>
            ) : null}
          </div>
          {problem ? (
            <p role="alert" className="mt-2 break-words text-orange-900">
              {problem}
            </p>
          ) : null}
          <p className="mt-2 text-xs text-gray-600">{privacy}</p>
        </Menu>
        {children}
      </div>
      <noscript>
        <p className="p-4 text-sm">The sandbox needs JavaScript.</p>
      </noscript>
      <iframe ref={frame} title={`${title} sandbox`} sandbox={SANDBOX} className="min-h-0 w-full flex-1 border-0" />
    </section>
  );
}
