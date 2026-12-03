import { Vault } from "@iiif/helpers";
import { describe, expect, test, vi } from "vitest";
import { applyCanvasOption, getCanvasOptions } from "./exhibition-preview-options";

// The layout rules sit beside sidebar components. Their editor packages need a browser, and the rules do not.
vi.mock("@manifest-editor/editors", () => ({
  getInternationalStringText: (value?: Record<string, string[]>) =>
    Object.values(value || {})
      .flat()
      .join(""),
}));
vi.mock("@manifest-editor/shell", () => ({}));
vi.mock("@manifest-editor/components", () => ({}));

const manifest = "https://example.org/manifest";

describe("preview canvas options", () => {
  function load(behavior: string[]) {
    const vault = new Vault();
    vault.loadManifestSync(manifest, {
      id: manifest,
      type: "Manifest",
      label: { en: ["Manifest"] },
      items: ["cover", "slide"].map((name) => ({
        id: `https://example.org/${name}`,
        type: "Canvas",
        width: 1000,
        height: 500,
        behavior: name === "slide" ? behavior : [],
        items: [],
      })),
    } as any);
    const items = vault.get<any>({ id: manifest, type: "Manifest" }).items;
    const canvas = () => vault.get<any>({ id: "https://example.org/slide", type: "Canvas" });
    return { vault: vault as any, items, canvas };
  }

  test("offers only what the layout shows", () => {
    const { vault, items, canvas } = load(["w-6", "h-4"]);
    expect(getCanvasOptions(vault, canvas(), items, "fullpage").map((group) => group.id)).toEqual([
      "placement",
      "width",
    ]);
    expect(getCanvasOptions(vault, canvas(), items, "slideshow").map((group) => group.id)).toEqual(["placement"]);
    expect(getCanvasOptions(vault, canvas(), items, "scroll")).toEqual([]);
  });

  test("applies an offered choice and ignores anything else", () => {
    const { vault, items, canvas } = load(["w-6", "h-4"]);
    expect(applyCanvasOption(vault, canvas(), items, "slideshow", "width", "12")).toBe(false);
    expect(applyCanvasOption(vault, canvas(), items, "fullpage", "placement", "right")).toBe(true);
    expect(canvas().behavior).toContain("right");
    expect(applyCanvasOption(vault, canvas(), items, "fullpage", "width", "12")).toBe(true);
    expect(canvas().behavior).toContain("w-12");
    expect(canvas().behavior).not.toContain("w-6");
  });
});
