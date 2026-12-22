import { Vault } from "@iiif/helpers/vault";
import { expect, test } from "vitest";
import { cleanImageServiceIds } from "../helpers/clean-image-service-ids";

const id = "https://dlc.services/iiif-img/7/21/5ec473af-ef1e-3328-f0ef-5fe2ee7204c3";
const service = {
  "@id": id,
  "@type": "ImageService2",
  profile: "http://iiif.io/api/image/2/level1.json",
  protocol: "http://iiif.io/api/image",
};

test("exports a nested ImageService2 with only @id without changing the Vault", () => {
  const vault = new Vault();
  const root = { id: "https://example.org/manifest", type: "Manifest" as const };
  vault.loadManifestSync(root.id, {
    ...root,
    thumbnail: [{ id: id + "/full/200,/0/default.jpg", type: "Image", service: [{ ...service, id }] }],
    items: [],
  });
  const exported = vault.toPresentation3(root);
  const json = JSON.parse(JSON.stringify(cleanImageServiceIds(exported)));
  expect(json.thumbnail[0].service).toEqual([service]);
  expect(json.id).toBe(root.id);
  expect(vault.toPresentation3(root)).toEqual(exported);
  expect(exported).toMatchObject({ thumbnail: [{ service: [{ ...service, id }] }] });
});

test("preserves distinct identifiers, id-only services and other resource types", () => {
  const values = [
    service,
    { ...service, id: "https://example.org/other" },
    { id, type: "ImageService2" },
    { id, "@id": id, type: "ImageService3" },
    { id, "@id": id, type: "Canvas" },
  ];
  expect(cleanImageServiceIds(values)).toBe(values);
  expect(cleanImageServiceIds({ id, "@id": id, type: "ImageService2" })).toEqual({ "@id": id, type: "ImageService2" });
});
