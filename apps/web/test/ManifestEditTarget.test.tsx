import { Vault } from "@iiif/helpers/vault";
import { expect, test } from "vitest";
import { resolveManifestEditTarget } from "../src/components/browser-editor/resolve-manifest-edit-target";

const manifest = { id: "https://example.org/m", type: "Manifest" };
const canvas = { id: "https://example.org/second", type: "Canvas" };
const page = { id: "https://example.org/page", type: "AnnotationPage" };
const annotation = { id: "https://example.org/annotation", type: "Annotation" };
const image = { id: "https://example.org/image", type: "Image" };

test("manifest editing destinations track the owning canvas, page and annotation", () => {
  const vault = new Vault();
  vault.loadManifestSync(manifest.id, {
    ...manifest,
    items: [
      { id: "https://example.org/first", type: "Canvas", items: [] },
      {
        ...canvas,
        items: [{ ...page, items: [{ ...annotation, motivation: "painting", target: canvas.id, body: image }] }],
      },
    ],
  });
  const resolve = (resource: typeof manifest) => resolveManifestEditTarget(resource, manifest, vault);
  expect(resolve(canvas)).toMatchObject({
    panel: "current-canvas",
    sidebar: "canvas-listing",
    context: { parent: manifest, property: "items", index: 1 },
  });
  const nested = resolve({ id: image.id, type: "ContentResource" });
  expect(nested).toMatchObject({ panel: "current-canvas", sidebar: "canvas-listing" });
  expect(nested.ancestors?.map((item) => item.resource.source.id)).toEqual([canvas.id, page.id, annotation.id]);
  expect(nested.context).toEqual({ parent: annotation, property: "body", index: 0 });
  expect(resolve(manifest).panel).toBe("overview");
  expect(resolve({ id: "range", type: "Range" })).toMatchObject({
    panel: "range-workbench",
    sidebar: "@manifest-editor/ranges-listing",
  });
  expect(resolve({ id: "unlinked", type: "ContentResource" }).panel).toBe("overview");
});
