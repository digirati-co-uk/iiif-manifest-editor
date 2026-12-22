import { afterEach, expect, test, vi } from "vitest";
import { selectEditorTab } from "../BaseEditor/BaseEditor";
import { revealEditorField } from "../Layout/reveal-editor-field";
import type { EditorDefinition } from "../Layout/Layout.types";

const resource = { id: "example", type: "Canvas" };
let cancel: (() => void) | undefined;
afterEach(() => {
  cancel?.();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
  document.body.replaceChildren();
});

test("available editors determine the property tab, with explicit preset tabs taking priority", () => {
  const tab = (id: string, properties: string[]): EditorDefinition => ({
    id,
    label: id,
    supports: { properties, resourceTypes: ["Canvas"], edit: true },
    component: () => null,
  });
  const tabs = [
    tab("overview", []),
    tab("technical", ["width"]),
    tab("descriptive", ["label", "rights"]),
    tab("metadata", ["metadata"]),
  ];
  expect(selectEditorTab(tabs, undefined, "width")).toBe("technical");
  expect(selectEditorTab(tabs, undefined, "rights")).toBe("descriptive");
  expect(selectEditorTab(tabs, "hidden", "metadata")).toBe("metadata");
  expect(selectEditorTab(tabs, "overview", "label")).toBe("overview");
  expect(selectEditorTab(tabs, undefined, "other")).toBe("overview");
});

function sidebar(property: string) {
  vi.useFakeTimers();
  vi.stubGlobal("CSS", { escape: (text: string) => text });
  vi.spyOn(HTMLElement.prototype, "getClientRects").mockReturnValue([{ width: 20 }] as unknown as DOMRectList);
  const panel = document.createElement("div");
  panel.dataset.panelId = "@manifest-editor/editor";
  const section = document.createElement("div");
  section.id = "container_example_Canvas_" + property;
  section.scrollIntoView = vi.fn();
  panel.append(section);
  document.body.append(panel);
  return section;
}

test("Diff highlights a metadata section without adding a row, and cleanup removes the ring", () => {
  const section = sidebar("metadata");
  const add = document.createElement("button");
  add.dataset.metadataAdd = "";
  add.onclick = vi.fn();
  section.append(add);
  cancel = revealEditorField(resource, { path: "/metadata" });
  vi.advanceTimersByTime(80);
  expect(section.scrollIntoView).toHaveBeenCalledOnce();
  expect(add.onclick).not.toHaveBeenCalled();
  expect(document.querySelector(".manifest-editor-field-ring")).toBeTruthy();
  cancel();
  expect(document.querySelector(".manifest-editor-field-ring")).toBeNull();
});

test("Diff highlights a language without selecting text, while viewer edits focus and select it", () => {
  const section = sidebar("label");
  section.innerHTML = '<input value="English"><div data-content-language="nl"><input value="Nederlands"></div>';
  const group = section.querySelector("div")!;
  group.scrollIntoView = vi.fn();
  const input = group.querySelector("input")!;
  const field = { path: "/label/nl", language: "nl" };
  cancel = revealEditorField(resource, field);
  vi.advanceTimersByTime(80);
  expect(group.scrollIntoView).toHaveBeenCalledOnce();
  expect(document.activeElement).not.toBe(input);
  cancel();
  cancel = revealEditorField(resource, { ...field, focus: true });
  vi.advanceTimersByTime(80);
  expect(document.activeElement).toBe(input);
  expect(input.selectionStart).toBe(0);
  expect(input.selectionEnd).toBe(input.value.length);
});
