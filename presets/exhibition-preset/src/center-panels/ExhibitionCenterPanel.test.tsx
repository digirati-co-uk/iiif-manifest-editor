import { Vault } from "@iiif/helpers/vault";
import { DelftExhibition } from "exhibition-viewer";
import type { ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { expect, test } from "vitest";

test("the bundled full-page viewer renders an audio slide from the editor vault", () => {
  const id = "https://example.org/exhibition";
  const canvasId = `${id}/canvas`;
  const vault = new Vault();
  vault.loadSync(id, {
    id,
    type: "Manifest",
    label: { en: ["Exhibition"] },
    items: [
      {
        id: canvasId,
        type: "Canvas",
        label: { en: ["Recording"] },
        duration: 10,
        width: 1920,
        height: 1080,
        items: [
          {
            id: `${canvasId}/page`,
            type: "AnnotationPage",
            items: [
              {
                id: `${canvasId}/painting`,
                type: "Annotation",
                motivation: "painting",
                target: canvasId,
                body: { id: "https://example.org/recording.mp3", type: "Sound", format: "audio/mpeg", duration: 10 },
              },
            ],
          },
        ],
      },
    ],
  } as any);
  const html = renderToStaticMarkup(
    <DelftExhibition
      manifest={id}
      skipLoadManifest
      customVault={vault as unknown as ComponentProps<typeof DelftExhibition>["customVault"]}
      options={{ disablePresentation: true, hideTableOfContents: true, hideTitle: true }}
    />
  );
  expect(html).toContain('aria-label="Play Recording"');
  expect(html).toContain('src="https://example.org/recording.mp3"');
});
