import { create } from "zustand";
import { persist } from "zustand/middleware";
import type { ExhibitionPreviewField } from "./exhibition-preview-field";

type ActiveField = {
  field: ExhibitionPreviewField;
  /** The resource open in the editor for this field. */
  editorId: string | null;
  openedAt: number;
};

/** Opening a field can move the editor and its focus more than once, as presets redirect to the panel that holds it. */
export const SETTLE_MS = 1500;

export const isSettling = (active: ActiveField, now = Date.now()) => now - active.openedAt < SETTLE_MS;

/** The highlight stays while the editor stays where the field put it. Returns null once the user moves on. */
export function followEditor(
  active: ActiveField | null,
  editorId: string | null,
  now = Date.now()
): ActiveField | null {
  if (!active || active.editorId === editorId) return active;
  return isSettling(active, now) ? { ...active, editorId } : null;
}

/**
 * Follows what is being typed in: a field the preview knows takes the highlight, and leaving it removes it.
 * `field` is what the focused element edits, or null when it edits nothing the preview shows.
 */
export function followFocus(
  active: ActiveField | null,
  field: ExhibitionPreviewField | null,
  editorId: string | null,
  now = Date.now()
): ActiveField | null {
  if (field) {
    if (active && active.field.resource.id === field.resource.id && active.field.path === field.path) return active;
    // Opening a field may focus a neighbour before the field itself.
    if (active && isSettling(active, now)) return active;
    return { field, editorId, openedAt: 0 };
  }
  return active && isSettling(active, now) ? active : null;
}

/**
 * Held outside the preview panel, because opening a field can replace the panel around the preview.
 */
export const useExhibitionPreviewEditing = create<{
  enabled: boolean;
  outlines: boolean;
  active: ActiveField | null;
  setEnabled: (enabled: boolean) => void;
  setOutlines: (outlines: boolean) => void;
  setActive: (active: ActiveField | null) => void;
}>()(
  persist(
    (set) => ({
      // On from the start: nothing changes in the preview until something is hovered.
      enabled: true,
      outlines: false,
      active: null,
      setEnabled: (enabled) => set(enabled ? { enabled } : { enabled, active: null }),
      setOutlines: (outlines) => set({ outlines }),
      setActive: (active) => set({ active }),
    }),
    { name: "exhibition-preview-editing", partialize: ({ enabled, outlines }) => ({ enabled, outlines }) }
  )
);
