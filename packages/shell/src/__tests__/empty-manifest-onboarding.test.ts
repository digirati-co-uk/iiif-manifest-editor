import { expect, test } from "vitest";
import { isEmptyUnformattedManifest } from "../PresetOnboarding/preset-template-selection";

test("only offer formats for a loaded empty manifest without a saved format", () => {
  const templates = [
    { id: "leeds", type: "scroll", label: "Leeds", summary: "", previewUrl: "", thumbnailUrl: "" } as const,
  ];
  expect(isEmptyUnformattedManifest(undefined, templates)).toBe(false);
  expect(isEmptyUnformattedManifest({}, templates)).toBe(false);
  expect(isEmptyUnformattedManifest({ items: [] }, templates)).toBe(true);
  expect(isEmptyUnformattedManifest({ items: [{}] }, templates)).toBe(false);
  expect(isEmptyUnformattedManifest({ items: [] }, [])).toBe(false);
  for (const format of ["scroll", "slideshow", "fullpage", "template-legacy"]) {
    expect(isEmptyUnformattedManifest({ items: [], behavior: [format] }, templates)).toBe(false);
  }
});
