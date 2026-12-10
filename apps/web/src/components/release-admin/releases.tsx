import {
  ACTIONS,
  ADMIN_PATH,
  PROFILE,
  type AdminState,
  type Notice,
  type ReleaseRow,
} from "../../utilties/release-approvals/contract";
import { card, confirmHref, danger, link, Message, primary, sandboxHref, secondary, Shell, StatusBadge } from "./ui";

export type Query = Record<string, string | string[] | undefined>;
type SignedIn = Extract<AdminState, { kind: "signed-in" }>;

const notices: Record<Notice, ["success" | "error" | "info", string]> = {
  approved: [
    "success",
    "Approval saved. It applies to every subscribed client on the supported profile, and can take a feed refresh to appear.",
  ],
  revoked: ["success", "Approval revoked. Subscribed clients can take a feed refresh to drop the release."],
  "signed-out": ["info", "You have signed out."],
  "invalid-login": ["error", "Sign in failed. Check the password and try again."],
  "rate-limited": ["error", "Too many sign-in attempts. Wait a few minutes before trying again."],
  "session-expired": ["error", "Your session has ended. Sign in again. Nothing was changed."],
  conflict: [
    "error",
    "This release changed since you loaded it, so nothing was saved. Check its current state and try again.",
  ],
  "validation-failed": [
    "error",
    "Validation failed, so nothing was changed. Check the release below before trying again.",
  ],
  unavailable: ["error", "The release or the approval service is unavailable. Nothing was changed."],
};

function NoticeMessage({ query, releases = [] }: { query: Query; releases?: ReleaseRow[] }) {
  const key = String(query.notice);
  if (!Object.hasOwn(notices, key)) return null;
  const [tone, text] = notices[key as Notice];
  // Only name versions we actually list, never arbitrary text from the URL.
  const version = releases.find((row) => row.version === query.version)?.version;
  return (
    <Message tone={tone}>
      {version ? <strong>{version}: </strong> : null}
      {text}
    </Message>
  );
}

export function AdminPage({ state, query }: { state: AdminState; query: Query }) {
  if (state.kind === "unconfigured") {
    return (
      <Shell>
        <div className={card}>
          <h1 className="text-xl font-semibold">Release approvals are not set up</h1>
          <p className="mt-2 text-sm">
            A password, session key or approval database is missing from this deployment, so nothing can be viewed or
            changed. See <code>docs/release-approval-worker.md</code>.
          </p>
        </div>
      </Shell>
    );
  }

  if (state.kind === "signed-out") {
    return (
      <Shell>
        <div className="mx-auto flex w-full max-w-sm flex-col gap-4 pt-6">
          <NoticeMessage query={query} />
          <form method="post" action={ACTIONS.login} className={`${card} flex flex-col gap-4`}>
            <h1 className="text-xl font-semibold">Operator sign in</h1>
            <label className="flex flex-col gap-1 text-sm font-medium">
              Release operator password
              <input
                type="password"
                name="password"
                required
                autoComplete="current-password"
                className="rounded-md border border-gray-500 px-3 py-2 text-base font-normal"
              />
            </label>
            <button type="submit" className={primary}>
              Sign in
            </button>
          </form>
        </div>
      </Shell>
    );
  }

  const approving = state.releases.find((row) => row.version === query.approve);
  const revoking = state.releases.find((row) => row.version === query.revoke);
  const asked = query.approve ?? query.revoke;
  const confirm =
    approving?.canApprove && approving.fingerprint ? (
      <ApproveConfirm row={approving} csrfToken={state.csrfToken} />
    ) : revoking?.canRevoke ? (
      <RevokeConfirm row={revoking} csrfToken={state.csrfToken} />
    ) : null;

  return (
    <Shell csrfToken={state.csrfToken}>
      <NoticeMessage query={query} releases={state.releases} />
      {confirm ?? (
        <>
          {asked ? <Message tone="error">That action is no longer available for that release.</Message> : null}
          <ReleaseList state={state} />
        </>
      )}
    </Shell>
  );
}

