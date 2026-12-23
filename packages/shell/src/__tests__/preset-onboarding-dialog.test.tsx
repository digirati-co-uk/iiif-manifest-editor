// @vitest-environment jsdom
import { act, StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { expect, test, vi } from "vitest";
import { PresetOnboarding, useOpenPresetOnboarding } from "../PresetOnboarding/PresetOnboarding";

const state = vi.hoisted(() => ({
  manifest: undefined as { id: string; items: unknown[] } | undefined,
  autoOpen: "empty" as "empty" | false,
}));

vi.mock("react-iiif-vault", () => ({ useVault: () => ({}), useManifest: () => state.manifest }));
vi.mock("../AppResourceProvider/AppResourceProvider", () => ({
  useAppResource: () => ({ id: "example", type: "Manifest" }),
}));
vi.mock("../AppContext/AppContext", () => ({
  useApp: () => ({
    preset: { onboarding: { id: "formats", mode: "per-resource", autoOpen: state.autoOpen, renderBody: () => null } },
  }),
  usePresetTemplateSelection: () => ({
    templates: [{ id: "leeds", type: "scroll" }],
    setSelectedTemplateId: vi.fn(),
  }),
}));
vi.mock("@manifest-editor/i18n", () => ({
  useEditorI18n: () => ({ resolveMessage: () => "" }),
  useTranslations: () => () => "",
}));
vi.mock("../PreviewButton/PreviewButton", () => ({ PreviewButton: () => null }));
vi.mock("@manifest-editor/components", () => ({
  ActionButton: () => null,
  Modal: ({ open, onClose }: any) => (open ? <button onClick={onClose}>Dismiss</button> : null),
}));

function Host() {
  const open = useOpenPresetOnboarding({ automatic: true });
  return (
    <>
      <button onClick={open}>Open</button>
      <PresetOnboarding />
    </>
  );
}

test("wait for the initial manifest, respect dismissal and leave standalone opening to the host", () => {
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const container = document.createElement("div");
  const root = createRoot(container);
  const render = (key: string) =>
    act(() =>
      root.render(
        <StrictMode>
          <Host key={key} />
        </StrictMode>
      )
    );
  try {
    render("embedded");
    expect(container.textContent).toBe("Open");
    state.manifest = { id: "example", items: [] };
    render("embedded");
    expect(container.textContent).toBe("OpenDismiss");
    act(() => container.querySelectorAll("button")[1]!.click());
    render("reloaded");
    expect(container.textContent).toBe("Open");
    localStorage.clear();
    state.manifest.items = [{}];
    render("existing");
    state.manifest.items = [];
    render("existing");
    expect(container.textContent).toBe("Open");
    state.autoOpen = false;
    render("standalone");
    expect(container.textContent).toBe("Open");
    act(() => container.querySelector("button")!.click());
    expect(container.textContent).toBe("OpenDismiss");
  } finally {
    act(() => root.unmount());
    vi.unstubAllGlobals();
  }
});
