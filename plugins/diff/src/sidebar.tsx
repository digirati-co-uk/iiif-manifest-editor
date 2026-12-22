import { ActionButton, Sidebar, SidebarContent, SidebarHeader, Spinner } from "@manifest-editor/components";
import { useLayoutActions } from "@manifest-editor/shell";
import { useMemo, useState, useRef } from "react";
import { Collapsible } from "./collapsible";
import {
  ChangeLabel,
  CheckCircleIcon,
  CHEVRON,
  countKinds,
  DIFF_MAIN,
  RepeatTitle,
  KindDot,
  kindMeta,
  ReloadIcon,
  shortId,
  useDiff,
  type ChangeKind,
} from "./shared";

const PAD = 12;
const rule = "1px solid #e5e7eb";
const hairline = "1px solid #f3f4f6";

const inputClass =
  "min-w-0 flex-1 rounded-none border-0 border-b border-b-me-gray-500 bg-me-gray-100 px-2 py-1.5 text-sm text-gray-900 outline-0 placeholder:text-gray-400 focus:border-b-me-primary-500 focus:bg-[#ECEEF5] focus:ring-0";

function SourceBar({ state }: { state: ReturnType<typeof useDiff> }) {
  const [editing, setEditing] = useState(false);
  const fileInput = useRef<HTMLInputElement>(null);
  const [fileError, setFileError] = useState("");
  const readJson = (text: string, name: string) => {
    try {
      const document = JSON.parse(text);
      setFileError("");
      state.setBaseline(document, name);
      setEditing(false);
    } catch {
      setFileError("Could not read a JSON document.");
    }
  };
  const showForm = editing || !state.source || state.error;
  const submit = (event: React.FormEvent) => {
    event.preventDefault();
    setEditing(false);
    setFileError("");
    void state.load();
  };

  if (!showForm && state.source) {
    return (
      <div className="flex items-center gap-2 text-xs" style={{ padding: `8px ${PAD}px`, borderBottom: rule }}>
        <span className="shrink-0 font-medium uppercase tracking-wide text-gray-500">Source</span>
        <span className="min-w-0 flex-1 truncate text-gray-700" title={state.source.name || state.source.url}>
          {state.source.name || state.source.url.replace(/^https?:\/\//, "")}
        </span>
        <button
          type="button"
          className="shrink-0 rounded px-1 text-me-700 hover:bg-me-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-me-primary-500"
          onClick={() => {
            setEditing(true);
            setFileError("");
          }}
        >
          Change
        </button>
      </div>
    );
  }

  return (
    <form onSubmit={submit} className="flex flex-col gap-2" style={{ padding: `12px ${PAD}px`, borderBottom: rule }}>
      <label htmlFor="diff-source-url" className="text-xs font-medium uppercase tracking-wide text-gray-500">
        Source to compare against
      </label>
      <div className="flex items-stretch gap-2">
        <input
          id="diff-source-url"
          type="url"
          required
          value={state.url}
          onChange={(event) => state.update({ url: event.target.value })}
          onPaste={(event) => {
            const value = event.clipboardData.getData("text").trim();
            if (value.startsWith("{")) {
              event.preventDefault();
              readJson(value, "Pasted JSON");
            }
          }}
          placeholder="Source URL or paste JSON"
          className={inputClass}
        />
        <ActionButton primary type="submit" isDisabled={state.loading} className="justify-center px-3">
          {state.loading ? <Spinner className="size-3.5" /> : "Compare"}
        </ActionButton>
      </div>
      <div className="flex flex-wrap items-center gap-2 text-xs text-me-700">
        <button
          type="button"
          className="rounded bg-me-gray-100 px-2 py-1.5"
          onClick={() => {
            state.setBaseline(state.exportCurrent());
            setEditing(false);
          }}
        >
          Use current as baseline
        </button>
        <button type="button" className="underline" onClick={() => fileInput.current?.click()}>
          Load JSON file
        </button>
        <input
          hidden
          type="file"
          ref={fileInput}
          accept=".json,.jsonld,application/json,application/ld+json"
          aria-label="Load JSON file"
          onChange={async (event) => {
            const file = event.target.files?.[0];
            event.target.value = "";
            if (!file) return;
            try {
              readJson(await file.text(), file.name);
            } catch {
              setFileError("Could not read a JSON document from this file.");
            }
          }}
        />
        {state.source && (
          <button
            type="button"
            onClick={() => {
              state.update({ error: undefined, url: state.source?.name ? state.url : state.source?.url });
              setEditing(false);
            }}
          >
            Cancel
          </button>
        )}
      </div>
      {state.saved && (
        <div className="flex items-center gap-2 text-xs text-gray-600">
          <button
            type="button"
            className="min-w-0 flex-1 truncate text-start underline"
            onClick={() => {
              state.useSaved();
              setEditing(false);
            }}
          >
            Use saved baseline · {state.saved.name}
          </button>
          <button type="button" onClick={state.forgetSaved}>
            Forget
          </button>
        </div>
      )}
      <p className="m-0 text-xs text-gray-500">
        A snapshot or imported JSON replaces the saved baseline for this document in this browser.
      </p>
      {fileError && (
        <p role="alert" className="m-0 text-xs text-red-700">
          {fileError}
        </p>
      )}
      {state.error ? (
        <p role="alert" className="m-0 text-xs text-red-700">
          {state.error} {state.source && "Still comparing with the previous baseline."}
        </p>
      ) : state.loading ? (
        <p className="m-0 text-xs text-gray-500">Looking for source…</p>
      ) : (
        <p className="m-0 text-xs text-gray-500">Remote sources must allow cross-origin requests.</p>
      )}
    </form>
  );
}

function Summary({
  state,
  filter,
  setFilter,
}: {
  state: ReturnType<typeof useDiff>;
  filter?: ChangeKind;
  setFilter: (kind?: ChangeKind) => void;
}) {
  const counts = useMemo(() => countKinds(state.changes), [state.changes]);
  const kinds = (Object.keys(kindMeta) as ChangeKind[]).filter((kind) => counts[kind] > 0);
  return (
    <div className="flex flex-col gap-2" style={{ padding: `8px ${PAD}px`, borderBottom: rule }}>
      <div className="flex min-h-6 flex-wrap items-center gap-x-3 gap-y-1 text-xs text-gray-700" aria-live="polite">
        {kinds.length === 0 ? (
          <span className="flex items-center gap-1.5 text-green-700">
            <CheckCircleIcon className="size-4" /> No differences
          </span>
        ) : (
          kinds.map((kind) => (
            <button
              type="button"
              key={kind}
              aria-pressed={filter === kind}
              onClick={() => setFilter(filter === kind ? undefined : kind)}
              className={`flex items-center gap-1.5 rounded px-1 py-0.5 ${filter === kind ? "bg-me-50 ring-1 ring-me-500" : "hover:bg-me-gray-100"}`}
            >
              <KindDot kind={kind} />
              <span className="font-semibold tabular-nums text-gray-900">{counts[kind]}</span>
              {kindMeta[kind].label.toLowerCase()}
            </button>
          ))
        )}
        {state.hasRepeats && (
          <label className="flex cursor-pointer items-center gap-1.5 whitespace-nowrap text-gray-600 select-none">
            <input
              type="checkbox"
              className="size-3.5 rounded accent-me-600"
              checked={state.groupRepeats}
              onChange={(event) => state.update({ groupRepeats: event.target.checked })}
            />
            Group repeats
          </label>
        )}
        <label className="ml-auto flex cursor-pointer items-center gap-1.5 whitespace-nowrap text-gray-600 select-none">
          <input
            type="checkbox"
            className="size-3.5 rounded accent-me-600"
            checked={state.ignoreOrder}
            onChange={(event) => state.update({ ignoreOrder: event.target.checked })}
          />
          Ignore order
        </label>
      </div>
      {!state.sameRoot && (
        <p className="m-0 rounded border border-solid border-amber-200 bg-amber-50 px-2 py-1.5 text-xs text-amber-800">
          Root IDs differ, so resources match by type and ID. Unified export is unavailable.
        </p>
      )}
    </div>
  );
}

export function DiffSidebar() {
  const state = useDiff();
  const actions = useLayoutActions();
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<ChangeKind>();
  const groups = useMemo(() => {
    const needle = query.trim().toLowerCase();
    if (!needle && !filter) return state.groups;
    return state.groups
      .map((group) => ({
        ...group,
        rows: group.rows.filter(
          (change) =>
            (!filter || change.kind === filter) &&
            [change.resource.id, change.resource.type, change.path.join("."), change.path.join("/")].some((text) =>
              text.toLowerCase().includes(needle)
            )
        ),
      }))
      .filter((group) => group.rows.length);
  }, [state.groups, query, filter]);
  const matches = useMemo(() => groups.flatMap((group) => group.rows), [groups]);
  const position = matches.findIndex((change) => change.id === state.selected);
  const select = (id: string) => {
    state.update({
      selected: id,
      view: state.view === "unified" ? "changes" : state.view,
      selectionTick: state.selectionTick + 1,
    });
    actions.centerPanel.open({ id: DIFF_MAIN, stacked: true });
  };
  const move = (offset: number) => {
    const start = position < 0 && offset < 0 ? 0 : position;
    select(matches[(start + offset + matches.length) % matches.length]!.id);
  };
  const error = state.comparison?.error;

  return (
    <Sidebar>
      <SidebarHeader
        title="Diff"
        actions={[
          {
            id: "diff-reload",
            icon: state.loading ? <Spinner /> : <ReloadIcon />,
            title: "Reload source",
            disabled: state.loading || !!state.source?.name || !state.url.trim(),
            onClick: () => void state.load(),
          },
        ]}
      />
      <SidebarContent>
        <SourceBar state={state} />
        {error && (
          <p role="alert" className="m-0 text-xs text-red-700" style={{ padding: `8px ${PAD}px` }}>
            {error}
          </p>
        )}
        {state.source && !error && <Summary state={state} filter={filter} setFilter={setFilter} />}
        {state.changes.length > 0 && (
          <div className="flex flex-col gap-2 text-xs" style={{ padding: "8px 12px", borderBottom: rule }}>
            <input
              className={inputClass}
              type="search"
              aria-label="Search changes"
              placeholder="Resource ID, type or property"
              value={query}
              onChange={(event) => setQuery(event.target.value)}
              onKeyDown={(event) => {
                if (event.key === "Enter" && matches.length) move(event.shiftKey ? -1 : 1);
              }}
            />
            <div className="flex items-center gap-2 text-gray-700">
              <span aria-live="polite" className="mr-auto tabular-nums">
                {matches.length
                  ? position < 0
                    ? matches.length === 1
                      ? "1 match"
                      : `${matches.length} matches`
                    : `${position + 1} of ${matches.length}`
                  : "No matches"}
              </span>
              {(query || filter) && (
                <button
                  type="button"
                  className="underline"
                  onClick={() => {
                    setFilter(undefined);
                    setQuery("");
                  }}
                >
                  Clear
                </button>
              )}
              <button type="button" disabled={!matches.length} onClick={() => move(-1)}>
                Previous
              </button>
              <button type="button" disabled={!matches.length} onClick={() => move(1)}>
                Next
              </button>
            </div>
          </div>
        )}
        {groups.map(({ key, repeated, rows: group }) => {
          const { resource } = group[0]!;
          return (
            <Collapsible
              key={key}
              defaultOpen={!repeated}
              style={{ borderBottom: rule }}
              reveal={
                (repeated && query.trim().length > 0) ||
                (group.some((change) => change.id === state.selected) && state.selectionTick + 1)
              }
              headerClassName="sticky top-0 z-[1] bg-gray-50/95 text-xs backdrop-blur"
              headerStyle={{ padding: `6px ${PAD}px`, borderBottom: hairline }}
              title={
                repeated ? (
                  <RepeatTitle change={group[0]!} count={group.length} />
                ) : (
                  <>
                    <span className="font-semibold text-gray-800">{resource.type}</span>
                    <span className="min-w-0 flex-1 truncate font-mono text-[11px] text-gray-500" title={resource.id}>
                      {shortId(resource.id)}
                    </span>
                    <span className="tabular-nums text-gray-400">{group.length}</span>
                  </>
                )
              }
            >
              <ul>
                {group.map((change) => {
                  const selected = state.selected === change.id;
                  return (
                    <li key={change.id}>
                      <button
                        type="button"
                        aria-pressed={selected}
                        title={kindMeta[change.kind].label}
                        onClick={() => select(change.id)}
                        className={`flex w-full items-center gap-2 border-0 py-1.5 text-start text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-me-primary-500 ${
                          selected ? "bg-me-50" : "bg-transparent hover:bg-me-gray-100"
                        }`}
                        style={{
                          // The selection bar sits in the gutter, so unselected rows keep the same text alignment.
                          padding: `6px ${PAD}px 6px ${PAD + CHEVRON - 2}px`,
                          borderLeft: `2px solid ${selected ? "#b84c74" : "transparent"}`,
                        }}
                      >
                        <KindDot kind={change.kind} />
                        <ChangeLabel change={change} repeated={repeated} />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </Collapsible>
          );
        })}
      </SidebarContent>
    </Sidebar>
  );
}
