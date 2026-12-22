import type { Reference } from "@iiif/presentation-3";

export type EditorField = {
  path: string;
  /** A nested field can belong to a different resource from the active sidebar editor. */
  resource?: Reference;
  language?: string;
  focus?: boolean;
  addMetadata?: boolean;
  canvasSelector?: string;
  panelSelector?: string;
};

const editorPanel = '[data-panel-id="@manifest-editor/editor"]';
const ringClass = "manifest-editor-field-ring";
const textInput = '[contenteditable="true"], textarea, input[type="text"], input:not([type])';
const RING_MS = 1800;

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
function showRing(target: HTMLElement) {
  const ring = document.createElement("div");
  ring.className = ringClass;
  ring.setAttribute("aria-hidden", "true");
  Object.assign(ring.style, {
    position: "fixed",
    zIndex: "10000",
    borderRadius: "8px",
    pointerEvents: "none",
    boxShadow:
      "0 0 0 2px var(--exhibition-primary, #b84c74), 0 0 16px 4px color-mix(in srgb, var(--exhibition-primary, #b84c74) 55%, transparent), 0 0 40px 10px color-mix(in srgb, var(--exhibition-primary, #b84c74) 30%, transparent)",
  });
  document.body.appendChild(ring);
  if (!window.matchMedia?.("(prefers-reduced-motion: reduce)").matches) {
    ring.animate?.([{ opacity: 1 }, { opacity: 1, offset: 0.65 }, { opacity: 0 }], {
      duration: RING_MS,
      easing: "ease-out",
      fill: "forwards",
    });
  }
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

/** Wait through panel transitions and lazy field mounts. Cancel on the next field request or unmount. */
export function revealEditorField(
  resource: Reference,
  { path, language, focus, addMetadata, canvasSelector, panelSelector }: EditorField
) {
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
  let addedValue = false;

  function finish(section: HTMLElement, input?: HTMLElement | null) {
    observer.disconnect();
    cancelAnimationFrame(frame);
    clearTimeout(deadline);
    section.scrollIntoView({ block: "nearest", inline: "nearest" });
    if (focus && input) {
      input.focus({ preventScroll: true });
      // Rich text editors place their own cursor as they take focus.
      selectFrame = requestAnimationFrame(() => selectAll(input));
    }
    removeRing = showRing(section);
  }

  function findOnCanvas(forceFallback: boolean) {
    const block = document.querySelector<HTMLElement>(canvasSelector!);
    const input = block?.querySelector<HTMLElement>(textInput);
    if (block && (input || forceFallback)) finish(block, input);
  }

  function findField(forceFallback = false) {
    if (canvasSelector) return findOnCanvas(forceFallback);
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
    if (panelSelector) {
      const card = panel.querySelector<HTMLElement>(panelSelector);
      if (card) return finish(card);
    }

    const byId = (value: string, root: ParentNode = panel) => root.querySelector<HTMLElement>(`#${CSS.escape(value)}`);
    let section = byId(id);
    let inputSection = expectsText ? section : null;
    if (property === "requiredStatement" && segment) {
      inputSection = byId(`${id}_${segment}`) ?? null;
      section = inputSection || section;
    }
    // Creating a row is opt-in. Merely revealing /metadata must never change the document.
    if (addMetadata && path === "/metadata" && section?.getClientRects().length) {
      // A repeated activation before typing should return to the pending row.
      const draft = section.querySelector<HTMLElement>("[data-metadata-draft]");
      if (draft) return finish(draft, draft.querySelector<HTMLElement>(textInput));
      const add = section.querySelector<HTMLButtonElement>("[data-metadata-add]");
      if (!add) return;
      finish(section);
      add.click();
      return;
    }
    if (property === "metadata" && segment !== undefined && section) {
      inputSection = null;
      const row = section.querySelector<HTMLElement>(`[data-metadata-index="${CSS.escape(segment)}"]`);
      if (row) {
        section = row;
        inputSection = member ? byId(`${row.dataset.metadataId}_${member}_container`, row) : null;
        if (focus && member && !inputSection && !openedMetadata) {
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
        focus && expectsText && !input && !addedValue
          ? inputSection?.querySelector<HTMLElement>("[data-add-value]")
          : null;
      if (add) {
        addedValue = true;
        add.click();
        return;
      }
      if (!focus)
        return finish(
          languageGroup instanceof HTMLElement && languageGroup.getClientRects().length ? languageGroup : section
        );
      if (input || forceFallback || !expectsText) {
        finish(section, input);
      }
    } else if (forceFallback && focus) {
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
    cancelAnimationFrame(frame);
    frame = 0;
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
