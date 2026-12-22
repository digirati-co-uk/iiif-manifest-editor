import type { Vault } from "@iiif/helpers/vault";
import type { Reference } from "@iiif/presentation-3";
import { isAudioCanvas } from "../audio-slide";
import { isVideoCanvas } from "../helpers";
import { isOpeningSplashCanvas } from "../right-panels/opening-splash";

export const previewFieldMessage = "manifest-editor:iframe-preview:field";
export const previewEditModeMessage = "manifest-editor:iframe-preview:edit-mode";
export const previewActiveFieldMessage = "manifest-editor:iframe-preview:active-field";
export const previewCanvasOptionsMessage = "manifest-editor:iframe-preview:canvas-options";
export const previewCanvasOptionMessage = "manifest-editor:iframe-preview:canvas-option";

/** A field address sent by the viewer. See the viewer's docs/preview-editing.md. */
export type ExhibitionPreviewField = {
  resource: { id: string; type: string };
  path: string;
  renderedResource?: { id: string; type: string };
  canvasId?: string;
  annotationId?: string;
  language?: string;
};

type Destination = {
  resource: Reference;
  parent?: Reference;
  tab?: string;
  workbench?: "summary" | "images" | "tour" | "exhibition" | "descriptive" | "linking";
  tourStep?: string;
  /** Content that is better edited on the canvas than in the sidebar. */
  center?: { canvasId: string; annotationId?: string; bodyId?: string };
};

const descriptive = "@manifest-editor/descriptive-properties";
const linking = "@manifest-editor/linking-properties";
const links = new Set(["seeAlso", "rendering", "supplementary", "homepage", "logo"]);
const relatedFields = ["provider", "thumbnail", "homepage", "seeAlso", "rendering"] as const;
const listFields = new Set([...links, "provider", "thumbnail"]);
const text = new Set(["label", "summary", "requiredStatement", "metadata"]);

