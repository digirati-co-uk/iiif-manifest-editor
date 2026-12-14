import { describe, expect, test, vi } from "vitest";
import { Vault } from "@iiif/helpers/vault";
import { Creator } from "../../../../packages/creator-api/src/Creator";
vi.mock("@manifest-editor/creators", () => ({
  audioAnnotation: {
    render: () => null,
    supportsResource: async () => ({ initialData: { url: "https://example.org/test.mp3" } }),
  },
}));
import { audioSlideCreator, createAudioSlide } from "./audio-slide-creator";

describe("audio slide creator", () => {
  test("paints Sound and attaches artwork using accompanyingCanvas", () => {
    const ctx: any = {
      generateId: () => "https://example.org/new",
      options: { initialData: {} },
      embed: (resource: any) => resource,
    };
    const result: any = createAudioSlide(
      {
        url: "https://example.org/test.mp3?download=1",
        duration: 20,
        artwork: "https://example.org/art.jpg",
        label: { en: ["Interview"] },
      },
      ctx
    );
    expect(result).toMatchObject({
      type: "Canvas",
      label: { en: ["Interview"] },
      duration: 20,
      behavior: ["audio", "w-12", "h-8"],
      items: [{ items: [{ body: { type: "Sound", format: "audio/mpeg", duration: 20 } }] }],
      accompanyingCanvas: { type: "Canvas", items: [{ items: [{ body: { type: "Image" } }] }] },
    });
    expect(result.behavior).not.toContain("autoplay");
  });
  test("round-trips accompanying artwork through manifest export and reload", async () => {
    const id = "https://example.org/exhibition";
    const ref = { id, type: "Manifest" } as const;
    const vault = new Vault();
    vault.loadSync(id, { ...ref, items: [] } as any);
    await new Creator(vault, [audioSlideCreator]).create(
      audioSlideCreator.id,
      { url: "https://example.org/recording.mp3", duration: 20, artwork: "https://example.org/art.jpg" },
      { parent: { resource: ref, property: "items" } }
    );
    const exported = vault.toPresentation3<any>(ref);
    expect(exported.items[0].accompanyingCanvas.type).toBe("Canvas");
    const reloaded = new Vault();
    reloaded.loadSync(id, exported);
    expect(reloaded.toPresentation3<any>(ref).items[0].accompanyingCanvas.items[0].items[0].body.id).toBe(
      "https://example.org/art.jpg"
    );
  });
  test("inherits audio URL detection and appears in each exhibition creator group", async () => {
    expect(await audioSlideCreator.supportsResource!("https://example.org/test.mp3", {} as any)).toMatchObject({
      initialData: { url: "https://example.org/test.mp3" },
    });
    expect(audioSlideCreator.tags).toEqual(
      expect.arrayContaining(["exhibition-slide", "exhibition-slideshow-slide", "exhibition-scroll-section"])
    );
  });
});
