import { useAnnotationEditing, useCanvasImageSelection, useInStack } from "@manifest-editor/editors";
import {
  createIframeVaultBridge,
  useApp,
  useAppResource,
  useEditingResource,
  useLayoutActions,
  useLayoutState,
  usePreviewWindow,
} from "@manifest-editor/shell";
import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { useManifest, useVault, useVaultSelector } from "react-iiif-vault";
import { twMerge } from "tailwind-merge";
import {
  createScrollingPreviewUrl,
  type PresetUrlSearchParamsOptions,
  type PresetUrlSearchParamsPreset,
} from "../helpers/exhibition-preview-url-helper";
import { useExhibitionTemplate } from "../helpers/exhibition-template";
import {
  getExhibitionPreviewFieldDestination,
  previewActiveFieldMessage,
  previewCanvasOptionMessage,
  previewCanvasOptionsMessage,
  previewEditModeMessage,
  previewFieldMessage,
} from "../helpers/exhibition-preview-field";
import {
  followEditor,
  followFocus,
  isSettling,
  SETTLE_MS,
  useExhibitionPreviewEditing,
} from "../helpers/exhibition-preview-editing";
import { previewFieldForElement } from "../helpers/exhibition-preview-focus";
import { applyCanvasOption, getCanvasOptions } from "../helpers/exhibition-preview-options";
import { useExhibitionCenterRequest } from "../helpers/exhibition-preview-reveal";
import { resolveExhibitionTemplateType } from "../right-panels/SlideBehaviours";
import { useSlideshowContentPositioning, useSlideshowWorkbenchState } from "../slideshow-content-positioning";
import { getPreviewImageTransformKey, getPreviewStructureKey } from "./preview-structure";

export interface ExhibitionPreviewPanelProps {
  preset: PresetUrlSearchParamsPreset;
  presetOptions?: Partial<PresetUrlSearchParamsOptions>;
  focusSelectedCanvas?: boolean;
}

const PREVIEW_CONNECT = "manifest-editor:iframe-preview:connect";
const PREVIEW_READY = "manifest-editor:iframe-preview:ready";
const PREVIEW_SELECTION = "manifest-editor:iframe-preview:selection";
const MOBILE_VIEWPORT_WIDTH = 1024;
const MOBILE_PREVIEW_WIDTH = 440;
const SCALED_PREVIEW_SIZE = 0.5;

