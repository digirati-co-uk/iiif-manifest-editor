import { expect, test, type Page } from "@playwright/test";
import { exportExhibition, importExhibitionFile, reloadSavedExhibition } from "../pom/exhibition";

const viewer = process.env.EXHIBITION_VIEWER_URL;
test.skip(!viewer, "Requires the local Exhibition Viewer");
const rights = "https://creativecommons.org/licenses/by/4.0/";
const link = "https://example.org/catalogue";
const details = {
  summary: { en: ["Original summary"] },
  requiredStatement: { label: { en: ["Credit"] }, value: { en: ["Original credit"] } },
  metadata: Array.from({ length: 18 }, (_, i) => ({
    label: { en: ["Field " + i] },
    value: { en: [i === 0 ? '<strong>Object</strong> <a href="' + link + '">Catalogue</a>' : "Entry " + i] },
  })),
};
async function openPreview(page: Page, format: string) {
  if (format !== "Leeds exhibition scroll") {
    await page.getByRole("button", { name: "Choose preview", exact: true }).click();
    await page.getByRole("menuitem", { name: "Change exhibition format" }).click();
    await page.getByRole("button", { name: "Use " + format + " format", exact: true }).click();
  }
  await page
    .getByRole("navigation", { name: "Editor panels" })
    .getByRole("button", { name: "Preview", exact: true })
    .click();
  const frame = page.frameLocator('iframe[title="Exhibition preview"]');
  await expect(frame.locator("[data-iiif-editable]").first()).toBeAttached();
  return frame;
}

for (const format of ["Leeds exhibition", "Leeds exhibition scroll", "Leeds exhibition slideshow"]) {
  test(format + " preserves linked metadata, popup position and details edits", async ({ page, request }) => {
    test.setTimeout(100000);
    const fixture = await (await request.get(viewer + "/scroll-qa/kitchen-sink.json")).json();
    const canvas = { ...fixture.items[2], ...details, label: { en: ["Object slide"] } };
    await importExhibitionFile(page, { ...fixture, ...details, label: { en: ["Museum"] }, items: [canvas] });
    const frame = await openPreview(page, format);
    await page.getByRole("group", { name: "Preview editing" }).getByRole("button", { name: "Show all" }).click();
    for (const [title, prefix] of [
      ["Museum", "Exhibition"],
      ["Object slide", "Slide"],
    ]) {
      const trigger = frame.getByRole("button", { name: "Show information about " + title, exact: true }).first();
      await trigger.press("Enter");
      const dialog = frame.getByRole("dialog");
      await expect(dialog.locator("strong").filter({ hasText: "Object" })).toBeVisible();
      const anchor = dialog.getByRole("link", { name: "Catalogue" });
      await expect(anchor).toHaveAttribute("href", link);
      await expect(anchor).toHaveAttribute("target", "_blank");
      await dialog.evaluate((el) => {
        el.scrollTop = el.scrollHeight;
      });
      await expect.poll(() => dialog.evaluate((el) => el.scrollTop)).toBeGreaterThan(0);
      const previousScroll = await dialog.evaluate((el) => el.scrollTop);
      await dialog.press("PageUp");
      await expect.poll(() => dialog.evaluate((el) => el.scrollTop)).toBeLessThan(previousScroll);
      await expect(dialog).toBeVisible();
      const edits = [
        ["/metadata/17/value", prefix + " entry"],
        ["/metadata/17/label", prefix + " field"],
        ["/requiredStatement/value", prefix + " credit"],
        ["/requiredStatement/label", prefix + " attribution"],
        ["/rights", rights],
        ["/summary", prefix + " description"],
        ["/label", prefix + " title"],
      ] as const;
      for (const [path, value] of edits) {
        await test.step(prefix + " " + path, async () => {
          if (!(await dialog.isVisible())) await trigger.press("Enter");
          const target = dialog.locator('[data-iiif-path="' + path + '"]');
          await target.press("Enter");
          const active = page.locator("textarea:focus, input:focus, [contenteditable=true]:focus");
          await expect(active).toHaveCount(1);
          await active.fill(value);
          await active.blur();
          if (path !== "/label" && (await dialog.isVisible())) await expect(target).toContainText(value);
        });
      }
      if (await dialog.isVisible()) await dialog.press("Escape");
      const manifest = await exportExhibition(page);
      const saved = prefix === "Slide" ? manifest.items[0] : manifest;
      expect(saved.label.en).toEqual([prefix + " title"]);
      expect(saved.summary.en[0]).toContain(prefix + " description");
      expect(saved.requiredStatement.label.en).toEqual([prefix + " attribution"]);
      expect(saved.requiredStatement.value.en).toEqual([prefix + " credit"]);
      expect(saved.rights).toBe(rights);
      expect(saved.metadata.slice(0, 17)).toEqual(details.metadata.slice(0, 17));
      expect(saved.metadata[17]).toEqual({ label: { en: [prefix + " field"] }, value: { en: [prefix + " entry"] } });
    }
    const before = await exportExhibition(page);
    await reloadSavedExhibition(page, "Slide title");
    expect(await exportExhibition(page)).toEqual(before);
  });

  for (const index of [0, 1]) {
    test(format + " image pencil " + (index + 1) + " selects only its own painting", async ({ page, request }) => {
      const fixture = await (await request.get(viewer + "/scroll-qa/kitchen-sink.json")).json();
      const canvas = { ...fixture.items[3], behavior: ["multi-image", "w-12", "h-4"] };
      await importExhibitionFile(page, { ...fixture, items: [canvas] });
      const frame = await openPreview(page, format);
      const area = frame.locator('[data-iiif-area][data-iiif-path="/body"]').nth(index);
      await expect(area).toBeVisible();
      // Atlas handles pointer events on the canvas underneath this transparent marker.
      await area.hover({ force: true });
      await frame.getByRole("button", { name: "Edit image " + (index + 1), exact: true }).click();
      const toolbar = page.getByRole("toolbar", { name: "Image actions" });
      await expect(toolbar).toBeVisible();
      await expect(page.getByRole("button", { name: "Select image " + (2 - index), exact: true })).toBeVisible();
      const before = (await exportExhibition(page)).items[0].items[0].items;
      page.once("dialog", (dialog) => dialog.accept());
      await toolbar.getByRole("button", { name: "Remove image", exact: true }).click();
      const after = (await exportExhibition(page)).items[0].items[0].items;
      expect(after).toEqual([before[1 - index]]);
    });
  }
}
