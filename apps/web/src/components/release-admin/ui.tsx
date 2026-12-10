import {
  ACTIONS,
  ADMIN_PATH,
  SANDBOX_PATH,
  type ReleaseRow,
  type SandboxPreset,
} from "../../utilties/release-approvals/contract";
import { ManifestEditorLogo } from "../logo";

const button = "inline-block text-center rounded-md border px-3 py-2 text-sm font-medium";
export const primary = `${button} border-me-700 bg-me-700 text-white hover:bg-me-800`;
export const secondary = `${button} border-gray-300 bg-white text-slate-800 hover:bg-gray-100`;
export const danger = `${button} border-me-700 bg-white text-me-800 hover:bg-me-100`;
export const card = "rounded-lg border border-me-200 bg-white p-5";
export const link = "font-medium text-me-800 underline underline-offset-2 hover:text-me-950";

export const editorNames: Record<SandboxPreset, string> = {
  manifest: "Manifest Editor",
  exhibition: "Exhibition Editor",
  collection: "Collection Editor",
};

/** With a preset this opens the sandbox, without one the setup screen. */
export function sandboxHref(version: string, preset?: SandboxPreset) {
  return `${SANDBOX_PATH}?${new URLSearchParams(preset ? { version, preset } : { version })}`;
}

export function confirmHref(action: "approve" | "revoke", version: string) {
  return `${ADMIN_PATH}?${new URLSearchParams({ [action]: version })}`;
}

export function Shell({
  csrfToken,
  fill,
  children,
}: {
  csrfToken?: string;
  /** A slim header, and the content takes exactly the rest of the window. */
  fill?: boolean;
  children: React.ReactNode;
}) {
  const width = fill ? "" : "mx-auto max-w-4xl";
  return (
    <div className={fill ? "flex h-dvh flex-col overflow-hidden" : undefined}>
      <header className="border-b border-me-200 bg-white">
        <div className={`flex flex-wrap items-center justify-between gap-3 px-4 ${fill ? "py-1" : "py-3"} ${width}`}>
          <a href={ADMIN_PATH} className="flex flex-col gap-1 sm:flex-row sm:items-center sm:gap-3">
            <ManifestEditorLogo aria-hidden="true" />
            <span className="sr-only">Manifest Editor</span>
            <span className="text-sm font-semibold text-me-800 sm:border-l sm:border-gray-300 sm:pl-3">
              Release approvals
            </span>
          </a>
          {csrfToken ? (
            <form method="post" action={ACTIONS.logout}>
              <input type="hidden" name="csrf" value={csrfToken} />
              <button
                type="submit"
                className={fill ? "rounded-md px-2 py-1 text-sm font-medium hover:bg-gray-100" : secondary}
              >
                Sign out
              </button>
            </form>
          ) : null}
        </div>
      </header>
      <main className={fill ? "flex min-h-0 flex-1 flex-col" : `flex flex-col gap-5 px-4 py-6 ${width}`}>
        {children}
      </main>
    </div>
  );
}

export function Message({ tone, children }: { tone: "success" | "error" | "info"; children: React.ReactNode }) {
  const tones = {
    success: "border-[#5b8a48] bg-me-secondary-100",
    error: "border-orange-600 bg-orange-50",
    info: "border-blue-600 bg-blue-50",
  };
  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`rounded-md border-l-4 px-4 py-3 text-sm ${tones[tone]}`}
    >
      {children}
    </div>
  );
}

export function StatusBadge({ status }: { status: ReleaseRow["status"] }) {
  // Symbol and words, so status never depends on colour alone.
  const [symbol, label, tone] = {
    approved: ["✓", "Approved", "border-[#5b8a48] bg-me-secondary-100 text-[#24491a]"],
    available: ["○", "Available for review", "border-blue-300 bg-blue-50 text-blue-900"],
    unavailable: ["✕", "Unavailable", "border-orange-300 bg-orange-50 text-orange-900"],
  }[status];
  return (
    <span
      className={`inline-flex items-center gap-1.5 rounded-full border px-2.5 py-0.5 text-xs font-semibold ${tone}`}
    >
      <span aria-hidden="true">{symbol}</span>
      {label}
    </span>
  );
}