export function ExhibitionPreviewPanel({
  preset,
  presetOptions,
  focusSelectedCanvas = true,
}: ExhibitionPreviewPanelProps) {
  const previewWindow = useExhibitionPreviewWindow({ preset, presetOptions, focusSelectedCanvas });
  const vault = useVault();
  const rootResource = useAppResource();
  const { metadata } = useApp();
  const { edit, leftPanel, centerPanel } = useLayoutActions();
  const manifest = useManifest();
  const template = useExhibitionTemplate();
  const canvas = useInStack("Canvas");
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const viewportRef = useRef<HTMLDivElement | null>(null);
  const cleanupRef = useRef<(() => void) | null>(null);
  const resourceRef = useRef(rootResource);
  const canvasIdRef = useRef<string | null>(null);
  const annotationIdRef = useRef<string | null>(null);
  const [status, setStatus] = useState<"waiting" | "connected" | "error">("waiting");
  const [viewportWidth, setViewportWidth] = useState(0);
  const [useScaledPreview, setUseScaledPreview] = useState(false);
  const [useMobileWidthPreview, setUseMobileWidthPreview] = useState(false);
  const editPreview = useExhibitionPreviewEditing((state) => state.enabled);
  const outlines = useExhibitionPreviewEditing((state) => state.outlines);
  const activeField = useExhibitionPreviewEditing((state) => state.active);
  const setEditPreview = useExhibitionPreviewEditing((state) => state.setEnabled);
  const setOutlines = useExhibitionPreviewEditing((state) => state.setOutlines);
  const setActiveField = useExhibitionPreviewEditing((state) => state.setActive);
  const accentRef = useRef<HTMLSpanElement | null>(null);
  const editingResource = useEditingResource();
  const editorOpen = useLayoutState().rightPanel.open;
  const editorId = editorOpen ? editingResource?.resource.source?.id || editingResource?.resource.id || null : null;
  const editorIdRef = useRef(editorId);
  editorIdRef.current = editorId;
  const templateType = resolveExhibitionTemplateType(template?.type, metadata.id);
  // Compared as text, so that the preview is only told when an offered setting actually changes.
  const canvasOptions = useVaultSelector(
    (_, currentVault) =>
      JSON.stringify(
        Object.fromEntries(
          (manifest?.items || []).flatMap((reference) => {
            const groups = getCanvasOptions(
              currentVault,
              currentVault.get(reference),
              manifest?.items || [],
              templateType
            );
            return groups.length ? [[reference.id, groups]] : [];
          })
        )
      ),
    [manifest?.items, templateType]
  );
  const [fieldUnavailable, setFieldUnavailable] = useState(false);
  const selectedTourStepId = useSlideshowContentPositioning((state) => state.selectedTourStepId);
  const currentCanvasId = focusSelectedCanvas ? canvas?.resource.source.id || manifest?.items?.[0]?.id || null : null;
  const structureKey = getPreviewStructureKey(rootResource, manifest?.items);
  const imageTransformKey = useVaultSelector(
    (_, currentVault) => getPreviewImageTransformKey(currentVault, manifest?.items),
    [structureKey]
  );
  const previousStructureKeyRef = useRef(structureKey);
  const src = useMemo(
    () => createScrollingPreviewUrl(preset, presetOptions, template?.previewUrl).toString(),
    [preset, presetOptions, template?.previewUrl]
  );
  const frameKey = `${src}:${imageTransformKey}`;
  const [connectedFrame, setConnectedFrame] = useState<string | null>(null);
  const connected = status === "connected" && connectedFrame === frameKey;
  const targetOrigin = useMemo(() => new URL(src).origin, [src]);
  const previewScale = useScaledPreview ? SCALED_PREVIEW_SIZE : 1;
  const iframeViewportWidth = useMobileWidthPreview
    ? MOBILE_PREVIEW_WIDTH
    : viewportWidth
      ? Math.round(viewportWidth / previewScale)
      : 0;
  const isMobileViewport = iframeViewportWidth > 0 && iframeViewportWidth <= MOBILE_VIEWPORT_WIDTH;

  resourceRef.current = rootResource;
  canvasIdRef.current = currentCanvasId;
  annotationIdRef.current = selectedTourStepId;

  const postToPreview = useCallback(
    (message: Record<string, unknown>) => iframeRef.current?.contentWindow?.postMessage(message, targetOrigin),
    [targetOrigin]
  );

  const editModeMessage = useCallback(() => {
    const { enabled, outlines } = useExhibitionPreviewEditing.getState();
    // The preview draws its controls in the editor's own colour.
    const accent = accentRef.current ? getComputedStyle(accentRef.current).color : undefined;
    return { _type: previewEditModeMessage, enabled, outlines, accent };
  }, []);

  const connectPreview = useCallback(() => {
    const iframe = iframeRef.current;
    if (!iframe?.contentWindow) return;

    cleanupRef.current?.();
    setStatus("waiting");

    const channel = new MessageChannel();
    cleanupRef.current = createIframeVaultBridge(vault as any, channel.port1);

    try {
      iframe.contentWindow.postMessage(
        {
          _type: PREVIEW_CONNECT,
          resource: resourceRef.current,
          canvasId: canvasIdRef.current,
          annotationId: annotationIdRef.current || undefined,
        },
        targetOrigin,
        [channel.port2]
      );
      setConnectedFrame(frameKey);
      setStatus("connected");
      iframe.contentWindow.postMessage(editModeMessage(), targetOrigin);
      iframe.contentWindow.postMessage(
        { _type: previewActiveFieldMessage, field: useExhibitionPreviewEditing.getState().active?.field || null },
        targetOrigin
      );
    } catch {
      cleanupRef.current?.();
      cleanupRef.current = null;
      setStatus("error");
    }
  }, [editModeMessage, frameKey, targetOrigin, vault]);

  useEffect(() => {
    function handleMessage(event: MessageEvent) {
      if (event.origin !== targetOrigin) return;
      if (event.source !== iframeRef.current?.contentWindow) return;
      if (event.data?._type === PREVIEW_READY) {
        connectPreview();
      } else if (event.data?._type === previewFieldMessage && useExhibitionPreviewEditing.getState().enabled) {
        const field = event.data.field;
        // The scrolling editor only has the standard canvas viewer, so everything there is edited in the sidebar.
        const canvasEditing = metadata.id !== "exhibition-scrolling-editor";
        const destination = getExhibitionPreviewFieldDestination(
          vault,
          resourceRef.current,
          field,
          metadata.id === "exhibition-slideshow-editor",
          canvasEditing
        );
        setFieldUnavailable(!destination);
        if (!destination) {
          setActiveField(null);
          postToPreview({ _type: previewActiveFieldMessage, field: null });
          return;
        }
        const { resource, parent, tab, workbench, tourStep } = destination;
        const center = canvasEditing ? destination.center : undefined;
        setActiveField({ field, editorId: resource.id!, openedAt: Date.now() });
        const language = typeof field.language === "string" ? field.language : undefined;
        const options = {
          selectedTab: tab,
          forceOpen: true,
          stacked: false,
          field: {
            resource:
              field.resource.type === "TextualBody" ? { id: field.resource.id, type: "ContentResource" } : resource,
            path: field.path,
            language,
            focus: true,
            addMetadata: field.path === "/metadata",
            panelSelector: tourStep ? `[data-exhibition-tour-step-id="${CSS.escape(tourStep)}"]` : undefined,
            canvasSelector: center?.bodyId ? `[data-preview-body="${CSS.escape(center.bodyId)}"]` : undefined,
          },
        };
        edit(resource, { parent }, options);
        if (workbench) useSlideshowWorkbenchState.getState().requestTab(workbench);
        if (tourStep) useSlideshowContentPositioning.getState().selectTourStep(tourStep);
        if (center) {
          // The full preview stands in for the canvas editor, so editing on a canvas means going back to it.
          if (!focusSelectedCanvas) {
            leftPanel.open({ id: "canvas-listing" });
            centerPanel.open({ id: "current-canvas" });
          }
          openOnCanvas(center, tourStep, language);
        }
      } else if (event.data?._type === previewCanvasOptionMessage && useExhibitionPreviewEditing.getState().enabled) {
        const { canvasId, groupId, optionId } = event.data;
        if (!manifest?.items.some((item) => item.id === canvasId)) return;
        const target = vault.get({ id: canvasId, type: "Canvas" });
        applyCanvasOption(vault as any, target, manifest.items, templateType, String(groupId), String(optionId));
      }
    }

    window.addEventListener("message", handleMessage);
    return () => window.removeEventListener("message", handleMessage);
  }, [
    centerPanel,
    connectPreview,
    edit,
    focusSelectedCanvas,
    leftPanel,
    manifest,
    metadata.id,
    postToPreview,
    setActiveField,
    targetOrigin,
    templateType,
    vault,
  ]);

  useEffect(() => {
    if (connected) postToPreview(editModeMessage());
  }, [connected, editModeMessage, editPreview, outlines, postToPreview]);

  useEffect(() => {
    if (connected) postToPreview({ _type: previewCanvasOptionsMessage, canvases: JSON.parse(canvasOptions) });
  }, [canvasOptions, connected, postToPreview]);

  // The highlight follows what is being typed in, and goes when the user turns to something else.
  useEffect(() => {
    if (!editPreview) return;
    let pending: ReturnType<typeof setTimeout> | undefined;
    let recheck: ReturnType<typeof setTimeout> | undefined;
    function follow(target: Element | null) {
      clearTimeout(recheck);
      const { active } = useExhibitionPreviewEditing.getState();
      const field = target ? previewFieldForElement(target) : null;
      const next = followFocus(active, field, editorIdRef.current);
      if (next !== active) return setActiveField(next);
      // Focus that moved while a field was still opening is looked at again once it has settled.
      if (active && isSettling(active)) recheck = setTimeout(() => follow(focusedElement()), SETTLE_MS);
    }
    function focusedElement() {
      const focused = document.activeElement;
      return !focused || focused === document.body || focused === iframeRef.current ? null : focused;
    }
    function focusIn(event: FocusEvent) {
      if (event.target instanceof Element && event.target !== iframeRef.current) follow(event.target);
    }
    function focusOut(event: FocusEvent) {
      if (event.relatedTarget) return;
      pending = setTimeout(() => {
        if (!focusedElement()) follow(null);
      }, 0);
    }
    document.addEventListener("focusin", focusIn);
    document.addEventListener("focusout", focusOut);
    return () => {
      clearTimeout(pending);
      clearTimeout(recheck);
      document.removeEventListener("focusin", focusIn);
      document.removeEventListener("focusout", focusOut);
    };
  }, [editPreview, setActiveField]);

  useEffect(() => {
    if (connected) postToPreview({ _type: previewActiveFieldMessage, field: activeField?.field || null });
  }, [activeField, connected, postToPreview]);

  // Only a change of editor can clear the highlight, so this reads the active field rather than depending on it.
  useEffect(() => {
    const { active } = useExhibitionPreviewEditing.getState();
    const next = followEditor(active, editorId);
    if (next !== active) setActiveField(next);
  }, [editorId, setActiveField]);

  useEffect(() => {
    return () => {
      cleanupRef.current?.();
      cleanupRef.current = null;
    };
  }, [frameKey, vault]);

  useEffect(() => {
    const target = iframeRef.current?.contentWindow;
    if (!target || !connected) return;
    target.postMessage(
      {
        _type: PREVIEW_SELECTION,
        resource: rootResource,
        canvasId: currentCanvasId,
        annotationId: selectedTourStepId || undefined,
      },
      targetOrigin
    );
  }, [connected, rootResource, currentCanvasId, selectedTourStepId, targetOrigin]);

  useEffect(() => {
    const structureChanged = previousStructureKeyRef.current !== structureKey;
    previousStructureKeyRef.current = structureKey;

    if (structureChanged && connected) {
      connectPreview();
    }
  }, [connectPreview, connected, structureKey]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;

    const updateWidth = () => {
      setViewportWidth(viewport.getBoundingClientRect().width);
    };

    updateWidth();
    const observer = new ResizeObserver(updateWidth);
    observer.observe(viewport);

    return () => observer.disconnect();
  }, []);

  useEffect(() => {
    if (!viewportWidth) return;

    if (viewportWidth > MOBILE_VIEWPORT_WIDTH) {
      setUseScaledPreview(false);
      return;
    }

    setUseMobileWidthPreview(false);
  }, [viewportWidth]);

  const setScaledPreview = useCallback((nextValue: boolean) => {
    setUseScaledPreview(nextValue);
    if (nextValue) {
      setUseMobileWidthPreview(false);
    }
  }, []);

  const setMobileWidthPreview = useCallback((nextValue: boolean) => {
    setUseMobileWidthPreview(nextValue);
    if (nextValue) {
      setUseScaledPreview(false);
    }
  }, []);

  return (
    <div className="flex h-full min-h-0 flex-col bg-zinc-950">
      {!connected ? (
        <div className="border-b border-zinc-800 bg-zinc-900 px-3 py-2 text-sm text-zinc-300">
          {status === "error" ? "Preview connection failed." : "Connecting to exhibition viewer..."}
        </div>
      ) : null}
      <PreviewViewportNotice
        iframeViewportWidth={iframeViewportWidth}
        isMobileViewport={isMobileViewport}
        showScaleOption={viewportWidth > 0 && viewportWidth <= MOBILE_VIEWPORT_WIDTH}
        showMobileWidthOption={viewportWidth > MOBILE_VIEWPORT_WIDTH}
        useScaledPreview={useScaledPreview}
        useMobileWidthPreview={useMobileWidthPreview}
        onUseScaledPreviewChange={setScaledPreview}
        onUseMobileWidthPreviewChange={setMobileWidthPreview}
        previewWindow={previewWindow}
        editingControls={
          <fieldset
            className="m-0 flex min-w-0 shrink-0 items-center gap-1 border-0 border-l border-zinc-700 py-0 pr-0 pl-2"
            aria-label="Preview editing"
          >
            <span ref={accentRef} className="hidden text-me-primary-500" aria-hidden="true" />
            <button
              type="button"
              aria-pressed={editPreview}
              title="Edit by hovering the preview. Turn off to see it exactly as visitors do."
              className={previewEditingButtonClass(editPreview)}
              onClick={() => {
                setEditPreview(!editPreview);
                setFieldUnavailable(false);
              }}
            >
              Inline edit
            </button>
            <button
              type="button"
              aria-pressed={editPreview && outlines}
              disabled={!editPreview}
              title="Outline everything that can be edited"
              className={previewEditingButtonClass(editPreview && outlines)}
              onClick={() => setOutlines(!outlines)}
            >
              Show all
            </button>
          </fieldset>
        }
      />
      {editPreview && fieldUnavailable ? (
        <output className="block border-b border-zinc-800 bg-zinc-900 px-3 py-1.5 text-xs text-zinc-300">
          This field has no matching editor in this preset.
        </output>
      ) : null}
      <div
        ref={viewportRef}
        className={twMerge(
          "flex min-h-0 flex-1 overflow-hidden bg-white",
          useScaledPreview ? "justify-start" : "justify-center"
        )}
      >
        <iframe
          key={frameKey}
          ref={iframeRef}
          src={src}
          title="Exhibition preview"
          className={twMerge(
            "block h-full shrink-0 border-0 bg-white",
            useMobileWidthPreview ? "shadow-2xl shadow-black/40" : ""
          )}
          style={{
            width: useMobileWidthPreview
              ? MOBILE_PREVIEW_WIDTH
              : useScaledPreview
                ? `${100 / SCALED_PREVIEW_SIZE}%`
                : "100%",
            maxWidth: useMobileWidthPreview ? "100%" : undefined,
            height: useScaledPreview ? `${100 / SCALED_PREVIEW_SIZE}%` : "100%",
            transform: useScaledPreview ? `scale(${SCALED_PREVIEW_SIZE})` : undefined,
            transformOrigin: "top left",
          }}
        />
      </div>
    </div>
  );
}

