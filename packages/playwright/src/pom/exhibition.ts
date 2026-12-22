import { readFile } from "node:fs/promises";
import { expect, type Page } from "@playwright/test";

export async function exportExhibition(page: Page) {
  const pending = page.waitForEvent("download");
  await page.getByRole("button", { name: "Download manifest", exact: true }).click();
  const download = await pending;
  return JSON.parse(await readFile((await download.path())!, "utf8"));
}

// The download reads the live vault. Reload only once the workspace has also saved the edit.
export async function reloadSavedExhibition(page: Page, marker: string) {
  await expect
    .poll(
      () =>
        page.evaluate(
          (marker) =>
            new Promise<boolean>((resolve, reject) => {
              const request = indexedDB.open("manifest-editor-projects-v2");
              request.onerror = () => reject(request.error);
              request.onsuccess = () => {
                const db = request.result;
                const store = db
                  .transaction("manifest-editor-project-store")
                  .objectStore("manifest-editor-project-store");
                const saved = store.get(location.pathname.split("/")[2]!);
                saved.onsuccess = () =>
                  resolve(JSON.stringify(saved.result?.vaultData?.entities ?? {}).includes(marker));
                saved.onerror = () => reject(saved.error);
                db.close();
              };
            }),
          marker
        ),
      { timeout: 10000 }
    )
    .toBe(true);
  await page.reload();
}

// Import the actual JSON in a clean workspace, without restoring the project's layout metadata.
export async function importExhibitionFile(page: Page, manifest: unknown) {
  await page.addInitScript(() => {
    Reflect.deleteProperty(window, "showOpenFilePicker");
    localStorage.setItem("tour_step/exhibition-editor", "false");
  });
  await page.goto("/");
  const chooser = page.waitForEvent("filechooser");
  await page.getByRole("button", { name: "Open manifest file" }).click();
  await (
    await chooser
  ).setFiles({ name: "exhibition.json", mimeType: "application/json", buffer: Buffer.from(JSON.stringify(manifest)) });
  await page.waitForURL(/\/editor\/[^/]+$/);
  await page.goto(new URL(page.url()).pathname + "/exhibition");
}