function ReleaseList({ state }: { state: SignedIn }) {
  return (
    <>
      <div>
        <h1 className="text-2xl font-semibold">Releases</h1>
        <p className="mt-1 max-w-2xl text-sm text-slate-700">
          Publishing a release makes it eligible for review. Approving it makes it selectable by every subscribed client
          on profile <code className="font-semibold">{PROFILE}</code>, after their next feed refresh.
        </p>
      </div>
      {state.discoveryError ? (
        <Message tone="error">
          <strong>Could not check for published releases.</strong> The list may be incomplete. Approved releases are
          still shown. <span className="mt-1 block break-words text-slate-700">{state.discoveryError}</span>
        </Message>
      ) : null}
      {state.releases.length ? (
        <ul className="divide-y divide-me-200 overflow-hidden rounded-lg border border-me-200 bg-white">
          {state.releases.map((row) => (
            <Release key={row.version} row={row} />
          ))}
        </ul>
      ) : (
        <p className={`${card} text-sm`}>
          No releases to show. Published releases appear here once they are discovered.
        </p>
      )}
    </>
  );
}

function reviewed(iso: string) {
  const date = new Date(iso);
  return Number.isNaN(date.getTime()) ? iso : `${date.toISOString().slice(0, 16).replace("T", " ")} UTC`;
}

function Release({ row }: { row: ReleaseRow }) {
  const id = `release-${row.version}`;
  const approveable = row.canApprove && row.fingerprint;
  return (
    <li aria-labelledby={id} className="flex flex-col gap-3 p-4 sm:flex-row sm:items-start sm:justify-between">
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <h2 id={id} className="break-all text-lg font-semibold tabular-nums">
            {row.version}
          </h2>
          <StatusBadge status={row.status} />
        </div>
        {row.reason ? <p className="mt-2 max-w-xl break-words text-sm">{row.reason}</p> : null}
        {row.canRevoke && row.status !== "approved" ? (
          <p className="mt-1 text-sm font-medium text-orange-900">An approval is still saved for this release.</p>
        ) : null}
        {row.reviewedAt ? (
          <p className="mt-1 text-xs text-gray-600">
            {row.revoked ? "Revoked" : "Approved"} <time dateTime={row.reviewedAt}>{reviewed(row.reviewedAt)}</time>
            {row.reviewedBy ? ` by ${row.reviewedBy}` : null}
          </p>
        ) : row.revoked ? (
          <p className="mt-1 text-xs text-gray-600">Previously revoked</p>
        ) : null}
        {row.notes ? <p className="mt-1 max-w-xl whitespace-pre-line break-words text-sm">{row.notes}</p> : null}
      </div>
      <div className="flex shrink-0 flex-wrap gap-2">
        {row.canTest ? (
          <a href={sandboxHref(row.version)} className={secondary}>
            Test<span className="sr-only"> {row.version}</span> in sandbox
          </a>
        ) : null}
        {approveable ? (
          <a href={confirmHref("approve", row.version)} className={primary}>
            Approve<span className="sr-only"> {row.version}</span>…
          </a>
        ) : null}
        {row.canRevoke ? (
          <a href={confirmHref("revoke", row.version)} className={danger}>
            Revoke approval<span className="sr-only"> for {row.version}</span>…
          </a>
        ) : null}
      </div>
    </li>
  );
}

function ReleaseFacts({ row }: { row: ReleaseRow }) {
  const facts = [
    ["Version", row.version],
    ["Subscriber profile", PROFILE],
    ["Build", row.buildId],
    ["Runtime API", row.runtimeApiVersion],
    ["React", row.reactMajor],
    ["Fingerprint", row.fingerprint],
  ];
  return (
    <dl className="grid gap-x-4 gap-y-1 rounded-md bg-gray-100 p-3 text-sm sm:grid-cols-[10rem_1fr]">
      {facts.map(([term, value]) =>
        value === null ? null : (
          <div key={term} className="contents">
            <dt className="text-gray-600">{term}</dt>
            <dd className="break-all font-mono">{value}</dd>
          </div>
        )
      )}
    </dl>
  );
}

function Check({ name, children }: { name: string; children: React.ReactNode }) {
  return (
    <label className="flex gap-3 text-sm">
      <input type="checkbox" name={name} required className="mt-0.5 h-4 w-4 shrink-0 accent-me-700" />
      <span>{children}</span>
    </label>
  );
}