function previewEditingButtonClass(active: boolean) {
  return twMerge(
    "grid h-7 min-w-7 place-items-center rounded border px-1.5 font-semibold focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 disabled:opacity-50",
    active ? "border-me-primary-500 bg-me-primary-500 text-white" : "border-zinc-700 text-zinc-200 hover:bg-zinc-800"
  );
}

/** Switches the canvas editor to Edit and selects what was picked, for content that is edited there. */
function openOnCanvas(
  center: { canvasId: string; annotationId?: string; bodyId?: string },
  tourStep: string | undefined,
  language: string | undefined
) {
  useSlideshowWorkbenchState.getState().setCenterPanelMode("edit");
  useExhibitionCenterRequest.getState().open({ canvasId: center.canvasId, bodyId: center.bodyId, language });
  // After the canvas editor has taken over, as switching to it resets its selection.
  setTimeout(() => {
    if (tourStep) {
      useSlideshowWorkbenchState.getState().setShowTourSteps(true);
      useSlideshowContentPositioning.getState().selectTourStep(tourStep);
    } else if (center.annotationId) {
      useSlideshowContentPositioning.getState().selectAnnotation(center.annotationId);
      useAnnotationEditing.getState().setAnnotation(center.annotationId);
      if (!center.bodyId) {
        useCanvasImageSelection.getState().request(center.annotationId);
        // Not every canvas editor can select an image, so an unanswered request must not linger.
        setTimeout(() => useCanvasImageSelection.getState().clear(), 5000);
      }
    }
  }, 60);
}

