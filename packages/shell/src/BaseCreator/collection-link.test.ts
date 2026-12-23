import { afterEach, expect, test, vi } from "vitest";
import { resolveCollectionItem } from "./collection-link";

const item = "https://explore.library.leeds.ac.uk/special-collections-explore/746778";
const manifest = "https://iiif.library.leeds.ac.uk/presentation/cc/test";
afterEach(() => vi.unstubAllGlobals());

test("hands the Leeds manifest to the browser after a single cancellable request", async () => {
  const fetch = vi.fn().mockResolvedValue(new Response(`<p>Manifest: ${manifest}</p>`));
  vi.stubGlobal("fetch", fetch);
  const { signal } = new AbortController();
  expect(await resolveCollectionItem(item, signal)).toBe(manifest);
  expect(fetch).toHaveBeenCalledExactlyOnceWith(item, { signal });
});

test("a missing manifest or a failed response does not hand off to browser home", async () => {
  vi.stubGlobal(
    "fetch",
    vi
      .fn()
      .mockResolvedValueOnce(new Response("<p>Unavailable</p>"))
      .mockResolvedValueOnce(new Response("", { status: 503 }))
  );
  const { signal } = new AbortController();
  expect(await resolveCollectionItem(item, signal)).toBeNull();
  expect(await resolveCollectionItem(item, signal)).toBeNull();
});

test("ordinary links and collection search pages retain the regular creator checks", () => {
  const { signal } = new AbortController();
  expect(resolveCollectionItem(manifest, signal)).toBeUndefined();
  expect(resolveCollectionItem(item.replace("746778", "search?q=books"), signal)).toBeUndefined();
});
