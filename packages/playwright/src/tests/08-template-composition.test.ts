import { exportExhibition as exported, importExhibitionFile } from "../pom/exhibition";
import { expect, test, type Page } from "@playwright/test";
import delft from "../fixtures/delft/irrigation-collage.json";

const service = delft.items[0].items[0].items[0].body.service[0];
async function addAt(page: Page, number: number, serviceId = service["@id"]) {
  await page.getByRole("button", { name: `Add image to position ${number}`, exact: true }).click();
  await page.getByRole("textbox", { name: "Paste a link", exact: true }).fill(`${serviceId}/info.json`);
  await page.getByRole("button", { name: "Use link", exact: true }).click();
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Add content", exact: true })).toBeHidden();
}
test("discarding a canvas resize preserves newly added images", async ({ page }) => {
  test.setTimeout(120_000);
  await page.route(`${service["@id"]}/info.json`, (route) => route.fulfill({ json: service }));
  await page.goto("/");
  await page.getByRole("button", { name: "Create Exhibition", exact: true }).click();
  await page.getByRole("button", { name: "Start building", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Dismiss", exact: true }).click();
  await page.getByRole("button", { name: "Start adding content", exact: true }).click();
  await page.getByRole("option", { name: "Multiple images", exact: true }).click();
  await page.getByRole("button", { name: "Create canvas", exact: true }).click();
  await addAt(page, 1);
  await addAt(page, 2);
  const before = (await exported(page)).items[0];
  expect(before.items[0].items).toHaveLength(2);

  await page.getByRole("button", { name: "Resize canvas", exact: true }).click();
  const edge = (await page.getByRole("button", { name: "Resize canvas left edge", exact: true }).boundingBox())!;
  await page.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2);
  await page.mouse.down();
  await page.mouse.move(edge.x + edge.width / 2 + 60, edge.y + edge.height / 2, { steps: 10 });
  await page.mouse.up();
  const resized = (await exported(page)).items[0];
  expect(resized.width).toBeLessThan(before.width);
  expect(resized.items[0].items).toHaveLength(2);

  await page.getByRole("button", { name: "Discard changes", exact: true }).click();
  expect((await exported(page)).items[0]).toEqual(before);
  await expect(page.getByRole("button", { name: "Select image 1", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Select image 2", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: /Add image to position/ })).toHaveCount(0);
});
test("guided composition keeps slots, stacking and discard across resize and removal", async ({ page }) => {
  test.setTimeout(120_000);
  await page.route(`${service["@id"]}/info.json`, (route) => route.fulfill({ json: service }));
  await page.goto("/");
  await page.getByRole("button", { name: "Create Exhibition", exact: true }).click();
  await page.getByRole("button", { name: "Start building", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Dismiss", exact: true }).click();
  await page.getByRole("button", { name: "Start adding content", exact: true }).click();
  await page.getByRole("option", { name: "Multiple images", exact: true }).click();
  await page.getByRole("radio", { name: "Hero + inset", exact: true }).check();
  await page.getByRole("button", { name: "Create canvas", exact: true }).click();
  await expect(page.getByRole("tab", { name: "Images", exact: true })).toHaveAttribute("aria-selected", "true");
  await addAt(page, 2);
  const inset = (await exported(page)).items[0].items[0].items[0];
  await expect(page.getByRole("button", { name: "Add image to position 1", exact: true })).toBeVisible();
  await addAt(page, 1);
  const filled = (await exported(page)).items[0];
  expect(filled.items[0].items[1].id).toBe(inset.id);
  await expect(page.getByText("Editing composition")).toBeHidden();
  await page.getByRole("spinbutton", { name: "Width (px)", exact: true }).fill("6000");
  await page.getByRole("button", { name: "Apply size", exact: true }).click();
  const resized = (await exported(page)).items[0];
  expect(resized.items[0].items[0].target).not.toEqual(filled.items[0].items[0].target);
  await page.getByRole("region", { name: "Canvas size" }).getByRole("button", { name: "Undo", exact: true }).click();
  expect((await exported(page)).items[0]).toEqual(filled);
  // Removing asks first: declining keeps the image, accepting leaves its position empty.
  const positions = page.getByRole("list", { name: "Image positions" });
  page.once("dialog", (dialog) => dialog.dismiss());
  await positions.getByRole("button", { name: "Remove", exact: true }).first().click();
  expect((await exported(page)).items[0].items[0].items).toHaveLength(2);
  page.once("dialog", (dialog) => dialog.accept());
  await positions.getByRole("button", { name: "Remove", exact: true }).first().click();
  await expect(page.getByRole("button", { name: "Add image to position 1", exact: true })).toBeVisible();
  const restored = await exported(page);
  expect(restored.items[0].items[0].items).toHaveLength(1);
  expect(JSON.stringify(restored)).not.toContain("canvas-layout");
});

test("positions swap immediately, cancelling a replacement is safe and saved assignments survive reload", async ({
  page,
}) => {
  test.setTimeout(120_000);
  await page.route(`${service["@id"]}/info.json`, (route) => route.fulfill({ json: service }));
  await page.goto("/");
  await page.getByRole("button", { name: "Create Exhibition", exact: true }).click();
  await page.getByRole("button", { name: "Start building", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Dismiss", exact: true }).click();
  await page.getByRole("button", { name: "Start adding content", exact: true }).click();
  await page.getByRole("option", { name: "Multiple images", exact: true }).click();
  await page.getByRole("button", { name: "Create canvas", exact: true }).click();
  await addAt(page, 2);
  await addAt(page, 1);
  const beforeSwap = (await exported(page)).items[0];
  await page.getByRole("button", { name: "Move position 1 down", exact: true }).click();
  const swapped = (await exported(page)).items[0];
  expect(swapped.items[0].items.map((item: any) => item.id)).toEqual(
    beforeSwap.items[0].items.map((item: any) => item.id).reverse()
  );
  const positions = page.getByRole("list", { name: "Image positions" });
  await positions.getByRole("button", { name: "Replace", exact: true }).first().click();
  await page
    .getByRole("dialog", { name: "Add content", exact: true })
    .getByRole("button", { name: "Close", exact: true })
    .click();
  expect((await exported(page)).items[0]).toEqual(swapped);
  await positions.getByRole("button", { name: "Replace", exact: true }).first().click();
  await page.getByRole("textbox", { name: "Paste a link", exact: true }).fill(`${service["@id"]}/info.json`);
  await page.getByRole("button", { name: "Use link", exact: true }).click();
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Add content", exact: true })).toBeHidden();
  const replaced = (await exported(page)).items[0];
  expect(replaced.items[0].items).toHaveLength(2);
  expect(replaced.items[0].items[0].id).not.toBe(swapped.items[0].items[0].id);
  expect(replaced.items[0].items[0].target).toEqual(swapped.items[0].items[0].target);
  const projectId = new URL(page.url()).pathname.split("/")[2];
  await expect
    .poll(() =>
      page.evaluate(
        ({ projectId, canvasId }) =>
          new Promise((resolve, reject) => {
            const request = indexedDB.open("manifest-editor-projects-v2");
            request.onerror = () => reject(request.error);
            request.onsuccess = () => {
              const db = request.result;
              const tx = db.transaction("manifest-editor-project-store", "readonly");
              const saved = tx.objectStore("manifest-editor-project-store").get(projectId!);
              saved.onsuccess = () =>
                resolve(
                  saved.result?.vaultData?.meta?.[canvasId]?.["canvas-layout"]?.state?.slots.map(
                    (slot: any) => slot.annotationIds[0]
                  )
                );
              tx.oncomplete = () => db.close();
            };
          }),
        { projectId, canvasId: swapped.id }
      )
    )
    .toEqual(replaced.items[0].items.map((item: any) => item.id));
  await page.reload();
  await page.getByRole("button", { name: "Edit slide Untitled collage", exact: true }).click();
  expect((await exported(page)).items[0]).toEqual(replaced);
});

test("resizing reapplies the layout by default, can be undone, and can be switched off first", async ({ page }) => {
  test.setTimeout(120_000);
  await page.route(`${service["@id"]}/info.json`, (route) => route.fulfill({ json: service }));
  await page.goto("/");
  await page.getByRole("button", { name: "Create Exhibition", exact: true }).click();
  await page.getByRole("button", { name: "Start building", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Dismiss", exact: true }).click();
  await page.getByRole("button", { name: "Start adding content", exact: true }).click();
  await page.getByRole("option", { name: "Multiple images", exact: true }).click();
  await page.getByRole("button", { name: "Create canvas", exact: true }).click();
  await addAt(page, 1);
  await addAt(page, 2);
  const before = (await exported(page)).items[0];

  await expect(page.getByText("Arranged with")).toHaveCount(0);
  const reapply = page.getByRole("checkbox", { name: "Reapply layout when resizing", exact: true });
  await expect(reapply).toBeChecked();
  await page.getByRole("spinbutton", { name: "Width (px)", exact: true }).fill("6000");
  await page.getByRole("button", { name: "Apply size", exact: true }).click();
  await expect(page.getByText("layout reapplied")).toBeVisible();
  const reflowed = (await exported(page)).items[0];
  expect(reflowed.items[0].items[0].target).not.toEqual(before.items[0].items[0].target);

  await page.getByRole("region", { name: "Canvas size" }).getByRole("button", { name: "Undo", exact: true }).click();
  expect((await exported(page)).items[0]).toEqual(before);

  await reapply.uncheck();
  await page.getByRole("spinbutton", { name: "Width (px)", exact: true }).fill("6000");
  await page.getByRole("button", { name: "Apply size", exact: true }).click();
  const kept = (await exported(page)).items[0];
  expect(kept.width).toBe(6000);
  expect(kept.items[0].items[0].target).toEqual(before.items[0].items[0].target);

  // Dragging the canvas edge on an untouched template reflows it automatically too.
  await page.getByRole("button", { name: "Resize canvas", exact: true }).click();
  const edge = (await page.getByRole("button", { name: "Resize canvas right edge", exact: true }).boundingBox())!;
  await page.mouse.move(edge.x + edge.width / 2, edge.y + edge.height / 2);
  await page.mouse.down();
  await page.mouse.move(edge.x + edge.width / 2 - 60, edge.y + edge.height / 2, { steps: 10 });
  await page.mouse.up();
  const dragged = (await exported(page)).items[0];
  expect(dragged.width).toBeLessThan(kept.width);
  expect(dragged.items[0].items[0].target).not.toEqual(kept.items[0].items[0].target);
  await expect(page.getByText("Custom arrangement")).toHaveCount(0);

  // Images stay selectable after a canvas resize, without having to leave and re-enter edit mode.
  await page.getByRole("button", { name: "Done", exact: true }).first().click();
  await page.getByRole("button", { name: "Select image 2", exact: true }).click();
  await expect(page.getByRole("toolbar", { name: "Image actions" })).toBeVisible();
});

test("the editing bar only appears after a manual move, and clicking the background confirms it", async ({ page }) => {
  test.setTimeout(120_000);
  await page.route(`${service["@id"]}/info.json`, (route) => route.fulfill({ json: service }));
  await page.goto("/");
  await page.getByRole("button", { name: "Create Exhibition", exact: true }).click();
  await page.getByRole("button", { name: "Start building", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Dismiss", exact: true }).click();
  await page.getByRole("button", { name: "Start adding content", exact: true }).click();
  await page.getByRole("option", { name: "Multiple images", exact: true }).click();
  await page.getByRole("radio", { name: "Hero + inset", exact: true }).check();
  await page.getByRole("button", { name: "Create canvas", exact: true }).click();
  await addAt(page, 1);
  await addAt(page, 2);
  const bar = page.getByText("Editing composition");
  await expect(bar).toBeHidden();

  // Resizing the slide keeps every image selectable on the canvas.
  await page.getByRole("spinbutton", { name: "Width (px)", exact: true }).fill("4500");
  await page.getByRole("button", { name: "Apply size", exact: true }).click();
  await expect(page.getByRole("button", { name: "Select image 1", exact: true })).toBeVisible();
  await expect(page.getByRole("button", { name: "Select image 2", exact: true })).toBeVisible();
  await expect(bar).toBeHidden();

  await page.getByRole("button", { name: "Select image 2", exact: true }).click();
  await expect(page.getByRole("toolbar", { name: "Image actions" })).toBeVisible();
  const selection = (await page
    .locator('svg:has(> title:text-is("Annotation Editor")) > polygon')
    .first()
    .boundingBox())!;
  await page.mouse.move(selection.x + selection.width / 2, selection.y + selection.height / 2);
  await page.mouse.down();
  await page.mouse.move(selection.x - 60, selection.y - 40, { steps: 10 });
  await page.mouse.up();
  await expect(bar).toBeVisible();

  const viewer = (await page.locator(".atlas-canvas").boundingBox())!;
  await page.mouse.click(viewer.x + viewer.width - 24, viewer.y + viewer.height / 2);
  await expect(page.getByRole("toolbar", { name: "Image actions" })).toBeHidden();
  await expect(bar).toBeHidden();
  await expect(page.getByRole("button", { name: "Select image 2", exact: true })).toBeVisible();
  // A hand-arranged slide no longer reflows on its own; an untouched one does.
  await expect(page.getByText("Custom arrangement")).toBeVisible();
  await expect(page.getByRole("checkbox", { name: "Reapply layout when resizing", exact: true })).not.toBeChecked();
});

const source = (position: number) => `https://images.example.org/iiif/${position}`;

async function startMultiImage(page: Page) {
  await page.route("https://images.example.org/iiif/*/info.json", (route) =>
    route.fulfill({ json: { ...service, "@id": route.request().url().replace("/info.json", "") } })
  );
  await page.goto("/");
  await page.getByRole("button", { name: "Create Exhibition", exact: true }).click();
  await page.getByRole("button", { name: "Start building", exact: true }).click();
  await page.getByRole("alertdialog").getByRole("button", { name: "Dismiss", exact: true }).click();
  await page.getByRole("button", { name: "Start adding content", exact: true }).click();
  await page.getByRole("option", { name: "Multiple images", exact: true }).click();
}

test("switching populated layouts preserves image identities and hides undersized templates", async ({ page }) => {
  test.setTimeout(120_000);
  await startMultiImage(page);
  const layout = (name: string) => page.getByRole("radio", { name, exact: true });
  await layout("Six images").check();
  await page.getByRole("button", { name: "Create canvas", exact: true }).click();
  for (const position of [6, 2, 4]) await addAt(page, position, source(position));
  const paintings = async () =>
    (await exported(page)).items[0].items[0].items as { id: string; target: string; body: { id: string } }[];
  const before = await paintings();
  const identities = (images: typeof before) => images.map(({ id, body }) => [id, body.id]).sort();
  expect(new Set(before.map((image) => image.body.id)).size).toBe(3);
  await expect(layout("Side by side")).toHaveCount(0);
  await expect(layout("Hero + inset")).toHaveCount(0);
  for (const [name, empty] of [
    ["Three columns", 0],
    ["Four images", 1],
    ["Gallery wall", 3],
  ] as const) {
    await layout(name).check();
    await expect(page.getByRole("button", { name: /Add image to position/ })).toHaveCount(empty);
    const after = await paintings();
    expect(identities(after)).toEqual(identities(before));
    expect(new Set(after.map((image) => image.target)).size).toBe(3);
    expect(after.map((image) => image.target)).not.toEqual(before.map((image) => image.target));
  }
});

test("portrait compositions keep images in bounds across every template and at full capacity", async ({ page }) => {
  test.setTimeout(120_000);
  await startMultiImage(page);
  await page.getByRole("button", { name: /Portrait/ }).click();
  await page.getByRole("button", { name: "Create canvas", exact: true }).click();
  for (const n of [2, 1]) await addAt(page, n, source(n));
  const slots = page.getByRole("button", { name: /Add image to position/ });
  const positions = async (count: number) => {
    const canvas = (await exported(page)).items[0];
    expect([canvas.width, canvas.height]).toEqual([2000, 3000]);
    const images = canvas.items[0].items;
    expect(images).toHaveLength(count);
    for (const [index, image] of images.entries()) {
      expect(image.body.id).toContain(source(index + 1) + "/");
      const [x, y, w, h] = image.target.split("#xywh=")[1].split(",").map(Number);
      expect(Math.min(x, y)).toBeGreaterThanOrEqual(0);
      expect(Math.min(w, h)).toBeGreaterThan(0);
      expect(x + w).toBeLessThanOrEqual(canvas.width);
      expect(y + h).toBeLessThanOrEqual(canvas.height);
    }
  };
  for (const [name, capacity] of Object.entries({
    "Side by side": 2,
    "Three columns": 3,
    "Feature left": 3,
    "Feature above": 3,
    "Four images": 4,
    "Six images": 6,
    "Hero + inset": 2,
    "Offset pair": 2,
    Cascade: 4,
    Stacked: 4,
    Scatter: 5,
    "Gallery wall": 6,
  })) {
    await page.getByRole("radio", { name, exact: true }).check();
    await expect(slots).toHaveCount(capacity - 2);
    await positions(2);
  }
  for (const n of [6, 3, 5, 4]) await addAt(page, n, source(n));
  await expect(slots).toHaveCount(0);
  await expect(page.getByRole("radio", { name: "Scatter", exact: true })).toHaveCount(0);
  await positions(6);
  await page.getByRole("radio", { name: "Six images", exact: true }).check();
  await positions(6);
});

test("a populated overlapping layout survives different-source replacement and file reimport", async ({ page }) => {
  await startMultiImage(page);
  await page.getByRole("radio", { name: "Hero + inset", exact: true }).check();
  await page.getByRole("button", { name: "Create canvas", exact: true }).click();
  await addAt(page, 1, source(1));
  await addAt(page, 2, source(2));
  const before = (await exported(page)).items[0].items[0].items;
  const positions = page.getByRole("list", { name: "Image positions" });
  await positions.getByRole("button", { name: "Replace", exact: true }).last().click();
  await page.getByRole("textbox", { name: "Paste a link", exact: true }).fill(source(3) + "/info.json");
  await page.getByRole("button", { name: "Use link", exact: true }).click();
  await page.getByRole("button", { name: "Create", exact: true }).click();
  await expect(page.getByRole("dialog", { name: "Add content" })).toBeHidden();
  const manifest = await exported(page);
  const [base, inset] = manifest.items[0].items[0].items;
  expect(base).toEqual(before[0]);
  expect(inset.body.id).toContain(source(3) + "/");
  expect(inset.target).toEqual(before[1].target);
  const previous = page.url();
  await importExhibitionFile(page, manifest);
  expect(page.url()).not.toBe(previous);
  expect((await exported(page)).items).toEqual(manifest.items);
});

test("cropped paintings and tour regions survive reimport and removal of the overlapping image", async ({ page }) => {
  const canvas = delft.items[0];
  const [first, second] = canvas.items[0].items;
  const region = "120,200,3000,2300";
  const tag = {
    id: canvas.id + "/step",
    type: "Annotation",
    motivation: "tagging",
    target: {
      type: "SpecificResource",
      source: canvas.id,
      selector: { type: "FragmentSelector", value: "xywh=420,460,100,40" },
    },
    body: {
      id: canvas.id + "/step/text",
      type: "TextualBody",
      format: "text/html",
      language: "en",
      value: "<p>Overlap</p>",
    },
  };
  const cropped = {
    ...first,
    body: { type: "SpecificResource", source: first.body, selector: { type: "ImageApiSelector", region } },
  };
  const slide = {
    ...canvas,
    behavior: ["w-12", "h-4", "multi-image"],
    items: [{ ...canvas.items[0], items: [cropped, second] }],
    annotations: [{ ...canvas.annotations[0], items: [tag] }],
  };
  await importExhibitionFile(page, { ...delft, items: [slide] });
  const thumbnail = page
    .getByRole("button", { name: "Edit slide Citarum River, then and now" })
    .locator("..")
    .locator("img");
  await expect(thumbnail).toHaveCount(2);
  // Check the proportions of each painting, even in a short, wide grid cell.
  for (const [index, painting] of [first, second].entries()) {
    const [, , w, h] = painting.target.split("xywh=")[1].split(",").map(Number);
    const box = await thumbnail.nth(index).boundingBox();
    expect(box!.width / box!.height).toBeCloseTo(w / h, 2);
  }
  const saved = await exported(page);
  const subject = saved.items[0];
  expect(subject.items[0].items[0].body.selector.region).toBe(region);
  expect(subject.annotations[0].items[0].target).toBe(canvas.id + "#" + tag.target.selector.value);
  await importExhibitionFile(page, saved);
  expect((await exported(page)).items).toEqual(saved.items);
  await page.getByRole("button", { name: "Edit slide Citarum River, then and now" }).click();
  await page
    .locator(".exhibition-slideshow-current-toolbar")
    .getByRole("button", { name: "Edit", exact: true })
    .click();
  await page.getByRole("tab", { name: "Images", exact: true }).click();
  await page.getByRole("button", { name: "Select image 2", exact: true }).click();
  page.once("dialog", (d) => d.accept());
  await page.getByRole("button", { name: "Remove image", exact: true }).click();
  const after = (await exported(page)).items[0];
  expect(after.items[0].items).toEqual([subject.items[0].items[0]]);
  expect(after.annotations).toEqual(subject.annotations);
});