export function useExhibitionPreviewWindow({
  preset,
  presetOptions,
  focusSelectedCanvas = true,
}: ExhibitionPreviewPanelProps) {
  const { open, update, focus, isClosed } = usePreviewWindow();
  const rootResource = useAppResource();
  const manifest = useManifest();
  const template = useExhibitionTemplate();
  const canvas = useInStack("Canvas");
  const selectedTourStepId = useSlideshowContentPositioning((state) => state.selectedTourStepId);
  const currentCanvasId = focusSelectedCanvas ? canvas?.resource.source.id || manifest?.items?.[0]?.id || null : null;
  const structureKey = getPreviewStructureKey(rootResource, manifest?.items);
  const imageTransformKey = useVaultSelector(
    (_, currentVault) => getPreviewImageTransformKey(currentVault, manifest?.items),
    [structureKey]
  );
  const url = useMemo(
    () => createScrollingPreviewUrl(preset, presetOptions, template?.previewUrl).toString(),
    [preset, presetOptions, template?.previewUrl]
  );
  const options = useMemo(
    () => ({
      url,
      resource: rootResource,
      canvasId: currentCanvasId,
      annotationId: selectedTourStepId,
      name: "manifest-editor-exhibition-preview",
      reloadKey: `${structureKey}:${imageTransformKey}`,
    }),
    [currentCanvasId, imageTransformKey, rootResource, selectedTourStepId, structureKey, url]
  );

  useEffect(() => update(options), [options, update]);

  return useMemo(
    () => ({
      open: () => open(options),
      focus,
      isClosed,
    }),
    [focus, isClosed, open, options]
  );
}

