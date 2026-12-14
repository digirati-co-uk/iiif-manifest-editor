import { Vault } from "@iiif/helpers";
import { describe, expect, test } from "vitest";
import { followEditor, followFocus, useExhibitionPreviewEditing } from "./exhibition-preview-editing";
import { getExhibitionPreviewFieldDestination } from "./exhibition-preview-field";

const manifest = "https://example.org/manifest";
const field = { resource: { id: manifest, type: "Manifest" }, path: "/label" };

describe("preview highlight", () => {
  const active = { field, editorId: manifest, openedAt: 1000 };

  test("survives a preset redirecting the editor as the field opens", () => {
    expect(followEditor(active, "https://example.org/canvas", 1200)?.editorId).toBe("https://example.org/canvas");
  });

  test("stays while the editor does, and clears once the user moves on", () => {
    expect(followEditor(active, manifest, 60_000)).toBe(active);
    expect(followEditor(active, "https://example.org/other", 60_000)).toBeNull();
    expect(followEditor(active, null, 60_000)).toBeNull();
  });

  test("follows what is being typed in, and goes when the user turns elsewhere", () => {
    const summary = { ...field, path: "/summary" };
    expect(followFocus(active, summary, manifest, 60_000)?.field).toEqual(summary);
    expect(followFocus(active, field, manifest, 60_000)).toBe(active);
    expect(followFocus(active, null, manifest, 60_000)).toBeNull();
    // Opening a field may focus other things first.
    expect(followFocus(active, summary, manifest, 1200)).toBe(active);
    expect(followFocus(active, null, manifest, 1200)).toBe(active);
  });

  test("starts on, and is dropped when editing is turned off", () => {
    expect(useExhibitionPreviewEditing.getState().enabled).toBe(true);
    useExhibitionPreviewEditing.getState().setEnabled(true);
    useExhibitionPreviewEditing.getState().setActive(active);
    useExhibitionPreviewEditing.getState().setEnabled(false);
    expect(useExhibitionPreviewEditing.getState().active).toBeNull();
  });
});

describe("preview field destinations", () => {
  const vault = new Vault();
  vault.loadManifestSync(manifest, {
    id: manifest,
    type: "Manifest",
    label: { en: ["Manifest"] },
    items: [
      {
        id: "https://example.org/canvas",
        type: "Canvas",
        width: 100,
        height: 100,
        items: [
          {
            id: "https://example.org/page",
            type: "AnnotationPage",
            items: [
              {
                id: "https://example.org/painting",
                type: "Annotation",
                motivation: "painting",
                target: "https://example.org/canvas",
                body: { id: "https://example.org/image", type: "Image" },
              },
              {
                id: "https://example.org/article",
                type: "Annotation",
                motivation: "painting",
                target: "https://example.org/canvas",
                body: {
                  id: "https://example.org/text",
                  type: "TextualBody",
                  format: "text/html",
                  value: "<p>Article</p>",
                },
              },
            ],
          },
        ],
      },
    ],
  } as any);
  const to = (resource: { id: string; type: string }, path: string) =>
    getExhibitionPreviewFieldDestination(vault as any, { id: manifest, type: "Manifest" }, { resource, path }, false);

  test("opens blank fields, which the viewer offers to add", () => {
    expect(to({ id: "https://example.org/canvas", type: "Canvas" }, "/summary")?.tab).toBe(
      "@exhibition/summary-editor"
    );
    expect(to(field.resource, "/rights")?.tab).toBe("@manifest-editor/descriptive-properties");
    expect(to(field.resource, "/metadata")?.tab).toBe("@exhibition/metadata-editor");
  });

  test("painted text uses the annotation editor only when canvas editing is unavailable", () => {
    const resource = { id: "https://example.org/text", type: "TextualBody" };
    const annotationId = "https://example.org/article";
    expect(to(resource, "/value")?.center).toEqual({
      canvasId: "https://example.org/canvas",
      annotationId,
      bodyId: resource.id,
    });
    expect(
      getExhibitionPreviewFieldDestination(vault as any, field.resource, { resource, path: "/value" }, false, false)
    ).toEqual({
      resource: { id: annotationId, type: "Annotation" },
      parent: { id: "https://example.org/page", type: "AnnotationPage" },
      tab: "@manifest-editor/html-body-editor",
    });
  });

  test("opens an image from its pencil on its own canvas", () => {
    const destination = to({ id: "https://example.org/painting", type: "Annotation" }, "/body");
    expect(destination?.resource.id).toBe("https://example.org/canvas");
    expect(destination?.center?.annotationId).toBe("https://example.org/painting");
  });

  test("opens an image's own panel where the preset cannot edit it on the canvas", () => {
    const destination = getExhibitionPreviewFieldDestination(
      vault as any,
      { id: manifest, type: "Manifest" },
      { resource: { id: "https://example.org/painting", type: "Annotation" }, path: "/body" },
      false,
      false
    );
    expect(destination?.resource.id).toBe("https://example.org/painting");
    expect(destination?.center).toBeUndefined();
  });

  test("treats an image's own position as part of the image, edited on the canvas", () => {
    const destination = to({ id: "https://example.org/painting", type: "Annotation" }, "/target");
    expect(destination?.resource.id).toBe("https://example.org/canvas");
    expect(destination?.center).toEqual({
      canvasId: "https://example.org/canvas",
      annotationId: "https://example.org/painting",
    });
  });
});
