// @vitest-environment jsdom
import { act } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { revealExhibitionPreviewField, useExhibitionPreviewReveal } from "./exhibition-preview-reveal";

function Listener() {
  useExhibitionPreviewReveal();
  return null;
}

test("Add credit expands an absent statement and focuses its value, leaving the label alone", async () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  vi.stubGlobal("CSS", { escape: (id: string) => id });
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([{}] as DOMRectList);
  const root = createRoot(document.createElement("div"));
  const panel = document.createElement("div");
  panel.dataset.panelId = "@manifest-editor/editor";
  document.body.append(panel);
  const id = "example_Manifest_requiredStatement";
  const section = document.createElement("div");
  section.id = "container_" + id;
  panel.append(section);
  const add = document.createElement("button");
  add.id = id;
  section.append(add);
  const value = document.createElement("input");
  const field = document.createElement("div");
  field.id = section.id + "_value";
  field.scrollIntoView = vi.fn();
  add.onclick = () => {
    const addValue = document.createElement("button");
    addValue.dataset.addValue = "";
    addValue.onclick = () => field.replaceChildren(value);
    field.append(addValue);
    section.innerHTML = "<button data-add-value>Label</button>";
    section.append(field);
  };
  try {
    act(() => root.render(<Listener />));
    revealExhibitionPreviewField({ resource: { id: "example", type: "Manifest" }, path: "/requiredStatement/value" });
    await vi.waitFor(() => expect(document.activeElement).toBe(value));
    expect(field.scrollIntoView).toHaveBeenCalledOnce();
  } finally {
    act(() => root.unmount());
    panel.remove();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
  }
});
