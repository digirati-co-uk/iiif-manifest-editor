import { normalizeDocument, fetchSource } from "./comparison";
import { createStore } from "zustand/vanilla";
import { loadUndone, saveUndone, type UndoneEntry } from "./undone";

export type DiffView = "changes" | "visual" | "unified";

export type Source = ReturnType<typeof normalizeDocument> & { url: string; version?: string; name?: string };

export function createDiffStore(initialUrl: string) {
  const key = `manifest-editor:diff:baseline:${initialUrl}`;
  let saved: Source | undefined;
  try {
    const raw = globalThis.localStorage?.getItem(key);
    if (raw) {
      const { document, url, name } = JSON.parse(raw);
      if (typeof name === "string" && url.startsWith("snapshot:"))
        saved = { ...normalizeDocument(document), url, name };
    }
  } catch {
    // Corrupt or unavailable browser storage should not prevent URL comparisons.
  }
  let request: AbortController | undefined;
  let autoloaded = false;
  return createStore<{
    url: string;
    source?: Source;
    saved?: Source;
    setBaseline: (document: unknown, name?: string) => void;
    useSaved: () => void;
    forgetSaved: () => void;
    loading: boolean;
    error?: string;
    selected?: string;
    selectionTick: number;
    /** Feedback from the last undo, when it could not be applied. */
    notice?: string;
    groupRepeats: boolean;
    ignoreOrder: boolean;
    view: DiffView;
    /** Changes undone in this document, persisted so they can be redone after a reload. */
    undone: UndoneEntry[];
    addUndone: (entry: UndoneEntry) => void;
    removeUndone: (id: string) => void;
    update: (
      value: Partial<{
        url: string;
        error: string | undefined;
        selected: string;
        selectionTick: number;
        notice: string | undefined;
        groupRepeats: boolean;
        ignoreOrder: boolean;
        view: DiffView;
      }>
    ) => void;
    /** Fetch the source. Silent loads never surface an error: an unresolvable source just stays unloaded. */
    load: (options?: { silent?: boolean }) => Promise<void>;
    /** Try the initial URL once per store. Failures are swallowed. */
    autoload: () => Promise<void>;
    cancel: () => void;
  }>((set, get) => ({
    url: initialUrl,
    selectionTick: 0,
    saved,
    setBaseline: (document, name) => {
      get().cancel();
      const now = new Date();
      const url = "snapshot:" + now.toISOString();
      try {
        const source = { ...normalizeDocument(document), url, name: name || "Snapshot · " + now.toLocaleString() };
        let notice;
        try {
          localStorage.setItem(key, JSON.stringify({ document, url, name: source.name }));
        } catch {
          notice = "Browser storage unavailable or full. This baseline is available for this session only.";
        }
        set({ saved: source, source, selected: undefined, error: undefined, notice });
      } catch (error) {
        set({ error: error instanceof Error ? error.message : "Unable to read baseline." });
      }
    },
    useSaved: () => {
      get().cancel();
      set({ source: get().saved, selected: undefined, error: undefined, notice: undefined });
    },
    forgetSaved: () => {
      try {
        localStorage.removeItem(key);
      } catch {
        set({ error: "Unable to remove the saved baseline." });
        return;
      }
      set({ saved: undefined, source: get().source === get().saved ? undefined : get().source });
    },
    loading: false,
    groupRepeats: true,
    ignoreOrder: false,
    view: "changes",
    undone: loadUndone(initialUrl),
    addUndone: (entry) => {
      const undone = [...get().undone, entry];
      saveUndone(initialUrl, undone);
      set({ undone });
    },
    removeUndone: (id) => {
      const undone = get().undone.filter((entry) => entry.id !== id);
      saveUndone(initialUrl, undone);
      set({ undone });
    },
    update: (value) => set(value),
    cancel: () => {
      request?.abort();
      request = undefined;
      // An interrupted automatic attempt may be retried the next time the panel opens.
      if (!get().source) autoloaded = false;
      set({ loading: false });
    },
    autoload: async () => {
      if (autoloaded || get().source || get().loading) return;
      autoloaded = true;
      if (!/^https?:\/\//i.test(get().url.trim())) return;
      await get().load({ silent: true });
    },
    load: async ({ silent = false } = {}) => {
      request?.abort();
      const controller = new AbortController();
      request = controller;
      const url = get().url.trim();
      // Keep the last successful comparison visible while loading a replacement.
      set({ loading: true, error: undefined, notice: undefined });
      try {
        const source = await fetchSource(url, controller.signal);
        if (request === controller) set({ source: { ...source, url }, selected: undefined, loading: false });
      } catch (error) {
        if (request === controller) {
          set({
            loading: false,
            error: silent ? undefined : error instanceof Error ? error.message : "Unable to load source.",
          });
        }
      }
    },
  }));
}

// State belongs to one editor Vault and root; no source leaks between projects.
const stores = new WeakMap<object, Map<string, ReturnType<typeof createDiffStore>>>();
export function getDiffStore(vault: object, id: string) {
  let resources = stores.get(vault);
  if (!resources) {
    resources = new Map();
    stores.set(vault, resources);
  }
  let store = resources.get(id);
  if (!store) {
    store = createDiffStore(id);
    resources.set(id, store);
  }
  return store;
}
