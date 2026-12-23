import type { Reference } from "@iiif/presentation-3";
import { useEffect } from "react";
import { create } from "zustand";

const revealEvent = "manifest-editor:exhibition-preview:reveal";
const editorPanel = '[data-panel-id="@manifest-editor/editor"]';
const ringClass = "exhibition-preview-field-ring";
const textInput = '[contenteditable="true"], textarea, input[type="text"], input:not([type])';
const RING_MS = 1800;

type Reveal = {
  resource: Reference;
  path: string;
  language?: string;
  tourStep?: string;
  /** Look for the text body on the canvas instead of a field in the sidebar. */
  bodyId?: string;
};

type CenterRequest = { canvasId: string; bodyId?: string; language?: string };

/** Asks the canvas editor to switch to editing, for editors that keep their own Edit and Preview state. */
export const useExhibitionCenterRequest = create<{
  request: CenterRequest | null;
  open: (request: CenterRequest) => void;
  clear: () => void;
}>((set) => ({
  request: null,
  open: (request) => set({ request }),
  clear: () => set({ request: null }),
}));

export function revealExhibitionPreviewField(field: Reveal) {
  window.dispatchEvent(new CustomEvent(revealEvent, { detail: field }));
}

export function useExhibitionPreviewReveal() {
  useEffect(() => {
    let cancel = () => {};

    function reveal(event: Event) {
      cancel();
      cancel = waitForEditor((event as CustomEvent<Reveal>).detail);
    }

    window.addEventListener(revealEvent, reveal);
    return () => {
      window.removeEventListener(revealEvent, reveal);
      cancel();
    };
  }, []);
}

/** Selects everything in a field, so typing replaces it and a click places the cursor. */
function selectAll(input: HTMLElement) {
  if (input instanceof HTMLInputElement || input instanceof HTMLTextAreaElement) {
    input.select();
    return;
  }
  // Tiptap can overwrite a DOM-only selection on the next transaction.
  // Use the editor attached to its editable element when available.
  const tiptap = input as HTMLElement & { editor?: { commands: { selectAll: () => boolean } } };
  if (input.classList.contains("tiptap") && tiptap.editor?.commands.selectAll()) return;
  const range = document.createRange();
  range.selectNodeContents(input);
  const selection = window.getSelection();
  selection?.removeAllRanges();
  selection?.addRange(range);
}

/**
 * Draws attention to part of the editor. The ring is a separate element over the page, so that labels,
 * backgrounds and scrolling containers cannot clip it.
 */
export function showRing(target: HTMLElement) {
  const ring = document.createElement("div");
  ring.className = ringClass;
  ring.setAttribute("aria-hidden", "true");
  document.body.appendChild(ring);
  const until = performance.now() + RING_MS;
  let frame = 0;

  function follow() {
    const box = target.getBoundingClientRect();
    Object.assign(ring.style, {
      left: `${box.left - 4}px`,
      top: `${box.top - 4}px`,
      width: `${box.width + 8}px`,
      height: `${box.height + 8}px`,
    });
    if (performance.now() < until && target.isConnected) frame = requestAnimationFrame(follow);
    else ring.remove();
  }
  follow();

  return () => {
    cancelAnimationFrame(frame);
    ring.remove();
  };
}