function PreviewViewportNotice({
  iframeViewportWidth,
  isMobileViewport,
  showScaleOption,
  showMobileWidthOption,
  useScaledPreview,
  useMobileWidthPreview,
  onUseScaledPreviewChange,
  onUseMobileWidthPreviewChange,
  previewWindow,
  editingControls,
}: {
  iframeViewportWidth: number;
  isMobileViewport: boolean;
  showScaleOption: boolean;
  showMobileWidthOption: boolean;
  useScaledPreview: boolean;
  useMobileWidthPreview: boolean;
  onUseScaledPreviewChange: (useScaledPreview: boolean) => void;
  onUseMobileWidthPreviewChange: (useMobileWidthPreview: boolean) => void;
  previewWindow: Pick<ReturnType<typeof useExhibitionPreviewWindow>, "open" | "focus" | "isClosed">;
  editingControls: React.ReactNode;
}) {
  if (!iframeViewportWidth) {
    return null;
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 border-b border-zinc-800/80 bg-zinc-900 px-3 py-2 text-xs text-zinc-200">
      <div className="flex min-w-0 items-center gap-2">
        <span
          className={twMerge(
            "shrink-0 rounded-full px-2 py-1 font-semibold ring-1 ring-inset",
            isMobileViewport
              ? "bg-amber-300/90 text-amber-950 ring-amber-200/50"
              : "bg-emerald-300/90 text-emerald-950 ring-emerald-200/50"
          )}
        >
          {isMobileViewport ? "Mobile view" : "Desktop view"}
        </span>
        <span
          className="text-zinc-400"
          title={`Preview viewport. Mobile view starts at ${MOBILE_VIEWPORT_WIDTH}px and below.`}
        >
          {iframeViewportWidth}px
        </span>
      </div>

      <div className="flex items-center gap-2">
        {showScaleOption ? (
          <PreviewToggle label="50% scale" checked={useScaledPreview} onChange={onUseScaledPreviewChange} />
        ) : null}

        {editingControls}

        {showMobileWidthOption ? (
          <PreviewToggle
            label="Mobile width"
            checked={useMobileWidthPreview}
            onChange={onUseMobileWidthPreviewChange}
          />
        ) : null}

        <button
          type="button"
          className="shrink-0 rounded-md border border-zinc-700 bg-zinc-950/70 px-2.5 py-1.5 font-semibold text-zinc-200 shadow-sm shadow-black/20 transition-colors hover:border-zinc-600 hover:bg-zinc-950"
          onClick={previewWindow.isClosed ? previewWindow.open : previewWindow.focus}
        >
          {previewWindow.isClosed ? "Open in new window" : "Focus preview window"}
        </button>
      </div>
    </div>
  );
}

function PreviewToggle({
  label,
  checked,
  onChange,
}: {
  label: string;
  checked: boolean;
  onChange: (checked: boolean) => void;
}) {
  return (
    <label className="flex shrink-0 cursor-pointer items-center gap-2 rounded-md border border-zinc-800 bg-zinc-950/70 px-2.5 py-1.5 font-semibold text-zinc-200 shadow-sm shadow-black/20 transition-colors hover:border-zinc-700 hover:bg-zinc-950">
      <span>{label}</span>
      <input
        type="checkbox"
        className="peer sr-only"
        checked={checked}
        onChange={(event) => onChange(event.currentTarget.checked)}
      />
      <span className="relative h-5 w-9 rounded-full bg-zinc-700/80 transition-colors after:absolute after:left-0.5 after:top-0.5 after:h-4 after:w-4 after:rounded-full after:bg-zinc-100 after:shadow after:shadow-black/20 after:transition-transform peer-checked:bg-me-primary-500 peer-checked:after:translate-x-4" />
    </label>
  );
}