export function getExhibitionPreviewFieldDestination(
  vault: Vault,
  manifestRef: Reference,
  field: unknown,
  slideshow: boolean,
  /** Whether the preset has canvas editors of its own, where images and slide text are edited. */
  canvasEditing = true
): Destination | undefined {
  if (!field || typeof field !== "object") return;
  const { resource, path, canvasId } = field as {
    resource?: { id?: unknown; type?: unknown };
    path?: unknown;
    canvasId?: unknown;
  };
  if (typeof resource?.id !== "string" || typeof resource.type !== "string" || typeof path !== "string") return;

  const match = /^\/([A-Za-z]+)(?:\/([0-9]+|label|value)(?:\/(label|value))?)?$/.exec(path);
  if (!match) return;
  const [, property = "", segment, member] = match;
  const indexed = segment !== undefined && /^\d+$/.test(segment);
  if (
    (property === "metadata" && segment !== undefined && (!indexed || !member)) ||
    (property === "requiredStatement" && (indexed || member)) ||
    (listFields.has(property) && (member || (segment !== undefined && !indexed))) ||
    (property !== "metadata" && property !== "requiredStatement" && !listFields.has(property) && segment !== undefined)
  )
    return;

  const manifest = vault.get({ id: manifestRef.id, type: "Manifest" });
  if (!manifest || manifest.type !== "Manifest") return;
  const id = resource.id;
  const type = resource.type;
  const manifestReference = { id: manifest.id, type: "Manifest" } as const;
  const standardTab = links.has(property) ? linking : descriptive;
  const relatedLabel = (owner: typeof manifest | NonNullable<ReturnType<typeof getCanvas>>) => {
    if (property !== "label") return;
    for (const key of relatedFields) {
      const refs = owner[key];
      if (!refs?.some((ref) => ref.id === id)) continue;
      const reference = { id, type: key === "provider" ? "Agent" : "ContentResource" } as const;
      if (vault.get(reference)?.type === type) return { resource: reference, tab: descriptive };
    }
  };

  if (type === "Manifest" && id === manifest.id) {
    if (text.has(property) || property === "rights" || listFields.has(property)) {
      return {
        resource: manifestReference,
        tab: property === "metadata" ? "@exhibition/metadata-editor" : standardTab,
      };
    }
    return;
  }

  if (type === "Range" && property === "label") {
    const pending = [...(manifest.structures || [])];
    const seen = new Set<string>();
    for (const ref of pending) {
      if (seen.has(ref.id)) continue;
      seen.add(ref.id);
      const range = vault.get(ref);
      if (!range || range.type !== "Range") continue;
      if (range.id === id) return { resource: ref, tab: "@manifest-editor/range-overview" };
      pending.push(...range.items.filter((item): item is Reference<"Range"> => item.type === "Range"));
    }
    return;
  }

  const manifestLink = relatedLabel(manifest);
  if (manifestLink) return manifestLink;

  const selectedCanvasId = type === "Canvas" ? id : canvasId;
  const canvases = selectedCanvasId ? manifest.items.filter((item) => item.id === selectedCanvasId) : manifest.items;

  for (const ref of canvases) {
    const canvas = getCanvas(vault, ref.id);
    if (!canvas || canvas.type !== "Canvas") continue;
    const canvasDestination = { resource: ref, parent: manifestReference };
    const audio = isAudioCanvas(vault, canvas);

    if (type === "Canvas" && id === ref.id) {
      if (text.has(property)) {
        const info = canvas.behavior?.includes("info");
        const cover = isOpeningSplashCanvas(canvas, manifest.items);
        if (slideshow) return { ...canvasDestination, workbench: "summary" };
        return {
          ...canvasDestination,
          tab: info
            ? "@exhibition/info-box-editor"
            : cover
              ? property === "metadata"
                ? "@exhibition/right-panel-editor"
                : descriptive
              : "@exhibition/summary-editor",
        };
      }
      if (["thumbnail", "accompanyingCanvas", "placeholderCanvas"].includes(property) && audio) {
        return { ...canvasDestination, ...(slideshow ? { workbench: "images" } : { tab: "@exhibition/audio-images" }) };
      }
      if (property === "rights" || listFields.has(property)) {
        return {
          ...canvasDestination,
          ...(slideshow ? { workbench: links.has(property) ? "linking" : "descriptive" } : { tab: standardTab }),
        };
      }
      return;
    }

    const canvasLink = relatedLabel(canvas);
    if (canvasLink) return { ...canvasLink, parent: canvasDestination.resource };

    if (
      audio &&
      (property === "id" || property === "value") &&
      [...(canvas.seeAlso || []), ...(canvas.rendering || [])].some((reference) => reference.id === id)
    ) {
      return { ...canvasDestination, ...(slideshow ? { workbench: "exhibition" } : { tab: "@exhibition/audio" }) };
    }

    for (const pageRef of [...canvas.items, ...canvas.annotations]) {
      const page = vault.get(pageRef);
      if (!page?.items || page.type !== "AnnotationPage") continue;
      const painting = canvas.items.some((item) => item.id === pageRef.id);
      for (const ref of page.items) {
        if (type === "Annotation" && ref.id !== id) continue;
        const annotation = vault.get(ref);
        if (!annotation || annotation.type !== "Annotation") continue;
        const isBody =
          type === "TextualBody" &&
          property === "value" &&
          annotation.body.some((body) => body.id === id && vault.get(body)?.type === "TextualBody");
        if (type !== "Annotation" && !isBody) continue;

        if (
          !painting &&
          property === "target" &&
          !audio &&
          !canvas.behavior?.some((flag) => flag === "info" || flag === "splash") &&
          !isVideoCanvas({ source: canvasDestination.resource }, vault)
        ) {
          return {
            ...canvasDestination,
            ...(slideshow ? { workbench: "tour" } : { tab: "@exhibition/tour-steps" }),
            tourStep: annotation.id,
            center: { canvasId: canvas.id },
          };
        }
        if (isBody) {
          // The text of a text slide is written on the canvas itself.
          if (canvasEditing && (painting || canvas.behavior?.includes("info"))) {
            return { ...canvasDestination, center: { canvasId: canvas.id, annotationId: annotation.id, bodyId: id } };
          }
          return { resource: ref, parent: pageRef, tab: "@manifest-editor/html-body-editor" };
        }
        // A painting annotation's target is where its image sits, which is edited along with the image.
        if (painting && (property === "body" || property === "target")) {
          if (audio)
            return {
              ...canvasDestination,
              ...(slideshow ? { workbench: "exhibition" } : { tab: "@exhibition/audio" }),
            };
          // Images are picked up on the canvas editor, which follows the canvas being edited.
          if (canvasEditing && annotation.body.some((body) => isImageBody(vault, body))) {
            return { ...canvasDestination, center: { canvasId: canvas.id, annotationId: annotation.id } };
          }
          // The annotation editor chooses the appropriate media panel.
          return { resource: ref, parent: pageRef };
        }
        if (property === "label" || property === "summary") {
          return { resource: ref, parent: pageRef, tab: descriptive };
        }
      }
    }
  }
}

function isImageBody(vault: Vault, reference: any): boolean {
  const body: any = vault.get(reference) || reference;
  if (!body) return false;
  if (body.type === "Image") return true;
  if (body.type === "SpecificResource") return isImageBody(vault, body.source);
  if (body.type === "Choice") return (body.items || []).some((item: any) => isImageBody(vault, item));
  return false;
}

function getCanvas(vault: Vault, id: string) {
  return vault.get({ id, type: "Canvas" });
}
