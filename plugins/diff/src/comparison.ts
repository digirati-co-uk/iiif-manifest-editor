import {
  diffNormalized,
  diffToUnifiedDiff,
  diffToVaultActions,
  type DiffState,
  type ManifestDiff,
  type ResourceChange,
  type ResourceIdentity,
} from "@iiif/helpers/diff";
import { normalize } from "@iiif/parser";
import { isReference } from "./refs";

/** Normalize exported documents independently: never compare a whole editor Vault. */
export function normalizeDocument(document: unknown) {
  if (!document || typeof document !== "object") throw new Error("The source must be a IIIF JSON resource.");
  const state = normalize(structuredClone(document) as Parameters<typeof normalize>[0]);
  const resource = state.resource as ResourceIdentity;
  if (!resource?.id || !["Manifest", "Collection", "Canvas"].includes(resource.type)) {
    throw new Error("The source must be a IIIF Manifest, Collection or Canvas.");
  }
  return { state: { entities: state.entities, mapping: state.mapping } as DiffState, resource, document };
}

export function compareDocuments(
  source: { state: DiffState; resource: ResourceIdentity },
  currentDocument: unknown,
  ignoreOrder = false
) {
  const current = normalizeDocument(currentDocument);
  const diff = diffNormalized(source.state, current.state, { arrayOrder: ignoreOrder ? "unordered" : "ordered" });
  // With different root IDs a patch against either root would omit the other document.
  const sameRoot = source.resource.id === current.resource.id && source.resource.type === current.resource.type;
  const patch = sameRoot ? diffToUnifiedDiff(source.state, diff, current.resource) : null;
  return { diff, patch, sameRoot, current: current.state };
}

export async function fetchSource(url: string, signal: AbortSignal) {
  const parsed = new URL(url);
  if (parsed.protocol !== "https:" && parsed.protocol !== "http:") throw new Error("Enter an HTTP or HTTPS URL.");
  const response = await fetch(parsed.href, {
    signal,
    cache: "no-cache",
    headers: { Accept: "application/ld+json, application/json" },
  });
  if (!response.ok) throw new Error(`Unable to load source: HTTP ${response.status}.`);
  const document = await response.json();
  // HTTP development hosts may lack Web Crypto. Never reuse history across unverified reloads.
  if (!globalThis.crypto?.subtle)
    return { ...normalizeDocument(document), version: globalThis.crypto?.randomUUID?.() ?? String(Date.now()) };
  const digest = await crypto.subtle.digest("SHA-256", new TextEncoder().encode(JSON.stringify(document)));
  return { ...normalizeDocument(document), version: Array.from(new Uint8Array(digest)).join(".") };
}

// Restore just this membership, anchoring insertions to the next surviving sibling.
function restoreReference(parent: ResourceChange, resource: ResourceIdentity): ResourceChange | undefined {
  const before = parent.before.exists ? parent.before.value : undefined;
  const after = parent.after.exists ? parent.after.value : undefined;
  const matches = (item: unknown) => isReference(item) && item.id === resource.id && item.type === resource.type;
  if (!Array.isArray(before) && !Array.isArray(after)) {
    return matches(before) !== matches(after) ? parent : undefined;
  }
  const source = Array.isArray(before) ? before : [];
  const current = Array.isArray(after) ? after : [];
  if (source.some(matches) === current.some(matches)) return;
  const restored = current.filter((item) => !matches(item));
  source.forEach((item, index) => {
    if (!matches(item)) return;
    let at = -1;
    for (const next of source.slice(index + 1)) {
      if (!isReference(next) || matches(next)) continue;
      at = restored.findIndex((ref) => isReference(ref) && ref.id === next.id && ref.type === next.type);
      if (at >= 0) break;
    }
    restored.splice(at < 0 ? restored.length : at, 0, item);
  });
  return {
    ...parent,
    before: restored.length || parent.before.exists ? { exists: true, value: restored } : parent.before,
  };
}

/** Keep the exact partial edit for redo, including the removed resource's painting content. */
export function undoDiff(diff: ManifestDiff, change: ResourceChange): ManifestDiff {
  const selected = new Map([[change.id, change]]);
  if (!change.path.length) {
    const entities = new Map(
      diff.changes.filter((c) => !c.path.length && c.kind === change.kind).map((c) => [c.resource.id, c])
    );
    const visit = (value: unknown, keepShared = false) => {
      if (!value || typeof value !== "object") return;
      if (isReference(value)) {
        const child = entities.get(value.id);
        if (keepShared && child && child !== change && selected.delete(child.id)) {
          // Other added resources still use this descendant (for example a shared image).
          if (child.after.exists) visit(child.after.value, true);
        } else if (!keepShared && child && !selected.has(child.id)) {
          selected.set(child.id, child);
          visit(child.before.exists ? child.before.value : child.after.exists ? child.after.value : undefined);
        }
      }
      Object.values(value).forEach((item) => visit(item, keepShared));
    };
    visit(change.before.exists ? change.before.value : change.after.exists ? change.after.value : undefined);
    for (const other of diff.changes) {
      if (change.kind === "add" && !selected.has(other.id) && other.after.exists) {
        visit(other.after.value, true);
      }
      if (!other.path.length) continue;
      const parent = restoreReference(other, change.resource);
      if (parent) selected.set(parent.id, parent);
    }
  }
  const changes = [...selected.values()];
  const resources = new Set(changes.map((c) => c.resource.id));
  return { ...diff, changes, mappings: diff.mappings.filter((m) => resources.has(m.id)) };
}

export function undoActions(current: DiffState, edit: ManifestDiff) {
  return diffToVaultActions(current, edit, { direction: "reverse" });
}

/** Vault actions that put an undone change back. Throws if the editor no longer holds the source value. */
export function redoActions(current: DiffState, entry: { diff: ManifestDiff; changeIds: string[] }) {
  return diffToVaultActions(current, entry.diff, { direction: "forward", changeIds: entry.changeIds });
}
