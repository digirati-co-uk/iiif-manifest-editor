import { describe, expect, test } from "vitest";
import { getAnnotationTargetBox } from "./slideshow-content-positioning";

describe("getAnnotationTargetBox", () => {
  test("keeps a bare canvas target on the whole canvas", () => {
    const canvas = {
      id: "https://example.org/canvas/1",
      width: 900,
      height: 600,
      behavior: ["left"],
    };

    expect(
      getAnnotationTargetBox(
        { target: canvas.id },
        canvas,
      ),
    ).toEqual({ x: 0, y: 0, width: 900, height: 600 });
  });
});

import { getHtmlPaintings, supportsTourSteps } from "./slideshow-content-positioning";

test("audio slides do not offer image tour steps", () => {
  expect(supportsTourSteps({ get: (value: any) => value }, { behavior: ["audio"] })).toBe(false);
  const canvas = { items: [{ items: [{ motivation: ["painting"], body: [{ type: "Sound", id: "https://example.org/audio.mp3" }] }] }] };
  expect(supportsTourSteps({ get: (value: any) => value }, canvas)).toBe(false);
});

test("converted HTML slides edit the original painting annotation, independently of summary", () => {
  const body = { id: "body", type: "TextualBody", format: "text/html", language: "en", value: "<p>Original</p>" };
  const painting = { id: "painting", type: "Annotation", motivation: ["painting"], body: [{ id: body.id }] };
  const vault = { get: (ref: any) => ref.id === body.id ? body : ref };
  const canvas = { items: [{ items: [painting, { ...painting, motivation: ["commenting"] }] }] };
  expect(getHtmlPaintings(vault, canvas)).toEqual([painting]);
  expect(supportsTourSteps(vault, canvas)).toBe(false);
  const image = { ...painting, body: [{ type: "Image", id: "image" }] };
  const mixed = { items: [{ items: [painting, image] }] };
  expect(getHtmlPaintings(vault, mixed)).toEqual([painting]);
  expect(supportsTourSteps(vault, mixed)).toBe(true);
});
