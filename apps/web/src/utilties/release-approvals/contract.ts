// Shared contract between the release approval server, the admin UI and the sandbox frame.
// Safe to import from client components: types and constants only.

export const PROFILE = "default/1";

export const ADMIN_PATH = "/admin/editor-releases";
export const SANDBOX_PATH = "/admin/editor-releases/sandbox";
export const SANDBOX_FRAME_PATH = "/sandbox/editor-frame";

/** All actions are plain HTML form POSTs that answer with a 303 back to an admin page. */
export const ACTIONS = {
  /** password */
  login: "/api/admin/editor-releases/login",
  /** csrf */
  logout: "/api/admin/editor-releases/logout",
  /** csrf, version, expectedRevision, fingerprint, testedManifestEditor=on, testedExhibitionEditor=on, reviewedBy, notes (optional) */
  approve: "/api/admin/editor-releases/approve",
  /** csrf, version, expectedRevision, confirm=on */
  revoke: "/api/admin/editor-releases/revoke",
} as const;

/** Arrives as `?notice=` (and `?version=` where relevant) on ADMIN_PATH. */
export type Notice =
  | "approved"
  | "revoked"
  | "signed-out"
  | "invalid-login"
  | "rate-limited"
  | "session-expired"
  | "conflict"
  | "validation-failed"
  | "unavailable";

export type SandboxPreset = "manifest" | "exhibition" | "collection";

export interface ReleaseRow {
  version: string;
  status: "available" | "approved" | "unavailable";
  /** Why the release is unavailable, in words an operator can act on. */
  reason: string | null;
  /** Send back as expectedRevision. 0 means no saved decision yet. */
  revision: number;
  /** Send back on approve, so the operator approves exactly what they were shown. */
  fingerprint: string | null;
  buildId: string | null;
  runtimeApiVersion: number | null;
  reactMajor: number | null;
  /** ISO timestamp of the last approve or revoke. */
  reviewedAt: string | null;
  /** Who approved it and their notes, while the approval stands. Both are public in the feed. */
  reviewedBy: string | null;
  notes: string | null;
  /** True once an operator has approved and then revoked this release. */
  revoked: boolean;
  canApprove: boolean;
  canRevoke: boolean;
  /** The sandbox can load this release. Independent of approval. */
  canTest: boolean;
}

export type AdminState =
  /** Secrets or database are missing: fail closed. */
  | { kind: "unconfigured" }
  | { kind: "signed-out" }
  | {
      kind: "signed-in";
      csrfToken: string;
      /** Semver order, newest first. */
      releases: ReleaseRow[];
      /** Set when release discovery failed; approved releases are still listed. */
      discoveryError: string | null;
    };

/** postMessage from the sandboxed frame to the admin page. The frame has an opaque origin, so check event.source. */
export interface SandboxMessage {
  source: "me-release-sandbox";
  status: "loading" | "ready" | "error";
  version: string;
  preset: SandboxPreset;
  message?: string;
}
