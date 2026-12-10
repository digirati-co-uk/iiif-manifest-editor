import type { Collection, Manifest } from "@iiif/presentation-3";
import type { SandboxPreset } from "../../utilties/release-approvals/contract";

const context = "http://iiif.io/api/presentation/3/context.json";
const manifestId = "https://example.org/release-sandbox/river-landscapes";

export function sandboxSample(preset: SandboxPreset): Manifest | Collection {
  if (preset !== "collection") return sampleManifest(preset);
  return {
    "@context": context,
    id: "https://example.org/release-sandbox/collection",
    type: "Collection",
    label: { en: ["Sample collection"] },
    items: [sampleManifest("manifest")],
  };
}

function sampleManifest(preset: "manifest" | "exhibition"): Manifest {
  const photos = [
    { id: "17da5645-e7b1-8870-1de4-ac34fa58420a", title: "Ferry on the Citarum River", width: 5783, height: 4483 },
    { id: "da557f24-cded-7360-62f5-b9eae0c2656f", title: "Water management on the Citarum", width: 4135, height: 2950 },
  ];
  return {
    "@context": context,
    id: manifestId,
    type: "Manifest",
    label: { en: ["River landscapes in Java"] },
    ...(preset === "exhibition" ? { behavior: ["fullpage", "template-exhibition-fullpage"] } : {}),
    summary: { en: ["Two photographs from TU Delft Library’s Irrigation Knowledge exhibition."] },
    items: photos.map((photo, index) => {
      const id = `${manifestId}/canvas/${index + 1}`;
      const service = `https://dlc.services/iiif-img/7/21/${photo.id}`;
      return {
        id,
        type: "Canvas",
        label: { en: [photo.title] },
        width: photo.width,
        height: photo.height,
        thumbnail: [{ id: `${service}/full/!600,600/0/default.jpg`, type: "Image", format: "image/jpeg" }],
        ...(preset === "exhibition" ? { behavior: ["w-10", "h-8", "image"] } : {}),
        items: [
          {
            id: `${id}/page`,
            type: "AnnotationPage",
            items: [
              {
                id: `${id}/painting`,
                type: "Annotation",
                motivation: "painting",
                target: id,
                body: {
                  id: `${service}/full/full/0/default.jpg`,
                  type: "Image",
                  format: "image/jpeg",
                  width: photo.width,
                  height: photo.height,
                  service: [
                    { "@id": service, "@type": "ImageService2", profile: "http://iiif.io/api/image/2/level2.json" },
                  ],
                },
              },
            ],
          },
        ],
      };
    }),
  };
}