function waitForEditor({ resource, path, language, tourStep, bodyId }: Reveal) {
  const [, property, segment, member] = path.split("/");
  const id = `container_${resource.id}_${resource.type}_${property}`;
  const expectsText =
    ["label", "summary", "requiredStatement", "rights", "value"].includes(property || "") ||
    (property === "metadata" && !!member);
  let frame = 0;
  let selectFrame = 0;
  let openingPanel = false;
  let removeRing = () => {};
  let openedMetadata = false;
  let openedStatement = false;
  let addedValue = false;

  function finish(section: HTMLElement, input?: HTMLElement | null) {
    observer.disconnect();
    cancelAnimationFrame(frame);
    clearTimeout(deadline);
    section.scrollIntoView({ block: "nearest", inline: "nearest" });
    if (input) {
      input.focus({ preventScroll: true });
      // Rich text editors place their own cursor as they take focus.
      selectFrame = requestAnimationFrame(() => selectAll(input));
    }
    removeRing = showRing(section);
  }

  function findOnCanvas(forceFallback: boolean) {
    const block = document.querySelector<HTMLElement>(`[data-preview-body="${CSS.escape(bodyId!)}"]`);
    const input = block?.querySelector<HTMLElement>(textInput);
    if (block && (input || forceFallback)) finish(block, input);
  }

  function findField(forceFallback = false) {
    if (bodyId) return findOnCanvas(forceFallback);
    const panels = Array.from(document.querySelectorAll<HTMLElement>(editorPanel));
    const panel = panels.find((panel) => panel.getClientRects().length);
    if (!panel) return;
    // Opening the sidebar resizes the iframe. Its responsive controls can restore
    // focus to the preview during that transition, undoing the field selection.
    if (!forceFallback && panel.closest(".transition-entering")) {
      openingPanel = true;
      schedule();
      return;
    }
    if (!forceFallback && openingPanel) {
      // Let the final iframe resize and its focus restoration commit first.
      openingPanel = false;
      schedule();
      return;
    }
    if (tourStep) {
      const card = panel.querySelector<HTMLElement>(`[data-exhibition-tour-step-id="${CSS.escape(tourStep)}"]`);
      if (card) return finish(card);
    }

    const byId = (value: string, root: ParentNode = panel) => root.querySelector<HTMLElement>(`#${CSS.escape(value)}`);
    let section = byId(id);
    let inputSection = expectsText ? section : null;
    if (property === "requiredStatement" && segment) {
      inputSection = byId(`${id}_${segment}`) ?? null;
      // The descriptive tab collapses an absent statement behind "Add new".
      // Expand it first, then let the next mutation reveal the requested language field.
      if (!inputSection && section && !openedStatement) {
        const addStatement = byId(`${resource.id}_${resource.type}_requiredStatement`, section);
        if (addStatement instanceof HTMLButtonElement) {
          openedStatement = true;
          addStatement.click();
          return;
        }
      }
      section = inputSection || section;
    }
    // The viewer sends the bare path only for “Add metadata row”. Let the sidebar
    // create and focus the row, disconnecting first so its mutations cannot add another.
    if (path === "/metadata" && section?.getClientRects().length) {
      // A repeated activation before typing should return to the pending row.
      const draft = section.querySelector<HTMLElement>("[data-metadata-draft]");
      if (draft) return finish(draft, draft.querySelector<HTMLElement>(textInput));
      const add = section.querySelector<HTMLButtonElement>("[data-metadata-add]");
      if (!add) return;
      finish(section);
      add.click();
      return;
    }
    if (property === "metadata" && segment !== undefined && member && section) {
      inputSection = null;
      const row = section.querySelector<HTMLElement>(`[data-metadata-index="${CSS.escape(segment)}"]`);
      if (row) {
        section = row;
        inputSection = byId(`${row.dataset.metadataId}_${member}_container`, row);
        if (!inputSection && !openedMetadata) {
          openedMetadata = true;
          row.querySelector<HTMLElement>("[data-metadata-edit]")?.click();
          return;
        }
      }
    }
    if (section?.getClientRects().length) {
      const languageGroup =
        language && inputSection?.querySelector(`[data-content-language="${CSS.escape(language)}"]`);
      const input = (languageGroup || inputSection)?.querySelector<HTMLElement>(textInput);
      // A blank field starts as a button. Pressing it gives the user somewhere to type.
      const add =
        expectsText && !input && !addedValue ? inputSection?.querySelector<HTMLElement>("[data-add-value]") : null;
      if (add) {
        addedValue = true;
        add.click();
        return;
      }
      if (input || forceFallback || !expectsText) {
        finish(section, input);
      }
    } else if (forceFallback) {
      const activePanel = panel.querySelector<HTMLElement>('[role="tabpanel"]:not([hidden])');
      finish(activePanel || panel);
    }
  }

  function schedule() {
    // A busy preview can mutate on every frame. Keep the pending lookup
    // instead of postponing it until the deadline.
    if (frame) return;
    // Wait for the editor to commit and for focus to settle after the click in the iframe.
    frame = requestAnimationFrame(() => {
      frame = requestAnimationFrame(() => {
        frame = 0;
        findField();
      });
    });
  }

  const observer = new MutationObserver(schedule);
  const deadline = setTimeout(() => {
    observer.disconnect();
    findField(true);
  }, 2000);
  observer.observe(document.body, { childList: true, subtree: true });
  schedule();

  return () => {
    observer.disconnect();
    cancelAnimationFrame(frame);
    cancelAnimationFrame(selectFrame);
    clearTimeout(deadline);
    removeRing();
  };
}
