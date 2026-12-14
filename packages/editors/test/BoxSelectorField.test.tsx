import { act } from "react";
import { createRoot } from "react-dom/client";
import { ThemeProvider } from "styled-components";
import { expect, test, vi } from "vitest";
import { BoxSelectorField } from "../src/form-elements/BoxSelectorField/BoxSelectorField";

vi.mock("@manifest-editor/i18n", () => ({ useTranslations: () => (key: string) => key }));

test("a fresh selector object keeps draft coordinates until the target changes", async () => {
  const container = document.createElement("div");
  vi.stubGlobal("IS_REACT_ACT_ENVIRONMENT", true);
  const root = createRoot(container);
  const submit = vi.fn();
  const render = (x: number) =>
    act(async () => {
      root.render(
        <ThemeProvider theme={{ padding: {}, color: {}, sizes: {} }}>
          <BoxSelectorField
            form
            onSubmit={submit}
            selector={{ type: "BoxSelector", spatial: { unit: "pixel", x, y: 0, width: 290, height: 450 } }}
          />
        </ThemeProvider>
      );
    });
  const input = () => container.querySelector<HTMLInputElement>('[name="selector.x"]')!;
  try {
    await render(510);
    input().value = "490";
    await render(510);
    expect(input().value).toBe("490");
    container.querySelector("form")!.dispatchEvent(new Event("submit", { bubbles: true, cancelable: true }));
    expect(submit).toHaveBeenCalledWith({ type: "BoxSelector", spatial: { x: 490, y: 0, width: 290, height: 450 } });
    await render(200);
    expect(input().value).toBe("200");
  } finally {
    await act(async () => root.unmount());
    vi.unstubAllGlobals();
  }
});