function Hidden({ row, csrfToken }: { row: ReleaseRow; csrfToken: string }) {
  return (
    <>
      <input type="hidden" name="csrf" value={csrfToken} />
      <input type="hidden" name="version" value={row.version} />
      <input type="hidden" name="expectedRevision" value={row.revision} />
    </>
  );
}

function ApproveConfirm({ row, csrfToken }: { row: ReleaseRow; csrfToken: string }) {
  return (
    <form method="post" action={ACTIONS.approve} className={`${card} flex flex-col gap-4`}>
      <h1 className="text-2xl font-semibold">Approve {row.version}</h1>
      <p className="text-sm">
        Approval applies to <strong>every subscribed client</strong> using the supported profile{" "}
        <code className="font-semibold">{PROFILE}</code>. It can take a feed refresh to appear.
      </p>
      <ReleaseFacts row={row} />
      {row.canTest ? (
        <p className="text-sm">
          Not tested yet? Open this exact version in the{" "}
          <a href={sandboxHref(row.version, "manifest")} className={link}>
            Manifest Editor sandbox
          </a>{" "}
          or the{" "}
          <a href={sandboxHref(row.version, "exhibition")} className={link}>
            Exhibition Editor sandbox
          </a>
          .
        </p>
      ) : null}
      <fieldset className="flex flex-col gap-3">
        <legend className="mb-3 text-sm font-semibold">Confirm your testing (both are required)</legend>
        <Check name="testedManifestEditor">
          I tested <strong>{row.version}</strong> in <strong>Manifest Editor</strong> against profile {PROFILE}.
        </Check>
        <Check name="testedExhibitionEditor">
          I tested <strong>{row.version}</strong> in <strong>Exhibition Editor</strong> against profile {PROFILE}.
        </Check>
      </fieldset>
      <fieldset className="flex flex-col gap-3 text-sm">
        <legend className="mb-1 font-semibold">Review record</legend>
        <p id="record-hint" className="text-gray-600">
          Both are published in the public feed, so leave out anything private.
        </p>
        <label className="flex flex-col gap-1 font-medium">
          Your name
          <input
            name="reviewedBy"
            required
            maxLength={100}
            autoComplete="name"
            aria-describedby="record-hint"
            className="rounded-md border border-gray-500 bg-white px-3 py-2 font-normal"
          />
        </label>
        <label className="flex flex-col gap-1 font-medium">
          Notes (optional)
          <textarea
            name="notes"
            rows={3}
            maxLength={1000}
            aria-describedby="record-hint"
            className="rounded-md border border-gray-500 bg-white px-3 py-2 font-normal"
          />
        </label>
      </fieldset>
      <Hidden row={row} csrfToken={csrfToken} />
      <input type="hidden" name="fingerprint" value={row.fingerprint ?? ""} />
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={primary}>
          Approve {row.version}
        </button>
        <a href={ADMIN_PATH} className={secondary}>
          Cancel
        </a>
      </div>
    </form>
  );
}

function RevokeConfirm({ row, csrfToken }: { row: ReleaseRow; csrfToken: string }) {
  return (
    <form method="post" action={ACTIONS.revoke} className={`${card} flex flex-col gap-4`}>
      <h1 className="text-2xl font-semibold">Revoke approval for {row.version}</h1>
      <div className="rounded-md border-l-4 border-orange-600 bg-orange-50 px-4 py-3 text-sm">
        <ul className="list-disc space-y-1 pl-4">
          <li>This affects every subscribed client, and takes effect when their feed refreshes.</li>
          <li>Clients may have pinned this release. Their new editor sessions can then fail.</li>
          <li>Sessions that are already open keep the version they loaded.</li>
          <li>The same validated release can be approved again after review.</li>
        </ul>
      </div>
      <ReleaseFacts row={row} />
      <Check name="confirm">
        I understand, and want to revoke approval for <strong>{row.version}</strong>.
      </Check>
      <Hidden row={row} csrfToken={csrfToken} />
      <div className="flex flex-wrap gap-2">
        <button type="submit" className={primary}>
          Revoke approval
        </button>
        <a href={ADMIN_PATH} className={secondary}>
          Cancel
        </a>
      </div>
    </form>
  );
}
