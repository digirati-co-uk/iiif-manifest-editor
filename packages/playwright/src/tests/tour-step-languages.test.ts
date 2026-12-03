import { readFile } from "node:fs/promises";
import { expect, test } from "@playwright/test";

test("edits tour step translations and preserves existing languages", async ({ page }, testInfo) => {
  const manifestId = "https://exhibition.test/tour-languages.json";
  const canvasId = `${manifestId}/canvas`;
  const paintingId = `${canvasId}/painting`;
  const imageId = `${canvasId}/image.svg`;
  const regionStep = {
    id: `${canvasId}/region-step`,
    type: "Annotation",
    motivation: "tagging",
    target: `${canvasId}#xywh=10,10,300,200`,
    body: { type: "TextualBody", format: "text/html", value: "<h2>Original region</h2><p>English summary</p>" },
  };
  const imageStep = {
    id: `${canvasId}/image-step`,
    type: "Annotation",
    motivation: "tagging",
    target: { id: paintingId, type: "Annotation" },
  };
  await page.route(manifestId, (route) =>
    route.fulfill({
      json: {
        "@context": "http://iiif.io/api/presentation/3/context.json",
        id: manifestId,
        type: "Manifest",
        label: { en: ["Tour translations"] },
        items: [
          {
            id: canvasId,
            type: "Canvas",
            label: { en: ["Tour slide"] },
            width: 800,
            height: 600,
            items: [
              {
                id: `${canvasId}/items`,
                type: "AnnotationPage",
                items: [
                  {
                    id: paintingId,
                    type: "Annotation",
                    motivation: "painting",
                    target: canvasId,
                    label: { en: ["Original image"], nl: ["Oorspronkelijke afbeelding"] },
                    summary: { en: ["<p>Image summary</p>"], nl: ["<p>Afbeelding</p>"] },
                    body: { id: imageId, type: "Image", format: "image/svg+xml", width: 800, height: 600 },
                  },
                ],
              },
            ],
            annotations: [
              {
                id: `${canvasId}/tour`,
                type: "AnnotationPage",
                items: [regionStep, imageStep],
              },
            ],
          },
        ],
      },
    })
  );
  await page.route(imageId, (route) =>
    route.fulfill({
      contentType: "image/svg+xml",
      body: '<svg xmlns="http://www.w3.org/2000/svg" width="800" height="600"><rect width="800" height="600" fill="navy"/></svg>',
    })
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Open manifest URL", exact: true }).click();
  const open = page.getByRole("dialog", { name: "Open a Manifest from a URL", exact: true });
  await open.getByPlaceholder("Paste Manifest URL", { exact: true }).fill(manifestId);
  await open.getByRole("button", { name: "Open", exact: true }).click();
  await page.waitForURL(/\/editor\/[^/]+$/);
  await page.goto(`${new URL(page.url()).pathname}/exhibition/scroll`);
  await page.getByRole("button", { name: "Settings", exact: true }).click();
  const settings = page.getByRole("dialog", { name: "Settings", exact: true });
  await settings.getByLabel("Available languages", { exact: true }).fill("en, cy");
  await settings.getByRole("checkbox", { name: "Advanced language mode", exact: true }).check();
  await settings.getByRole("button", { name: "Close", exact: true }).click();

  await page.getByRole("button", { name: "Tour slide", exact: true }).click();
  await page.getByRole("tab", { name: "Tour steps", exact: true }).click();
  const region = page.locator(`[data-exhibition-tour-step-id="${regionStep.id}"]`);
  await region.getByRole("button", { name: "Edit", exact: true }).click();
  const language = region.getByRole("combobox", { name: "Language", exact: true });
  const label = region.getByRole("textbox", { name: "Label", exact: true });
  await expect(label).toHaveValue("Original region");
  await language.selectOption("cy");
  await expect(label).toHaveValue("");
  await label.fill("Rhanbarth");
  await region.locator("[contenteditable=true]").fill("Crynodeb Cymraeg");
  await language.selectOption("en");
  await expect(label).toHaveValue("Original region");
  await language.selectOption("cy");
  await expect(label).toHaveValue("Rhanbarth");
  await region.getByRole("button", { name: "Finish editing", exact: true }).click();
  await expect(region.getByRole("button", { name: "Edit", exact: true })).toBeVisible();

  const painting = page.locator(`[data-exhibition-tour-step-id="${imageStep.id}"]`);
  await painting.getByRole("button", { name: "Edit", exact: true }).click();
  await painting.getByRole("combobox", { name: "Language", exact: true }).selectOption("nl");
  const paintingLabel = painting.getByRole("textbox", { name: "Label", exact: true });
  await expect(paintingLabel).toHaveValue("Oorspronkelijke afbeelding");
  await paintingLabel.fill("Afbeelding");
  await painting.getByRole("button", { name: "Finish editing", exact: true }).click();

  const downloading = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download manifest", exact: true }).click();
  const path = testInfo.outputPath("tour-translations.json");
  await (await downloading).saveAs(path);
  const exported = JSON.parse(await readFile(path, "utf8"));
  expect(exported.items[0].annotations[0].items[0].body).toEqual([
    expect.objectContaining({ language: "en", value: regionStep.body.value }),
    expect.objectContaining({ language: "cy", value: "<h2>Rhanbarth</h2><p>Crynodeb Cymraeg</p>" }),
  ]);
  expect(exported.items[0].items[0].items[0]).toMatchObject({
    label: { en: ["Original image"], nl: ["Afbeelding"] },
    summary: { en: ["<p>Image summary</p>"], nl: ["<p>Afbeelding</p>"] },
  });
});
